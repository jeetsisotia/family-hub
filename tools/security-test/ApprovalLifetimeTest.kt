import com.familyhub.app.core.platform.ApprovalExecutionLifetime
import com.familyhub.app.core.platform.ApprovalExecutionRules
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.yield
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import kotlin.coroutines.CoroutineContext

/** Executes the production lifecycle and execution sequence. Only auth observations and effects are fixtures. */
private val checks = AtomicInteger()
private fun verify(message: String, condition: Boolean) {
    check(condition) { message }
    checks.incrementAndGet()
}

private class Fixture {
    val lifetime = ApprovalExecutionLifetime()
    val identity = Any()
    val account = requireNotNull(lifetime.observeAccount("alice", identity))
    init { lifetime.observeFamily(account, "f1") }
    val scope = lifetime.capture(account, "f1")
}

private data class Outcome(val completed: Boolean = false)
private class Effects {
    var local = 0
    var completed = 0
    var reported = 0
}

private suspend fun pausedPreflight(name: String, transition: (Fixture) -> Unit) = coroutineScope {
    val fixture = Fixture()
    val entered = CompletableDeferred<() -> Unit>()
    val release = CompletableDeferred<Unit>()
    val effects = Effects()
    val lease = fixture.scope.lease()
    val operation = async {
        runCatching {
            lease.execute(
                assertContext = {},
                preflight = { checkpoint -> entered.complete(checkpoint); release.await(); Outcome() },
                isCompleted = { it.completed },
                localEffectAndMarker = { effects.local++ },
                completeLocal = { checkpoint -> checkpoint(); effects.completed++ }
            )
            effects.reported++
        }
    }
    val transactionCheckpoint = entered.await()
    transition(fixture)
    release.complete(Unit)
    val result = operation.await()
    verify("$name: paused preflight must reject a stale result", result.isFailure)
    verify("$name: stale local work must not run", effects.local == 0)
    verify("$name: stale completion and UI result must not run", effects.completed == 0 && effects.reported == 0)
    verify("$name: an already queued transaction retry must reject its old checkpoint", runCatching { transactionCheckpoint() }.isFailure)
}

private class QueuedDispatcher : CoroutineDispatcher() {
    private val queue = ConcurrentLinkedQueue<Runnable>()
    override fun dispatch(context: CoroutineContext, block: Runnable) { queue.add(block) }
    suspend fun awaitQueued() { while (queue.isEmpty()) yield() }
    fun runNext() { requireNotNull(queue.poll()).run() }
}

private suspend fun queuedLocalWork() = coroutineScope {
    val fixture = Fixture()
    val dispatcher = QueuedDispatcher()
    val effects = Effects()
    val lease = fixture.scope.lease()
    val operation = async {
        runCatching {
            lease.execute({}, { Outcome() }, { it.completed }, { effects.local++ }, { effects.completed++ }, dispatcher)
        }
    }
    dispatcher.awaitQueued()
    fixture.lifetime.observeFamily(fixture.account, "f2")
    fixture.lifetime.observeFamily(fixture.account, "f1")
    dispatcher.runNext()
    verify("Queued IO must reject a family round trip after successful preflight", operation.await().isFailure)
    verify("Queued stale IO must not perform an effect or complete the request", effects.local == 0 && effects.completed == 0)
}

private suspend fun normalAndCompletedWork() {
    val fixture = Fixture()
    val lease = fixture.scope.lease()
    fixture.lifetime.observeFamily(fixture.account, "f1")
    verify("An unrelated profile update keeps the current approval lease", fixture.scope.lease() === lease)
    val effects = Effects()
    val result = lease.execute({}, { checkpoint -> checkpoint(); Outcome() }, { it.completed }, { effects.local++ }, {
        checkpoint -> checkpoint(); effects.completed++
    })
    verify("Current local action runs and completes exactly once", !result.completed && effects.local == 1 && effects.completed == 1)
    val done = lease.execute({}, { Outcome(true) }, { it.completed }, { effects.local++ }, { effects.completed++ })
    verify("A completed cloud/pre-existing action has no phone-local replay", done.completed && effects.local == 1 && effects.completed == 1)
}

private suspend fun failedSelectionRecovery() = coroutineScope {
    val fixture = Fixture()
    val oldLease = fixture.scope.lease()
    val entered = CompletableDeferred<Unit>()
    val release = CompletableDeferred<Unit>()
    val effects = Effects()
    val operation = async {
        runCatching { oldLease.execute({}, { entered.complete(Unit); release.await(); Outcome() }, { it.completed },
            { effects.local++ }, { effects.completed++ }) }
    }
    entered.await()
    val selection = runCatching {
        fixture.scope.changingFamily {
            verify("Selection invalidates the old execution before its first write", runCatching { oldLease.requireCurrent() }.isFailure)
            throw IllegalArgumentException("Fixture selection rejected")
        }
    }
    verify("Failed selection preserves its original failure", selection.exceptionOrNull()?.message == "Fixture selection rejected")
    val renewed = fixture.scope.lease()
    verify("The existing AppEnv context obtains a fresh lease without a profile event", renewed !== oldLease &&
        runCatching { renewed.requireCurrent() }.isSuccess)
    verify("Failed selection cannot revive the old execution lease", runCatching { oldLease.requireCurrent() }.isFailure)
    release.complete(Unit)
    verify("Paused old execution remains rejected after failed-selection recovery", operation.await().isFailure && effects.local == 0)
    renewed.execute({}, { Outcome() }, { it.completed }, { effects.local++ }, { effects.completed++ })
    verify("A new user attempt works after failed selection", effects.local == 1 && effects.completed == 1)

    fixture.lifetime.observeFamily(fixture.account, "f2")
    fixture.lifetime.observeFamily(fixture.account, "f1")
    var selectionWrites = 0
    val staleSelection = runCatching { fixture.scope.changingFamily { selectionWrites++ } }
    verify("A stale selector callback cannot write after a family round trip", staleSelection.isFailure && selectionWrites == 0)

    val current = fixture.lifetime.capture(fixture.account, "f1")
    runCatching { current.changingFamily {
        fixture.lifetime.observeFamily(fixture.account, "f2")
        throw IllegalStateException("Fixture late selection failure")
    } }
    verify("A late failure cannot restore a family after another transition", runCatching {
        fixture.lifetime.capture(fixture.account, "f2").lease().requireCurrent()
    }.isSuccess && runCatching { current.lease().requireCurrent() }.isFailure)
}

private fun staleProfileObservations() {
    val fixture = Fixture()
    fixture.lifetime.observeAccount(null, null)
    val next = requireNotNull(fixture.lifetime.observeAccount("alice", fixture.identity))
    fixture.lifetime.observeFamily(next, "new-family")
    fixture.lifetime.observeFamily(fixture.account, "stale-family")
    verify("Same-UID reauthentication creates a new account token even with the same identity object", next !== fixture.account)
    verify("A late old-session profile cannot replace the new family's lease", runCatching {
        fixture.lifetime.capture(next, "new-family").lease().requireCurrent()
    }.isSuccess)
    verify("An old account token cannot capture the current family's lease", runCatching {
        fixture.lifetime.capture(fixture.account, "new-family").lease().requireCurrent()
    }.isFailure)
    val bob = requireNotNull(fixture.lifetime.observeAccount("bob", Any()))
    fixture.lifetime.observeFamily(bob, "bob-family")
    fixture.lifetime.observeFamily(next, "alice-late")
    verify("A late different-UID profile cannot replace the active family", runCatching {
        fixture.lifetime.capture(bob, "bob-family").lease().requireCurrent()
    }.isSuccess)
    fixture.lifetime.dispose()
    verify("An activity teardown cannot be reopened by queued auth observations", fixture.lifetime.observeAccount("alice", Any()) == null)
    fixture.lifetime.observeFamily(bob, "bob-family")
    verify("An activity teardown cannot be reopened by queued profile observations", runCatching {
        fixture.lifetime.capture(bob, "bob-family").lease().requireCurrent()
    }.isFailure)
}

private suspend fun cancellationAndCompletion() = coroutineScope {
    val fixture = Fixture()
    val entered = CompletableDeferred<() -> Unit>()
    val release = CompletableDeferred<Unit>()
    val effects = Effects()
    val cancelled = launch {
        fixture.scope.lease().execute<Outcome>({}, { checkpoint -> entered.complete(checkpoint); release.await(); Outcome() },
            { it.completed }, { effects.local++ }, { effects.completed++ })
    }
    val transactionCheckpoint = entered.await()
    cancelled.cancelAndJoin()
    verify("A cancelled operation rejects even a later transaction callback", runCatching { transactionCheckpoint() }.isFailure)
    verify("Cancelled preflight cannot run or complete an effect", effects.local == 0 && effects.completed == 0)

    val completing = CompletableDeferred<Unit>()
    val completeRelease = CompletableDeferred<Unit>()
    val operation = async {
        runCatching {
            fixture.scope.lease().execute({}, { Outcome() }, { it.completed }, { effects.local++ }, {
                checkpoint -> checkpoint(); completing.complete(Unit); completeRelease.await()
            })
            effects.reported++
        }
    }
    completing.await()
    fixture.lifetime.observeFamily(fixture.account, "f2")
    completeRelease.complete(Unit)
    verify("A completion response after a family transition is suppressed", operation.await().isFailure && effects.reported == 0)
    verify("Already issued local effects are not falsely described as rolled back", effects.local == 1)
}

private suspend fun serializedMarker() = coroutineScope {
    val fixture = Fixture()
    val started = CountDownLatch(1)
    val finishMarker = CountDownLatch(1)
    val transitionStarted = CountDownLatch(1)
    val transitionFinished = CountDownLatch(1)
    val contextActive = AtomicBoolean(true)
    val effects = AtomicInteger()
    val completions = AtomicInteger()
    val markers = ConcurrentHashMap<String, String>()
    val marker = ApprovalExecutionRules.localMarker("alice", "f1", "fixture-request")
    val signature = "fixture-reviewed-signature"
    val operation = async(Dispatchers.Default) {
        runCatching {
            fixture.scope.lease().execute(
                assertContext = { check(contextActive.get()) },
                preflight = { Outcome() },
                isCompleted = { it.completed },
                localEffectAndMarker = {
                    if (ApprovalExecutionRules.requiresLocalRun(signature, markers[marker])) {
                        effects.incrementAndGet()
                        started.countDown()
                        check(finishMarker.await(5, TimeUnit.SECONDS)) { "Marker fixture timed out" }
                        markers[marker] = signature
                    }
                },
                completeLocal = { completions.incrementAndGet() }
            )
        }
    }
    check(withContext(Dispatchers.IO) { started.await(5, TimeUnit.SECONDS) }) { "Effect fixture timed out" }
    val transition = thread(name = "approval-family-transition") {
        transitionStarted.countDown()
        fixture.lifetime.observeFamily(fixture.account, "f2")
        transitionFinished.countDown()
    }
    try {
        check(transitionStarted.await(5, TimeUnit.SECONDS))
        verify("A family transition cannot finish between a local effect and its marker", !transitionFinished.await(250, TimeUnit.MILLISECONDS))
        // Simulate a second boundary (auth/cancellation) after the irreversible notification was issued.
        contextActive.set(false)
    } finally {
        finishMarker.countDown()
    }
    val result = operation.await()
    check(withContext(Dispatchers.IO) { transitionFinished.await(5, TimeUnit.SECONDS) }) { "Transition fixture timed out" }
    transition.join(5000)
    verify("A performed local effect retains its marker across invalidation", effects.get() == 1 && markers[marker] == signature)
    verify("The stale operation cannot complete the family request", result.isFailure && completions.get() == 0)
    fixture.lifetime.observeFamily(fixture.account, "f1")
    contextActive.set(true)
    fixture.lifetime.capture(fixture.account, "f1").lease().execute({}, { Outcome() }, { it.completed }, {
        if (ApprovalExecutionRules.requiresLocalRun(signature, markers[marker])) {
            effects.incrementAndGet()
            markers[marker] = signature
        }
    }, { completions.incrementAndGet() })
    verify("A new attempt after F1-F2-F1 uses the durable marker instead of repeating the effect", effects.get() == 1 && completions.get() == 1)
}

private suspend fun cancelledEffectKeepsMarker() = coroutineScope {
    val fixture = Fixture()
    val markerSaved = AtomicBoolean()
    val effects = AtomicInteger()
    val completed = AtomicInteger()
    val operation = launch(Dispatchers.Default) {
        val job = currentCoroutineContext().job
        fixture.scope.lease().execute<Outcome>({}, { Outcome() }, { it.completed }, {
            effects.incrementAndGet()
            job.cancel()
            markerSaved.set(true)
        }, { completed.incrementAndGet() })
    }
    operation.join()
    verify("Cancellation after a performed effect does not interrupt its synchronous marker", effects.get() == 1 && markerSaved.get())
    verify("Cancelled local work does not start cloud completion", completed.get() == 0)
}

/** Exercises the reconciled notification path: the production receipt helper runs under the
 * production lifetime lock, then the broader auth/view checkpoint suppresses stale completion.
 */
private suspend fun completionHelperUnderLifetimeLock() = coroutineScope {
    val fixture = Fixture()
    val lease = fixture.scope.lease()
    val effectStarted = CountDownLatch(1)
    val effectMayFinish = CountDownLatch(1)
    val transitionStarted = CountDownLatch(1)
    val transitionFinished = CountDownLatch(1)
    val contextActive = AtomicBoolean(true)
    val effects = AtomicInteger()
    val commits = AtomicInteger()
    val completions = AtomicInteger()
    val receipts = ConcurrentHashMap<String, String>()
    val marker = ApprovalExecutionRules.localMarker("alice", "f1", "helper-request")
    val signature = "fixture-helper-signature"
    val operation = async(Dispatchers.Default) {
        runCatching {
            lease.execute<Outcome>(
                assertContext = { check(contextActive.get()) },
                preflight = { Outcome() },
                isCompleted = { it.completed },
                localEffectAndMarker = {
                    ApprovalExecutionRules.completeLocal(signature,
                        savedSignature = { receipts[marker] },
                        perform = {
                            check(contextActive.get())
                            effects.incrementAndGet()
                            effectStarted.countDown()
                            check(effectMayFinish.await(5, TimeUnit.SECONDS)) { "Helper fixture timed out" }
                        },
                        commitReceipt = { commits.incrementAndGet(); receipts[marker] = signature; true },
                        assertScope = lease::requireCurrent)
                },
                completeLocal = { completions.incrementAndGet() })
        }
    }
    check(withContext(Dispatchers.IO) { effectStarted.await(5, TimeUnit.SECONDS) }) { "Helper effect did not start" }
    val transition = thread(name = "approval-helper-family-transition") {
        transitionStarted.countDown()
        fixture.lifetime.observeFamily(fixture.account, "f2")
        transitionFinished.countDown()
    }
    try {
        check(transitionStarted.await(5, TimeUnit.SECONDS))
        verify("Receipt helper and family invalidation share the lifetime lock", !transitionFinished.await(250, TimeUnit.MILLISECONDS))
        contextActive.set(false)
    } finally {
        effectMayFinish.countDown()
    }
    val result = operation.await()
    check(withContext(Dispatchers.IO) { transitionFinished.await(5, TimeUnit.SECONDS) }) { "Helper transition did not finish" }
    transition.join(5000)
    verify("Receipt helper retains the initiating owner's performed effect", effects.get() == 1 && receipts[marker] == signature && commits.get() == 1)
    verify("Broader context loss still prevents family completion after the receipt", result.isFailure && completions.get() == 0)
    verify("Receipt helper does not revive the old family lease", runCatching { lease.requireCurrent() }.isFailure)

    fixture.lifetime.observeFamily(fixture.account, "f1")
    contextActive.set(true)
    val retry = fixture.lifetime.capture(fixture.account, "f1").lease()
    retry.execute<Outcome>({ check(contextActive.get()) }, { Outcome() }, { it.completed }, {
        ApprovalExecutionRules.completeLocal(signature, { receipts[marker] }, { effects.incrementAndGet() },
            { commits.incrementAndGet(); receipts[marker] = signature; true }, retry::requireCurrent)
    }, { completions.incrementAndGet() })
    verify("Receipt helper retry after F1-F2-F1 never repeats the effect", effects.get() == 1)
    verify("Receipt helper retry reacknowledges durability before completion", commits.get() == 2 && completions.get() == 1)
}

fun main() = runBlocking {
    withTimeout(30_000L) {
        pausedPreflight("F1 to F2") { it.lifetime.observeFamily(it.account, "f2") }
        pausedPreflight("F1 to F2 to F1") { it.lifetime.observeFamily(it.account, "f2"); it.lifetime.observeFamily(it.account, "f1") }
        pausedPreflight("UID A to B") { f -> val b = requireNotNull(f.lifetime.observeAccount("bob", Any())); f.lifetime.observeFamily(b, "f1") }
        pausedPreflight("UID A to B to A") { f ->
            f.lifetime.observeAccount("bob", Any())
            val a = requireNotNull(f.lifetime.observeAccount("alice", f.identity)); f.lifetime.observeFamily(a, "f1")
        }
        pausedPreflight("Same-UID session replacement") { f -> val a = requireNotNull(f.lifetime.observeAccount("alice", Any())); f.lifetime.observeFamily(a, "f1") }
        pausedPreflight("Sign out and same-identity sign in") { f ->
            f.lifetime.observeAccount(null, null)
            val a = requireNotNull(f.lifetime.observeAccount("alice", f.identity)); f.lifetime.observeFamily(a, "f1")
        }
        pausedPreflight("Activity disposed") { it.lifetime.dispose() }
        pausedPreflight("Active family removed") { it.lifetime.observeFamily(it.account, "") }
        queuedLocalWork()
        normalAndCompletedWork()
        failedSelectionRecovery()
        staleProfileObservations()
        cancellationAndCompletion()
        serializedMarker()
        cancelledEffectKeepsMarker()
        completionHelperUnderLifetimeLock()
    }
    println("Approval lifetime regression checks passed: ${checks.get()}")
}
