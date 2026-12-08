import com.familyhub.app.data.remote.switchRecordScope
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout

private data class Scope(val uid: String, val family: String, val session: Int)

fun main() = runBlocking {
    withTimeout(5_000) {
        val alice = Scope("alice", "home", 1)
        val work = Scope("alice", "work", 1)
        val bob = Scope("bob", "home", 2)
        val returning = Scope("alice", "home", 3)
        val feeds = listOf(alice, work, bob, returning).associateWith { Channel<List<String>>(Channel.UNLIMITED) }
        val active = MutableStateFlow(alice)
        val published = Channel<List<String>>(Channel.UNLIMITED)
        val reader = launch {
            active.switchRecordScope { feeds.getValue(it).receiveAsFlow() }.collect { published.send(it) }
        }

        feeds.getValue(alice).send(listOf("Alice home"))
        check(published.receive() == listOf("Alice home")) { "The initial snapshot must not become a premature empty export" }

        for ((before, after, row) in listOf(
            Triple(alice, work, "Alice work"),
            Triple(work, bob, "Bob home"),
            Triple(bob, returning, "Alice new session")
        )) {
            active.value = after
            check(published.receive().isEmpty()) { "The previous family or account must clear before the replacement loads" }
            feeds.getValue(before).send(listOf("late previous scope"))
            feeds.getValue(after).send(listOf(row))
            check(published.receive() == listOf(row)) { "A cancelled family or account feed republished a late record" }
        }
        reader.cancelAndJoin()
    }
    println("ALL PASSED (Android record feed family switch and A → B → A)")
}
