import com.familyhub.app.data.remote.CallRepository
import com.familyhub.app.data.remote.GroupCallRepository
import com.google.firebase.firestore.CleanupDriver
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlin.coroutines.Continuation
import kotlin.coroutines.resume
import kotlin.coroutines.suspendCoroutine

/** Compile and exercise the actual repository cleanup methods. No account, SDK, emulator or network. */
fun main() = runBlocking {
    var checked = 0
    fun expect(value: Boolean, message: String) { check(value) { message }; checked++ }
    class PausedDelete {
        val started = CompletableDeferred<Unit>()
        lateinit var continuation: Continuation<Unit>
        suspend fun pause() = suspendCoroutine<Unit> { continuation = it; started.complete(Unit) }
        fun release() = continuation.resume(Unit)
    }
    data class Operation(val name: String, val expected: List<String>, val run: suspend (() -> Unit) -> Unit)
    val one = CallRepository()
    val group = GroupCallRepository()
    val operations = listOf(
        Operation("one-to-one", listOf("offer", "answer").map { "families/F1/calls/call-A/signal/$it" }) { guard ->
            one.cleanUp("F1", "call-A", guard)
        },
        Operation("group", listOf("B", "C").flatMap { peer -> listOf("offer", "answer").map { "families/F1/groupcalls/group-A/signal/A__${peer}__$it" } }) { guard ->
            group.cleanUp("F1", "group-A", "A", listOf("A", "B", "B", "C"), guard)
        }
    )
    for (operation in operations) {
        CleanupDriver.reset()
        var checks = 0
        operation.run { checks++ }
        expect(CleanupDriver.requests == operation.expected, "${operation.name}: current cleanup deletes only intended signals")
        expect(checks == operation.expected.size, "${operation.name}: every deletion checks its initiating session")

        CleanupDriver.reset()
        val preRevoked = runCatching { operation.run { error("Expired initiating account/family lease") } }
        expect(preRevoked.isFailure && CleanupDriver.requests.isEmpty(), "${operation.name}: revoked session sends no delete")

        for (transition in listOf("A→B", "A→B→A", "F1→F2→F1", "sign-out")) {
            CleanupDriver.reset()
            var generation = 1
            val capturedGeneration = generation
            val paused = PausedDelete()
            CleanupDriver.afterDelete = { if (CleanupDriver.requests.size == 1) paused.pause() }
            val result = async { runCatching { operation.run { check(generation == capturedGeneration) { "Expired $transition lease" } } } }
            paused.started.await()
            generation++
            paused.release()
            expect(result.await().isFailure, "${operation.name}: $transition aborts resumed cleanup")
            expect(CleanupDriver.requests == operation.expected.take(1), "${operation.name}: $transition cannot send a later delete")
        }

        CleanupDriver.reset()
        val paused = PausedDelete()
        CleanupDriver.afterDelete = { if (CleanupDriver.requests.size == 1) paused.pause() }
        val cancelled = async { operation.run { } }
        paused.started.await()
        cancelled.cancel()
        // This fake SDK await deliberately ignores cancellation until it resumes.
        paused.release()
        runCatching { cancelled.await() }
        expect(cancelled.isCancelled, "${operation.name}: coroutine stays cancelled")
        expect(CleanupDriver.requests == operation.expected.take(1), "${operation.name}: cancellation stops a non-cooperative completion")

        CleanupDriver.reset()
        CleanupDriver.afterDelete = { throw CancellationException("SDK cancelled") }
        expect(runCatching { operation.run { } }.exceptionOrNull() is CancellationException, "${operation.name}: SDK cancellation propagates")
        expect(CleanupDriver.requests == operation.expected.take(1), "${operation.name}: cancellation is not swallowed")

        CleanupDriver.reset()
        CleanupDriver.afterDelete = { if (CleanupDriver.requests.size == 1) error("Missing or inaccessible signal") }
        operation.run { }
        expect(CleanupDriver.requests == operation.expected, "${operation.name}: ordinary delete failure remains best effort")
    }
    println("Call repository cleanup isolation checks passed: $checked")
}
