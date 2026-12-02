@file:Suppress("UNUSED_PARAMETER")
package callfixture
import kotlin.coroutines.Continuation
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.coroutines.suspendCoroutine

class Pause {
    private var continuation: Continuation<Any?>? = null
    var entered = false; private set
    suspend fun <T> waitFor(default: T): T = suspendCoroutine { next ->
        check(!entered); entered = true
        @Suppress("UNCHECKED_CAST")
        continuation = next as Continuation<Any?>
    }
    fun release(value: Any?) { val c = checkNotNull(continuation); continuation = null; c.resume(value) }
    fun fail(error: Throwable) { val c = checkNotNull(continuation); continuation = null; c.resumeWithException(error) }
}
data class Write(val kind: String, val family: String, val uid: String, val id: String, val detail: String = "")
object Fixture {
    val writes = mutableListOf<Write>()
    val pauses = mutableMapOf<String, ArrayDeque<Pause>>()
    val ringSlots = mutableSetOf<Int>()
    val missed = mutableListOf<Triple<Int, String, String>>()
    val cancelledNotifications = mutableListOf<Int>()
    var service = false
    var serviceStops = 0
    var observers = 0
    private var nextId = 0
    fun id() = "call-" + ++nextId
    fun pause(name: String): Pause = Pause().also { pauses.getOrPut(name) { ArrayDeque() }.add(it) }
    suspend fun <T> await(name: String, default: T): T {
        val pause = pauses[name]?.removeFirstOrNull()
        return if (pause != null) pause.waitFor(default) else default
    }
    fun clear() { writes.clear(); pauses.clear(); ringSlots.clear(); missed.clear(); cancelledNotifications.clear(); service=false; serviceStops=0; observers=0; nextId=0 }
}
