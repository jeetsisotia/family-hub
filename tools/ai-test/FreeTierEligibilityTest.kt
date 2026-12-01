import android.content.Context
import com.familyhub.app.core.ai.*
import com.familyhub.app.core.platform.AiRouting
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLConnection
import java.net.URLStreamHandler
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** All HTTP(S) is replaced before production clients are invoked. No real keys or network requests. */
private object Transport {
    data class Request(val url: URL, val authorization: String?, val body: String)
    data class Reply(val code: Int, val text: String)
    val requests = CopyOnWriteArrayList<Request>()
    val connections = CopyOnWriteArrayList<Connection>()
    @Volatile var onOpen: (() -> Unit)? = null
    @Volatile var onResponse: (() -> Unit)? = null
    @Volatile var response: ((Request) -> Reply)? = null
    fun reset() { requests.clear(); connections.clear(); onOpen = null; onResponse = null; response = null }

    private fun reply(request: Request): Reply {
        response?.let { return it(request) }
        val gemini = JSONObject().put("candidates", JSONArray().put(JSONObject().put("content", JSONObject()
            .put("parts", JSONArray().put(JSONObject().put("text", "Synthetic answer"))))))
            .put("usageMetadata", JSONObject().put("totalTokenCount", 1))
        if (request.url.host == "generativelanguage.googleapis.com") {
            return Reply(200, if (":streamGenerateContent" in request.url.path) "data: $gemini\n\n" else gemini.toString())
        }
        if (request.url.path.endsWith("/models")) return Reply(200, JSONObject().put("data", JSONArray()
            .put(JSONObject().put("id", "openrouter/free")).put(JSONObject().put("id", AiRouting.GROQ_FREE_MODEL))
            .put(JSONObject().put("id", "paid-model"))).toString())
        val stream = JSONObject(request.body).optBoolean("stream")
        val body = JSONObject().put("choices", JSONArray().put(JSONObject().put(if (stream) "delta" else "message", JSONObject().put("content", "Synthetic answer"))))
            .put("usage", JSONObject().put("prompt_tokens", 1).put("completion_tokens", 1))
        return Reply(200, if (stream) "data: $body\n\ndata: [DONE]\n\n" else body.toString())
    }

    class Connection(url: URL) : HttpURLConnection(url) {
        private val body = ByteArrayOutputStream()
        private var reply: Reply? = null
        var outputOpened = false
        var disconnected = false
        override fun connect() = Unit
        override fun usingProxy() = false
        override fun disconnect() { disconnected = true }
        override fun getOutputStream(): ByteArrayOutputStream { outputOpened = true; return body }
        override fun getResponseCode(): Int {
            if (reply == null) {
                val request = Request(url, getRequestProperty("Authorization") ?: getRequestProperty("x-goog-api-key"), body.toString("UTF-8"))
                requests += request
                reply = reply(request)
                val hook = onResponse; onResponse = null; hook?.invoke()
            }
            return reply!!.code
        }
        override fun getInputStream() = ByteArrayInputStream(reply!!.text.toByteArray())
        override fun getErrorStream() = ByteArrayInputStream(reply!!.text.toByteArray())
    }

    fun install() = URL.setURLStreamHandlerFactory { protocol ->
        if (protocol !in setOf("http", "https")) null else object : URLStreamHandler() {
            override fun openConnection(url: URL): URLConnection {
                val connection = Connection(url)
                connections += connection
                val hook = onOpen; onOpen = null; hook?.invoke()
                return connection
            }
        }
    }
}

private var checks = 0
private lateinit var context: Context
private val providers = listOf("gemini", "groq", "openrouter")
private val request = GeminiClient.ChatRequest("Synthetic system", listOf(GeminiClient.Msg(true, listOf(GeminiClient.Part(text = "Synthetic question")))), webSearch = true)
private fun expect(value: Boolean, message: String) { check(value) { message }; checks++ }
private fun enter(uid: String) { FirebaseAuth.getInstance().currentUser = FirebaseUser(uid); AiSession.start(context, uid) }
private fun key(id: String) = "synthetic-$id-key-for-tests"
private fun reset() {
    AiSession.signOut(); KeyVault.reset(); Transport.reset(); context = Context()
    providers.forEach { id -> KeyVault.saveBlob(context, "ai_key_$id", "A", key(id)) }
    enter("A")
}
private fun confirm(id: String) = ProviderKeys.setFreeTierConfirmed(context, AiSession.lease(), id, ProviderKeys.key(context, id), true)
private fun revoke(id: String) = ProviderKeys.setFreeTierConfirmed(context, AiSession.lease(), id, ProviderKeys.key(context, id), false)
private suspend fun rejected(label: String, action: suspend () -> Any?) {
    expect(runCatching { action() }.exceptionOrNull() is AiException, "$label must fail with an actionable eligibility/account error")
}
private suspend fun stream(id: String, lease: AiSession.Lease = AiSession.lease(), onText: (String) -> Unit = {}): GeminiClient.Reply = when (id) {
    "gemini" -> GeminiClient.chatStream(request, lease, onText)
    "groq" -> GroqClient.chatStream(request, lease, onText)
    else -> OpenRouterClient.chatStream(request, lease, onText)
}

/** Mutation happens after API entry but before queued IO begins. */
private suspend fun queuedMutation(mutate: () -> Unit, action: suspend () -> Any?) = coroutineScope {
    val entered = CountDownLatch(1); val release = CountDownLatch(1)
    val blocker = launch(Dispatchers.IO) { entered.countDown(); check(release.await(10, TimeUnit.SECONDS)) }
    check(entered.await(10, TimeUnit.SECONDS))
    val pending = async(start = CoroutineStart.UNDISPATCHED) { runCatching { action() } }
    mutate(); release.countDown()
    expect(pending.await().exceptionOrNull() is AiException, "Queued work must reject a changed account or eligibility")
    blocker.join()
    expect(Transport.connections.isEmpty(), "Queued changes must block before opening HTTP")
}

private fun checkOpenRouterCaps(body: String) {
    val json = JSONObject(body)
    expect(json.optString("model") == "openrouter/free", "OpenRouter uses only the free router")
    val provider = json.optJSONObject("provider")
    expect(provider != null && provider.has("allow_fallbacks") && !provider.optBoolean("allow_fallbacks", true), "OpenRouter provider fallbacks are disabled")
    val price = provider?.optJSONObject("max_price")
    expect(listOf("prompt", "completion", "request", "image").all { price?.has(it) == true && price.optLong(it, -1) == 0L }, "Every documented model price dimension is capped at zero")
    expect(!json.has("models") && !json.has("fallbacks") && !json.has("tools"), "No paid model fallback or server tool is supplied")
    val plugins = json.optJSONArray("plugins")!!
    val disabledPlugins = (0 until plugins.length()).map { plugins.getJSONObject(it) }
    expect(disabledPlugins.map { it.optString("id") }.toSet() == setOf("web", "file-parser") &&
        disabledPlugins.all { it.has("enabled") && !it.optBoolean("enabled", true) }, "Request-level web/PDF add-ons are explicitly disabled")
}

fun main() {
    System.setProperty("kotlinx.coroutines.io.parallelism", "1")
    Transport.install()
    runBlocking {
        for (id in providers) {
            reset()
            expect(ProviderKeys.key(context, id) == key(id), "Existing encrypted $id key remains readable")
            expect(!ProviderKeys.isFreeTierConfirmed(context, id) && ProviderKeys.connected(context).isEmpty(), "Existing keys start unconfirmed")
            expect(!GeminiClient.isConfigured(), "Local fallback stays selected for unconfirmed Gemini")
            rejected("$id chat") { AiRouter.provider(id).chat(request) }
            rejected("$id stream") { stream(id) }
            rejected("$id direct test") { AiRouter.provider(id).test() }
            rejected("$id saved test") { ProviderKeys.testSaved(context, AiSession.lease(), id) }
            rejected("$id model listing") { AiRouter.provider(id).listModels() }
            expect(Transport.connections.isEmpty(), "Unconfirmed $id cannot contact a provider by any entry point")
            expect(ProviderKeys.key(context, id) == key(id), "Blocking use does not delete $id key")

            ProviderKeys.save(context, AiSession.lease(), id, key(id))
            expect(Transport.connections.isEmpty() && !ProviderKeys.isFreeTierConfirmed(context, id), "Save $id does not test or confirm a raw key")
            confirm(id)
            expect(ProviderKeys.connected(context) == setOf(id), "Only $id confirmation becomes eligible")
            expect(ProviderKeys.testSaved(context, AiSession.lease(), id).isNotBlank(), "Confirmed saved $id test succeeds through offline transport")
            expect(AiRouter.provider(id).chat(request).text == "Synthetic answer", "Confirmed $id inference succeeds")
            val chunks = mutableListOf<String>()
            expect(stream(id) { chunks += it }.text == "Synthetic answer" && chunks.isNotEmpty(), "Confirmed $id streaming succeeds")
            expect(Transport.requests.all { it.authorization == key(id) || it.authorization == "Bearer ${key(id)}" }, "Only the saved $id key reaches transport")
            if (id == "openrouter") Transport.requests.forEach { checkOpenRouterCaps(it.body) }
            if (id == "gemini") expect(Transport.requests.all { !JSONObject(it.body).has("tools") }, "Gemini key tests and answers cannot enable search grounding")

            Transport.reset(); revoke(id)
            rejected("Revoked $id test") { ProviderKeys.testSaved(context, AiSession.lease(), id) }
            expect(Transport.connections.isEmpty() && ProviderKeys.key(context, id) == key(id), "Revoking $id pauses remote use without deleting its key")

            confirm(id)
            ProviderKeys.save(context, AiSession.lease(), id, "replacement-$id")
            rejected("Stale $id confirmation") { ProviderKeys.setFreeTierConfirmed(context, AiSession.lease(), id, key(id), true) }
            expect(!ProviderKeys.isFreeTierConfirmed(context, id), "Replacing $id key invalidates the old statement")
            confirm(id)
            ProviderKeys.disconnect(context, AiSession.lease(), id)
            ProviderKeys.save(context, AiSession.lease(), id, "replacement-$id")
            expect(!ProviderKeys.isFreeTierConfirmed(context, id), "Removing and restoring the same $id key requires a new statement")

            reset(); confirm(id)
            val statement = KeyVault.loadBlob(context, "ai_free_tier_$id", "A")!!
            KeyVault.saveBlob(context, "ai_key_$id", "B", key(id))
            KeyVault.saveBlob(context, "ai_free_tier_$id", "B", statement)
            enter("B")
            expect(!ProviderKeys.isFreeTierConfirmed(context, id), "Copying A's statement to B cannot confirm the same $id key")
            rejected("Cross-account $id test") { AiRouter.provider(id).test() }
            enter("A")
            expect(ProviderKeys.isFreeTierConfirmed(context, id), "A's own $id confirmation survives sign-in changes")

            reset(); confirm(id)
            queuedMutation({ revoke(id) }) { AiRouter.provider(id).test() }
            confirm(id)
            queuedMutation({ ProviderKeys.save(context, AiSession.lease(), id, "new-key") }) { AiRouter.provider(id).chat(request) }
            confirm(id)
            queuedMutation({ enter("B") }) { stream(id) }

            reset(); confirm(id)
            Transport.onOpen = { ProviderKeys.save(context, AiSession.lease(), id, "new-key"); confirm(id) }
            rejected("Replaced $id before send") { AiRouter.provider(id).test() }
            expect(Transport.requests.isEmpty() && Transport.connections.none { it.outputOpened } && Transport.connections.all { it.disconnected }, "Captured old $id key cannot be sent after replacement and reconfirmation")

            reset(); confirm(id)
            val streamed = mutableListOf<String>()
            Transport.onResponse = { revoke(id) }
            rejected("Revoked $id stream response") { stream(id) { streamed += it } }
            expect(streamed.isEmpty(), "Revoked $id responses cannot update the UI")

            reset(); confirm(id)
            Transport.onResponse = { revoke(id); confirm(id) }
            rejected("Same-key $id revoke/reconfirm response") { stream(id) { streamed += it } }
            expect(streamed.isEmpty() && ProviderKeys.isFreeTierConfirmed(context, id), "New confirmation cannot revive an old $id stream")

            reset(); confirm(id)
            Transport.onResponse = { ProviderKeys.save(context, AiSession.lease(), id, key(id)); confirm(id) }
            rejected("Same-key $id resave response") { AiRouter.provider(id).test() }
            expect(Transport.requests.size == 1 && ProviderKeys.isFreeTierConfirmed(context, id), "Same-key save cannot revive an old $id test")

            reset(); confirm(id)
            val previousStatement = KeyVault.loadBlob(context, "ai_free_tier_$id", "A")
            KeyVault.durableWritesSucceed = false
            rejected("Failed $id confirmation save") { confirm(id) }
            expect(KeyVault.loadBlob(context, "ai_free_tier_$id", "A") == previousStatement, "Failed $id storage fixture retains the old confirmed disk value")
            expect(ProviderKeys.hasPendingConfirmationChange(id) && !ProviderKeys.isFreeTierConfirmed(context, id), "A failed $id confirmation save blocks the already-confirmed key")
            enter("B"); enter("A")
            rejected("Failed $id save after A-to-B-to-A") { AiRouter.provider(id).test() }
            expect(Transport.connections.isEmpty() && ProviderKeys.hasPendingConfirmationChange(id), "Account reentry cannot clear a failed $id update")
            KeyVault.durableWritesSucceed = true
            revoke(id)
            expect(!ProviderKeys.hasPendingConfirmationChange(id) && KeyVault.loadBlob(context, "ai_free_tier_$id", "A") == null, "A successful retry durably pauses $id")

            confirm(id)
            KeyVault.durableWritesSucceed = false
            rejected("Failed $id revocation") { revoke(id) }
            enter("B"); enter("A")
            rejected("Failed $id revocation after reentry") { stream(id) }
            expect(Transport.connections.isEmpty() && ProviderKeys.key(context, id) == key(id), "Failed $id revocation neither deletes its key nor permits requests")
            KeyVault.durableWritesSucceed = true
            revoke(id); confirm(id)

            KeyVault.durableWritesSucceed = false
            rejected("Failed $id key replacement") { ProviderKeys.save(context, AiSession.lease(), id, "replacement-after-failed-storage") }
            expect(ProviderKeys.key(context, id) == key(id), "An unacknowledged $id revocation prevents replacing the saved key")
            enter("B"); enter("A")
            rejected("Failed $id replacement after reentry") { AiRouter.provider(id).chat(request) }
            expect(Transport.connections.isEmpty(), "A failed $id replacement cannot reactivate its old key after reentry")
            KeyVault.durableWritesSucceed = true
            revoke(id); confirm(id)

            KeyVault.durableWritesThrow = true
            rejected("Thrown $id storage failure") { ProviderKeys.disconnect(context, AiSession.lease(), id) }
            enter("B"); enter("A")
            expect(ProviderKeys.hasPendingConfirmationChange(id) && !ProviderKeys.isFreeTierConfirmed(context, id), "Thrown $id storage errors also remain blocked after reentry")
            KeyVault.durableWritesThrow = false
            ProviderKeys.disconnect(context, AiSession.lease(), id)
            expect(ProviderKeys.key(context, id).isBlank() && !ProviderKeys.hasPendingConfirmationChange(id), "Successful $id removal clears the pending failure without confirming a key")
        }

        reset(); confirm("groq")
        val groqStatement = KeyVault.loadBlob(context, "ai_free_tier_groq", "A")!!
        ProviderKeys.save(context, AiSession.lease(), "openrouter", key("groq"))
        KeyVault.saveBlob(context, "ai_free_tier_openrouter", "A", groqStatement)
        expect(!ProviderKeys.isFreeTierConfirmed(context, "openrouter"), "The same key/UID cannot reuse another provider's statement")

        reset(); confirm("gemini")
        val oldLease = AiSession.lease()
        enter("B"); enter("A")
        rejected("A-to-B-to-A stale lease") { ProviderKeys.testSaved(context, oldLease, "gemini") }
        rejected("A-to-B-to-A stale confirmation") { ProviderKeys.setFreeTierConfirmed(context, oldLease, "gemini", key("gemini"), true) }
        expect(Transport.connections.isEmpty(), "Stale sessions cannot test keys")

        reset(); confirm("gemini"); confirm("openrouter")
        ProviderSettings.setMode(context, AiRouting.Mode.PREFERRED)
        ProviderSettings.setChosen(context, "gemini")
        ProviderSettings.setFallback(context, setOf("groq", "openrouter", "openai"))
        expect(AiRouter.order(context) == listOf("gemini", "openrouter"), "Routing excludes unconfirmed and paid fallbacks")
        Transport.response = { req ->
            if (req.url.host == "generativelanguage.googleapis.com") Transport.Reply(429, "{}") else {
                Transport.response = null
                Transport.Reply(200, "data: " + JSONObject().put("choices", JSONArray().put(JSONObject().put("delta", JSONObject().put("content", "Free fallback")))) + "\n\ndata: [DONE]\n")
            }
        }
        val fallback = AiRouter.chatStream(context, request) {}
        expect("fallback" in fallback.model && fallback.text == "Free fallback", "A confirmed free fallback still works")
        expect(Transport.requests.map { it.url.host } == listOf("generativelanguage.googleapis.com", "openrouter.ai"), "No unconfirmed Groq or paid provider is attempted")
        checkOpenRouterCaps(Transport.requests.last().body)

        Transport.reset()
        Transport.response = { Transport.Reply(429, "{}") }
        Transport.onResponse = { revoke("openrouter"); confirm("openrouter") }
        rejected("Fallback revoked/reconfirmed during first attempt") { AiRouter.chatStream(context, request) {} }
        expect(Transport.requests.size == 1, "A new fallback confirmation cannot revive the old router request")

        reset(); confirm("gemini")
        Transport.response = { Transport.Reply(404, "{}") }
        Transport.onResponse = { revoke("gemini") }
        rejected("Gemini model fallback after revocation") { GeminiClient.test() }
        expect(Transport.requests.size == 1, "Gemini does not retry another model with a revoked key")

        reset()
        for (client in listOf<AiProvider>(OpenAiClient, AnthropicClient)) {
            rejected("Paid provider chat") { client.chat(request) }
            rejected("Paid provider test") { client.test() }
            rejected("Paid provider models") { client.listModels() }
        }
        expect(Transport.connections.isEmpty(), "Preserved paid-provider adapters remain inactive")
        AiSession.signOut(); FirebaseAuth.getInstance().currentUser = null
        expect(ProviderKeys.connected(context).isEmpty(), "Signed-out state cannot be eligible")
    }
    println("ALL PASSED: $checks native free-tier eligibility checks; synthetic offline HTTP only")
}
