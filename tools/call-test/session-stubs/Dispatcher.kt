@file:Suppress("UNUSED_PARAMETER")
@file:OptIn(kotlinx.coroutines.InternalCoroutinesApi::class)
package callfixture
import kotlinx.coroutines.*
import kotlinx.coroutines.internal.MainDispatcherFactory
import kotlin.coroutines.CoroutineContext
import kotlin.coroutines.resume
import java.util.PriorityQueue

object MainQueue : MainCoroutineDispatcher(), Delay {
    private class Task(val at: Long, val order: Long, val action: Runnable) : Comparable<Task> {
        var cancelled = false
        override fun compareTo(other: Task): Int = compareValuesBy(this, other, Task::at, Task::order)
    }
    private val queue = PriorityQueue<Task>()
    private var sequence = 0L
    var now = 0L; private set
    override val immediate: MainCoroutineDispatcher get() = this
    override fun dispatch(context: CoroutineContext, block: Runnable) { schedule(0, block) }
    private fun schedule(ms: Long, block: Runnable): Task = Task(now + ms, sequence++, block).also { queue.add(it) }
    override fun scheduleResumeAfterDelay(timeMillis: Long, continuation: CancellableContinuation<Unit>) {
        val task = schedule(timeMillis, Runnable { if (continuation.isActive) continuation.resume(Unit) })
        continuation.invokeOnCancellation { task.cancelled = true }
    }
    override fun invokeOnTimeout(timeMillis: Long, block: Runnable, context: CoroutineContext): DisposableHandle {
        val task = schedule(timeMillis, block)
        return object : DisposableHandle { override fun dispose() { task.cancelled = true } }
    }
    fun runCurrent() {
        var count = 0
        while (queue.isNotEmpty() && queue.peek().at <= now) {
            check(count++ < 20_000) { "Dispatcher did not become idle" }
            val task = queue.remove()
            if (!task.cancelled) task.action.run()
        }
    }
    fun advance(ms: Long) { now += ms; runCurrent() }
    fun clear() { queue.clear(); now = 0 }
}
class HarnessMainDispatcherFactory : MainDispatcherFactory {
    override val loadPriority: Int get() = Int.MAX_VALUE
    override fun createDispatcher(allFactories: List<MainDispatcherFactory>): MainCoroutineDispatcher = MainQueue
    override fun hintOnError(): String = "The call fixture dispatcher must be on the test classpath."
}
