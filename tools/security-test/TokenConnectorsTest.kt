import android.content.Context
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.ai.KeyVault
import com.familyhub.app.core.connectors.TokenConnectors
import com.familyhub.app.core.security.AccountScope
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLConnection
import java.net.URLStreamHandler
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Runs the actual TokenConnectors.kt with synthetic accounts, vault entries and an offline HTTP transport. */
private object Transport {
    data class Request(val url: String, val method: String, val authorization: String?, val body: String, val redirects: Boolean)
    data class Reply(val code: Int, val body: String)
    val requests = CopyOnWriteArrayList<Request>()
    val connections = CopyOnWriteArrayList<Connection>()
    @Volatile var onOpen: (() -> Unit)? = null
    @Volatile var onResponse: (() -> Unit)? = null
    @Volatile var response: ((URL) -> Reply)? = null

    fun reset() { requests.clear(); connections.clear(); onOpen = null; onResponse = null; response = null }

    private fun reply(url: URL): Reply {
        response?.let { return it(url) }
        val item = JSONObject().put("title", "Synthetic issue").put("repository_url", "https://api.github.com/repos/test/repo").put("html_url", "https://example.test/item")
        val body = when {
            url.host == "api.github.com" && url.path == "/user" -> JSONObject().put("login", "synthetic-user").toString()
            url.host == "api.github.com" && url.path.startsWith("/search") -> JSONObject().put("items", JSONArray().put(item)).toString()
            url.host == "api.github.com" -> JSONArray().put(item).toString()
            url.query == "limit=50" -> JSONObject().put("results", JSONArray().put(JSONObject().put("id", "task-1").put("content", "Synthetic query task"))).toString()
            url.path.endsWith("/tasks") -> JSONObject().put("id", "created-task").toString()
            else -> "{}"
        }
        return Reply(200, body)
    }

    class Connection(url: URL) : HttpURLConnection(url) {
        private val reply = reply(url)
        private val body = ByteArrayOutputStream()
        private var sent = false
        var disconnected = false
            private set
        override fun connect() = Unit
        override fun usingProxy() = false
        override fun disconnect() { disconnected = true }
        override fun getOutputStream() = body
        override fun getResponseCode(): Int {
            if (!sent) {
                sent = true
                requests += Request(url.toString(), requestMethod, getRequestProperty("Authorization"), body.toString("UTF-8"), instanceFollowRedirects)
                val hook = onResponse
                onResponse = null
                hook?.invoke()
            }
            return reply.code
        }
        override fun getInputStream() = ByteArrayInputStream(reply.body.toByteArray())
        override fun getErrorStream() = ByteArrayInputStream(reply.body.toByteArray())
        override fun getHeaderField(name: String?): String? = if (name.equals("Location", true)) "https://untrusted.example.test/redirect" else null
    }

    fun install() = URL.setURLStreamHandlerFactory { protocol ->
        if (protocol !in setOf("https", "http")) null else object : URLStreamHandler() {
            override fun openConnection(url: URL): URLConnection {
                val connection = Connection(url)
                connections += connection
                val hook = onOpen
                onOpen = null
                hook?.invoke()
                return connection
            }
        }
    }
}

private var checks = 0
private fun expect(ok: Boolean, why: String) { check(ok) { why }; checks++ }
private fun slot(uid: String, id: String) = "connector:${AccountScope.key(uid)}:$id"
private fun seed(uid: String, id: String) = KeyVault.seed(slot(uid, id), "$uid-$id-synthetic-token")
private fun reset() { Transport.reset(); KeyVault.reset(); AiSession.enter("A") }

private suspend fun rejected(action: suspend () -> Any?) {
    expect(runCatching { action() }.isFailure, "The stale, cancelled or refused operation must fail")
}

/** Saturate the single IO slot so the account changes after API entry, before its withContext body. */
private suspend fun queuedSwitch(action: suspend () -> Any?) = coroutineScope {
    val entered = CountDownLatch(1)
    val release = CountDownLatch(1)
    val blocker = launch(Dispatchers.IO) {
        entered.countDown()
        check(release.await(10, TimeUnit.SECONDS)) { "Test IO blocker timed out" }
    }
    check(entered.await(10, TimeUnit.SECONDS)) { "IO blocker did not start" }
    val pending = async(start = CoroutineStart.UNDISPATCHED) { runCatching { action() } }
    AiSession.enter("B")
    release.countDown()
    expect(pending.await().isFailure, "Queued work must keep A's lease and reject B")
    blocker.join()
    expect(Transport.requests.isEmpty(), "Queued account changes must stop before HTTP")
}

fun main() {
    System.setProperty("kotlinx.coroutines.io.parallelism", "1")
    Transport.install()
    runBlocking {
        val ctx = Context()
        reset()
        expect(TokenConnectors.connect(ctx, "github", "A-github-synthetic-token") == "synthetic-user", "Normal account connect works")
        expect(KeyVault.value(slot("A", "github")) != null && KeyVault.value(slot("B", "github")) == null, "Credentials save only to the originating owner")
        AiSession.enter("B")
        expect(TokenConnectors.token(ctx, "github") == null, "B cannot read A's connector credential")
        AiSession.enter("A")
        expect(TokenConnectors.token(ctx, "github") != null, "A's credential survives account switching")

        reset()
        queuedSwitch { TokenConnectors.connect(ctx, "github", "A-entered-token") }
        expect(KeyVault.saves.isEmpty(), "Queued connect cannot save A's input under B")

        reset(); seed("A", "todoist"); seed("B", "todoist")
        queuedSwitch { TokenConnectors.addTodoist(ctx, "Private task from A") }

        reset(); seed("A", "github"); seed("B", "github")
        queuedSwitch { TokenConnectors.items(ctx, "github") }

        reset()
        Transport.onResponse = { AiSession.enter("B") }
        rejected { TokenConnectors.connect(ctx, "github", "A-entered-token") }
        expect(KeyVault.saves.isEmpty(), "An in-flight connect cannot save after account change")
        expect(Transport.connections.all { it.disconnected }, "Stale responses close HTTP connections")

        reset()
        Transport.onResponse = { AiSession.enter("B"); AiSession.enter("A") }
        rejected { TokenConnectors.connect(ctx, "github", "A-entered-token") }
        expect(KeyVault.saves.isEmpty(), "A -> B -> A must not revive an old credential-save lease")

        reset(); seed("A", "github"); seed("B", "github")
        Transport.onResponse = { AiSession.enter("B") }
        rejected { TokenConnectors.items(ctx, "github") }
        expect(Transport.requests.single().authorization == "Bearer A-github-synthetic-token", "In-flight reads never borrow B's token")

        reset(); seed("A", "github"); seed("A", "todoist"); seed("B", "todoist")
        Transport.onResponse = { AiSession.enter("B") }
        rejected { TokenConnectors.searchAll(ctx, "query") }
        expect(Transport.requests.size == 1, "Account change must stop multi-connector search before the next connector")
        expect(Transport.requests.none { it.url.contains("todoist") }, "A's query is never sent to B's Todoist")

        reset(); seed("A", "github"); seed("A", "todoist")
        Transport.response = { url ->
            if (url.host == "api.github.com") Transport.Reply(500, "{}") else
                Transport.Reply(200, JSONObject().put("results", JSONArray().put(JSONObject().put("id", "1").put("content", "query"))).toString())
        }
        expect(TokenConnectors.searchAll(ctx, "query").size == 1, "A failed provider can still fall back within the same account")
        expect(Transport.requests.size == 2 && Transport.connections.all { it.disconnected }, "Failed and successful reads both disconnect")

        reset(); seed("A", "github"); seed("A", "todoist")
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        Transport.onResponse = { entered.countDown(); check(release.await(10, TimeUnit.SECONDS)) }
        val cancelled = launch { TokenConnectors.searchAll(ctx, "query") }
        yield()
        check(entered.await(10, TimeUnit.SECONDS)) { "Cancelled request did not reach offline transport" }
        cancelled.cancel()
        release.countDown()
        cancelled.join()
        expect(cancelled.isCancelled, "Coroutine cancellation remains cancellation")
        expect(Transport.requests.size == 1, "Cancellation must not continue searching other connectors")
        expect(Transport.connections.all { it.disconnected }, "Cancelled HTTP work disconnects")

        for (status in listOf(302, 307)) {
            reset()
            Transport.response = { Transport.Reply(status, "{}") }
            rejected { TokenConnectors.connect(ctx, "github", "A-entered-token") }
            expect(Transport.requests.size == 1 && !Transport.requests.single().redirects, "Credentials must not follow an HTTP redirect")
            expect(KeyVault.saves.isEmpty() && Transport.connections.all { it.disconnected }, "Redirect rejection saves no token and disconnects")
        }

        reset(); seed("A", "todoist")
        expect(TokenConnectors.addTodoist(ctx, "Synthetic new task") == "created-task", "Normal confirmed writes still work")
        val write = Transport.requests.single()
        expect(write.method == "POST" && write.authorization == "Bearer A-todoist-synthetic-token", "Write uses A's credential")
        expect(write.body.contains("Synthetic new task"), "Write retains the requested content")
        expect(Transport.connections.all { it.disconnected }, "Successful HTTP calls close their connection")

        reset(); seed("A", "todoist"); seed("B", "todoist")
        Transport.onOpen = { AiSession.enter("B") }
        rejected { TokenConnectors.addTodoist(ctx, "Private task from A") }
        expect(Transport.requests.isEmpty(), "An account change before sending must block the write")
        expect(Transport.connections.all { it.disconnected }, "A blocked write releases its connection")

        reset(); seed("A", "todoist"); seed("B", "todoist")
        Transport.onResponse = { AiSession.enter("B") }
        rejected { TokenConnectors.addTodoist(ctx, "Synthetic in-flight task") }
        expect(Transport.requests.single().authorization == "Bearer A-todoist-synthetic-token", "An already sent write stays bound to A and its result is rejected for B")

        reset()
        Transport.onResponse = { throw IOException("Synthetic transport failure") }
        rejected { TokenConnectors.connect(ctx, "github", "A-entered-token") }
        expect(KeyVault.saves.isEmpty() && Transport.connections.all { it.disconnected }, "Transport failure cannot save credentials or leak a connection")

        reset(); AiSession.enter("")
        expect(!TokenConnectors.connected(ctx, "github"), "Signed-out state exposes no connector credential")
        rejected { TokenConnectors.connect(ctx, "github", "unowned-input") }
        expect(Transport.requests.isEmpty() && KeyVault.saves.isEmpty(), "Signed-out requests perform no HTTP or save")
        println("Connector session regression checks passed: $checks")
    }
}
