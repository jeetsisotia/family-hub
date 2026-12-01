import android.app.Activity
import android.content.Intent
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.money.GmailReader
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.Identity
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLConnection
import java.net.URLStreamHandler
import java.util.concurrent.CopyOnWriteArrayList

/** Actual GmailReader authorization/HTTP code; synthetic identities, preferences, parsers and transport. */
private object GmailTransport {
    val opened = CopyOnWriteArrayList<Connection>()
    @Volatile var status = 200
    @Volatile var messageList = false
    @Volatile var onResponse: ((Int) -> Unit)? = null
    @Volatile var onRead: (() -> Unit)? = null
    fun reset() { opened.clear(); status = 200; messageList = false; onResponse = null; onRead = null }
    class Connection(url: URL, private val index: Int) : HttpURLConnection(url) {
        var disconnected = false
        override fun connect() = Unit
        override fun usingProxy() = false
        override fun disconnect() { disconnected = true }
        override fun getResponseCode(): Int { onResponse?.invoke(index); return status }
        override fun getInputStream(): ByteArrayInputStream {
            val body = if (messageList && url.path.endsWith("/messages"))
                JSONObject().put("messages", JSONArray().put(JSONObject().put("id", "fixture-message"))).toString()
            else if (messageList) JSONObject().put("internalDate", "1796126400000").put("snippet", "Synthetic bill due")
                .put("payload", JSONObject().put("headers", JSONArray().put(JSONObject().put("name", "Subject").put("value", "Bill due")))
                    .put("parts", JSONArray().put(JSONObject().put("filename", "statement.pdf")
                        .put("body", JSONObject().put("attachmentId", "synthetic-attachment"))))).toString()
            else "{}"
            return object : ByteArrayInputStream(body.toByteArray()) {
                override fun read(bytes: ByteArray, offset: Int, length: Int): Int {
                    onRead?.also { onRead = null }?.invoke()
                    return super.read(bytes, offset, length)
                }
            }
        }
        override fun getErrorStream() = ByteArrayInputStream("{}".toByteArray())
    }
    fun install() = URL.setURLStreamHandlerFactory { protocol ->
        if (protocol != "https") null else object : URLStreamHandler() {
            override fun openConnection(url: URL): URLConnection {
                check(url.host == "gmail.googleapis.com") { "Unexpected destination" }
                return Connection(url, opened.size + 1).also { opened += it }
            }
        }
    }
}

private var checks = 0
private fun expect(condition: Boolean, message: String) { check(condition) { message }; checks++ }
private suspend fun cancelled(block: suspend () -> Any?) {
    expect(runCatching { block() }.exceptionOrNull() is CancellationException, "Account changes must propagate cancellation")
}
private suspend fun access(ctx: Activity, lease: AiSession.Lease) =
    (GmailReader.authorize(ctx, lease) as GmailReader.Auth.Token).token

fun main() {
    GmailTransport.install()
    runBlocking {
        val ctx = Activity()
        Identity.client.reset()
        var owner = AiSession.enter("Aa")
        var token = access(ctx, owner)
        expect(Identity.client.requests.last().account?.name == "Aa@example.test", "Authorization must select the Firebase owner's Google account")
        expect(Identity.client.requests.last().account?.type == "com.google", "Only a Google account is requested")
        expect(Identity.client.requests.last().scopes.single().uri.endsWith("gmail.readonly"), "Preserve read-only Gmail scope")
        expect(token.lease == owner, "Access token retains the originating lease")

        ctx.getSharedPreferences("family_hub_worker", 0).edit().putBoolean("gmailConnected", true).apply()
        val beforeSilent = Identity.client.requests.size
        expect(GmailReader.silentToken(ctx, owner) == null, "Do not adopt an unowned legacy Gmail opt-in")
        expect(Identity.client.requests.size == beforeSilent, "No silent authorization before owner opt-in")
        GmailReader.enableBackground(ctx, token)
        expect(GmailReader.isConnected(ctx, owner), "Successful owner connection enables only that owner")
        expect(GmailReader.silentToken(ctx, owner)?.lease == owner, "Owner's silent reconnect remains available")
        val other = AiSession.enter("BB")
        expect("Aa".hashCode() == "BB".hashCode(), "Exercise legacy UID collisions")
        expect(!GmailReader.isConnected(ctx, other), "Colliding UIDs cannot inherit the Gmail opt-in")
        expect(GmailReader.silentToken(ctx, other) == null, "B cannot silently borrow A's Gmail authorization")
        cancelled { GmailReader.enableBackground(ctx, token) }
        GmailTransport.reset()
        cancelled { GmailReader.fetch(token, 3) }
        expect(GmailTransport.opened.isEmpty(), "A's token cannot open a request while B is active")

        owner = AiSession.enter("Aa")
        expect(GmailReader.isConnected(ctx, owner), "Owner's opt-in survives returning to that account")
        cancelled { GmailReader.fetch(token, 3) }
        cancelled { GmailReader.tokenFromConsent(ctx, Intent(), token.lease) }
        token = access(ctx, owner)
        AiSession.enter(""); AiSession.enter("Aa")
        cancelled { GmailReader.fetch(token, 3) }
        cancelled { GmailReader.tokenFromConsent(ctx, Intent(), owner) }

        owner = AiSession.enter("Aa")
        Identity.client.onAuthorize = { AiSession.enter("BB"); AuthorizationResult("A-delayed-token") }
        cancelled { GmailReader.authorize(ctx, owner) }
        Identity.client.reset()
        owner = AiSession.enter("Aa")
        Identity.client.onConsent = { AiSession.enter("BB"); AuthorizationResult("A-delayed-consent") }
        cancelled { GmailReader.tokenFromConsent(ctx, Intent(), owner) }
        Identity.client.reset()

        owner = AiSession.enter("Aa")
        FirebaseAuth.getInstance().currentUser = FirebaseAuth.getInstance().currentUser!!.copy(providerData = emptyList())
        val beforeMissingIdentity = Identity.client.requests.size
        expect(runCatching { GmailReader.authorize(ctx, owner) }.isFailure, "Missing Google identity fails closed")
        expect(Identity.client.requests.size == beforeMissingIdentity, "Missing identity cannot use the device's default Google account")

        owner = AiSession.enter("Aa"); token = access(ctx, owner)
        GmailTransport.reset()
        expect(GmailReader.fetch(token, 3).isEmpty(), "Normal owner request succeeds")
        expect(GmailTransport.opened.single().getRequestProperty("Authorization") == "Bearer synthetic-token", "Use only the captured owner's token")
        expect(!GmailTransport.opened.single().instanceFollowRedirects, "Bearer requests must not follow redirects")
        expect(GmailTransport.opened.all { it.disconnected }, "Successful requests close transport")

        GmailTransport.reset(); GmailTransport.status = 302
        expect(runCatching { GmailReader.fetch(token, 3) }.isFailure, "Redirect responses are rejected")
        expect(GmailTransport.opened.all { it.disconnected }, "Failed requests close transport")

        GmailTransport.reset(); GmailTransport.onResponse = { AiSession.enter("BB") }
        cancelled { GmailReader.fetchAlerts(token, 3) }
        expect(GmailTransport.opened.all { it.disconnected }, "Stale responses close transport")

        owner = AiSession.enter("Aa"); token = access(ctx, owner)
        GmailTransport.reset(); GmailTransport.onRead = { AiSession.enter("BB"); AiSession.enter("Aa") }
        cancelled { GmailReader.fetch(token, 3) }
        expect(GmailTransport.opened.size == 1, "A -> B -> A during body read cannot publish results")

        owner = AiSession.enter("Aa"); token = access(ctx, owner)
        GmailTransport.reset(); GmailTransport.messageList = true
        GmailTransport.onResponse = { if (it == 2) AiSession.enter("BB") }
        cancelled { GmailReader.fetchStatementPdfs(token, 3) }
        expect(GmailTransport.opened.size == 2, "Optional PDF reads must not swallow account-change cancellation")
        expect(GmailTransport.opened.all { it.disconnected }, "Cancelled PDF fetch closes all opened connections")

        for (pdf in listOf(false, true)) {
            owner = AiSession.enter("Aa"); token = access(ctx, owner)
            GmailTransport.reset(); GmailTransport.messageList = true
            val pending = launch {
                val caller = coroutineContext.job
                GmailTransport.onResponse = { if (it == 2) caller.cancel(CancellationException("Synthetic caller cancellation")) }
                runCatching { if (pdf) GmailReader.fetchStatementPdfs(token, 3) else GmailReader.fetchAlerts(token, 3) }
            }
            pending.join()
            expect(pending.isCancelled, "Caller cancellation remains cancelled")
            expect(GmailTransport.opened.size == 2, "Cancelled metadata read cannot start a nested body or attachment request")
            expect(GmailTransport.opened.all { it.disconnected }, "Caller cancellation closes HTTP connections")
        }

        owner = AiSession.enter("Aa")
        Identity.client.onAuthorize = { throw CancellationException("fixture cancellation") }
        cancelled { GmailReader.silentToken(ctx, owner) }
        println("Gmail account isolation checks passed: $checks")
    }
}
