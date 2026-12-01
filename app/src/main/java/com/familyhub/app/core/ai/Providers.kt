package com.familyhub.app.core.ai

import android.content.Context
import com.familyhub.app.core.platform.AiRouting
import com.familyhub.app.core.platform.AuditLog
import com.familyhub.app.core.security.AccountScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * More AI providers behind the same [AiProvider] calls, each with the person's own key (bring your own key),
 * kept encrypted in the phone's keystore ([KeyVault] slot "ai:<provider>:<uid>"). No shared key, no backend.
 * Only explicitly confirmed free-tier Gemini, OpenRouter and Groq accounts can make requests.
 */
object ProviderKeys {
    val ALL = AiRouting.FREE_TIER_PROVIDERS
    // A failed durable mutation must not become usable again when this process switches A -> B -> A.
    private val pendingConfirmationChanges = mutableSetOf<Pair<String, String>>()
    private const val SAVE_FAILED = "Could not save the account configuration. Remote use is blocked in this app session; retry the change before restarting."
    fun label(id: String) = when (id) { "openai" -> "OpenAI"; "anthropic" -> "Anthropic Claude"; "openrouter" -> "OpenRouter (free)"; "groq" -> "Groq (free)"; else -> "Google Gemini" }

    fun key(ctx: Context, id: String): String {
        val uid = AiSession.uid
        if (uid.isBlank() || id !in ALL) return ""
        return if (id == "gemini") AiSession.key
        else loadKey(ctx, id, uid)
    }

    internal fun keyFor(ctx: Context, id: String, lease: AiSession.Lease): String {
        val geminiKey = AiSession.keyFor(lease)
        return when (id) {
            "gemini" -> geminiKey
            in ALL -> loadKey(ctx, id, lease.uid)
            else -> ""
        }
    }

    private fun loadKey(ctx: Context, id: String, uid: String): String =
        runCatching { KeyVault.loadBlob(ctx, "ai_key_$id", uid) }.getOrNull().orEmpty()

    /** Saving a key never sends it to a provider or confirms its billing configuration. */
    fun save(ctx: Context, lease: AiSession.Lease, id: String, key: String) {
        AiSession.requireActive(lease)
        val candidate = key.trim()
        if (candidate.isBlank()) throw AiException("Paste a key before saving it.")
        setKey(ctx, lease, id, candidate)
    }

    fun disconnect(ctx: Context, lease: AiSession.Lease, id: String) = setKey(ctx, lease, id, null)

    @Synchronized
    private fun setKey(ctx: Context, lease: AiSession.Lease, id: String, key: String?) {
        AiSession.requireActive(lease)
        if (id !in ALL) throw AiException("This provider is disabled in free-only mode.")
        // Replacing/removing a key also removes its statement, even if an older key is later restored.
        val changedLease = beginConfirmationChange(lease, id)
        persistConfirmation { KeyVault.clearBlobDurable(ctx, "ai_free_tier_$id", lease.uid) }
        AiSession.requireActive(changedLease)
        if (id == "gemini") AiSession.setKey(ctx, changedLease, key)
        else {
            if (key == null) KeyVault.clearBlob(ctx, "ai_key_$id", lease.uid)
            else KeyVault.saveBlob(ctx, "ai_key_$id", lease.uid, key)
            AiSession.requireActive(changedLease)
        }
        pendingConfirmationChanges.remove(lease.uid to id)
    }

    @Synchronized
    fun setFreeTierConfirmed(ctx: Context, lease: AiSession.Lease, id: String, savedKey: String, confirmed: Boolean) {
        AiSession.requireActive(lease)
        if (id !in ALL) throw AiException("This provider is disabled in free-only mode.")
        val currentKey = keyFor(ctx, id, lease)
        if (savedKey.isBlank() || currentKey != savedKey) throw AiException("The saved key changed. Review its account configuration again.")
        val changedLease = beginConfirmationChange(lease, id)
        persistConfirmation {
            if (confirmed) KeyVault.saveBlobDurable(ctx, "ai_free_tier_$id", lease.uid, FreeTierConfirmation.fingerprint(lease.uid, id, currentKey))
            else KeyVault.clearBlobDurable(ctx, "ai_free_tier_$id", lease.uid)
        }
        AiSession.requireActive(changedLease)
        pendingConfirmationChanges.remove(lease.uid to id)
    }

    private fun beginConfirmationChange(lease: AiSession.Lease, id: String): AiSession.Lease {
        pendingConfirmationChanges.add(lease.uid to id)
        return AiSession.credentialsChanged(lease)
    }

    private fun persistConfirmation(write: () -> Boolean) {
        if (!runCatching(write).getOrDefault(false)) throw AiException(SAVE_FAILED)
    }

    @Synchronized
    fun hasPendingConfirmationChange(id: String): Boolean = (AiSession.uid to id) in pendingConfirmationChanges

    fun isFreeTierConfirmed(ctx: Context, id: String): Boolean = runCatching {
        requireEligibleKey(ctx, id, AiSession.lease())
        true
    }.getOrDefault(false)

    /** All remote paths, including key tests, use the saved key and this account's explicit statement. */
    @Synchronized
    internal fun requireEligibleKey(ctx: Context, id: String, lease: AiSession.Lease): String {
        AiSession.requireActive(lease)
        if (id !in ALL) throw AiException("This provider is disabled in free-only mode.")
        if ((lease.uid to id) in pendingConfirmationChanges) throw AiException(SAVE_FAILED)
        val key = keyFor(ctx, id, lease).ifBlank { throw AiException("Save your ${label(id)} key in AI settings → Providers.") }
        val statement = runCatching { KeyVault.loadBlob(ctx, "ai_free_tier_$id", lease.uid) }.getOrNull()
        if (statement != FreeTierConfirmation.fingerprint(lease.uid, id, key)) {
            throw AiException("Confirm the free, unbilled account configuration for your saved ${label(id)} key in AI settings before using it.")
        }
        AiSession.requireActive(lease)
        return key
    }

    internal fun requireEligible(ctx: Context, id: String, lease: AiSession.Lease, key: String) {
        if (requireEligibleKey(ctx, id, lease) != key) throw AiException("The saved key changed. Try again with its confirmed configuration.")
    }

    suspend fun testSaved(ctx: Context, lease: AiSession.Lease, id: String): String {
        requireEligibleKey(ctx, id, lease)
        return AiRouter.provider(id).test(lease)
    }

    fun connected(ctx: Context): Set<String> = ALL.filter { isFreeTierConfirmed(ctx, it) && (it == "gemini" || com.familyhub.app.core.platform.Plugins.enabled(ctx, it)) }.toSet()
}

private fun http(url: String, headers: Map<String, String>, body: String?, requireEligible: () -> Unit): Pair<Int, String> {
    val c = (URL(url).openConnection() as HttpURLConnection).apply {
        requestMethod = if (body == null) "GET" else "POST"
        instanceFollowRedirects = false
        connectTimeout = 15_000; readTimeout = 90_000
        headers.forEach { (k, v) -> setRequestProperty(k, v) }
        setRequestProperty("Content-Type", "application/json; charset=utf-8")
    }
    try {
        requireEligible()
        if (body != null) { c.doOutput = true; c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) } }
        val code = c.responseCode
        val text = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
        requireEligible()
        return code to text
    } finally { c.disconnect() }
}

/** Clear messages for the usual problems, without echoing anything secret. */
private fun providerError(name: String, code: Int, text: String): AiException {
    val msg = runCatching { JSONObject(text).optJSONObject("error")?.optString("message") }.getOrNull().orEmpty().take(160)
    return AiException(when (code) {
        401, 403 -> "$name refused the key. Check it in AI settings → Providers."
        404 -> "$name doesn't have that model for this key."
        429 -> "$name says you are over your rate limit or credit. Try later or check your $name billing."
        in 500..599 -> "$name is having trouble right now. Try again shortly."
        else -> "$name error $code" + if (msg.isNotBlank()) ": $msg" else ""
    })
}

private fun requireFreeModel(provider: String, model: String) {
    if (!AiRouting.isFreeModel(provider, model)) throw AiException("This model is disabled in free-only mode.")
}

private fun textOf(m: GeminiClient.Msg) = m.parts.mapNotNull { it.text }.joinToString("\n")

/** Reads a server-sent-events stream line by line ("data: …"), calling [onData] for each payload. */
private fun sse(url: String, headers: Map<String, String>, body: String, requireEligible: () -> Unit, onData: (String) -> Unit): Pair<Int, String> {
    val c = (URL(url).openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = false
        requestMethod = "POST"; connectTimeout = 15_000; readTimeout = 120_000; doOutput = true
        headers.forEach { (k, v) -> setRequestProperty(k, v) }
        setRequestProperty("Content-Type", "application/json; charset=utf-8"); setRequestProperty("Accept", "text/event-stream")
    }
    try {
        requireEligible()
        c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
        val code = c.responseCode
        requireEligible()
        if (code !in 200..299) return code to c.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
        c.inputStream.bufferedReader().useLines { lines -> lines.forEach { l ->
            requireEligible()
            if (l.startsWith("data:")) onData(l.removePrefix("data:").trim())
        } }
        return code to ""
    } finally { c.disconnect() }
}

/** Any OpenAI-compatible API: OpenAI itself, and the free OpenRouter and Groq tiers (same request format, other address). */
open class OpenAiCompat(
    override val id: String,
    override val displayName: String,
    private val base: String,
    val DEFAULT_MODEL: String,
    private val modelOk: (String) -> Boolean,
    private val extraHeaders: Map<String, String> = emptyMap()
) : AiProvider {
    private fun auth(key: String) = mapOf("Authorization" to "Bearer $key") + extraHeaders

    private fun freeOnlyOptions(body: JSONObject): JSONObject = body.apply {
        if (id == "openrouter") {
            put("provider", JSONObject().put("allow_fallbacks", false)
                .put("max_price", JSONObject().put("prompt", 0).put("completion", 0).put("request", 0).put("image", 0)))
            put("plugins", JSONArray().put(JSONObject().put("id", "web").put("enabled", false))
                .put(JSONObject().put("id", "file-parser").put("enabled", false)))
        }
    }

    fun buildBody(req: GeminiClient.ChatRequest, model: String): String {
        requireFreeModel(id, model)
        val msgs = JSONArray().put(JSONObject().put("role", "system").put("content", req.system))
        req.messages.forEach { m ->
            val img = m.parts.firstOrNull { it.mime?.startsWith("image/") == true && it.base64 != null }
            if (img != null && m.fromUser) {
                msgs.put(JSONObject().put("role", "user").put("content", JSONArray()
                    .put(JSONObject().put("type", "text").put("text", textOf(m)))
                    .put(JSONObject().put("type", "image_url").put("image_url", JSONObject().put("url", "data:${img.mime};base64,${img.base64}")))))
            } else msgs.put(JSONObject().put("role", if (m.fromUser) "user" else "assistant").put("content", textOf(m)))
        }
        return freeOnlyOptions(JSONObject().put("model", model).put("messages", msgs).put("temperature", req.temperature))
            .apply { if (req.json) put("response_format", JSONObject().put("type", "json_object")) }.toString()
    }

    override suspend fun chat(req: GeminiClient.ChatRequest): GeminiClient.Reply {
        val lease = AiSession.lease()
        return withContext(Dispatchers.IO) {
            AiSession.requireActive(lease)
            val ctx = AiSession.appContext ?: throw AiException("AI is not ready yet.")
            val key = ProviderKeys.requireEligibleKey(ctx, id, lease)
            AiSession.limitMessage()?.let { throw AiException(it) }
            val model = req.model.takeIf(modelOk) ?: ProviderSettings.model(ctx, id).takeIf(modelOk) ?: DEFAULT_MODEL
            requireFreeModel(id, model)
            AiSession.requireActive(lease)
            val (code, text) = http("$base/chat/completions", auth(key), buildBody(req, model)) { ProviderKeys.requireEligible(ctx, id, lease, key) }
            if (code !in 200..299) throw providerError(displayName, code, text)
            val o = JSONObject(text)
            val out = o.optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("message")?.optString("content").orEmpty()
            val u = o.optJSONObject("usage")
            val inT = u?.optLong("prompt_tokens") ?: 0L; val outT = u?.optLong("completion_tokens") ?: 0L
            AiSession.requireActive(lease)
            AiSession.record(inT + outT, false)
            ProviderSettings.addCost(ctx, id, inT, outT)
            GeminiClient.Reply(out.ifBlank { "(No answer.)" }, emptyList(), "$displayName · $model", inT + outT, false)
        }
    }

    /** Streams the answer as it is written (OpenAI chat completions with stream=true). */
    suspend fun chatStream(req: GeminiClient.ChatRequest, lease: AiSession.Lease, onText: (String) -> Unit): GeminiClient.Reply {
        return withContext(Dispatchers.IO) {
            AiSession.requireActive(lease)
            val ctx = AiSession.appContext ?: throw AiException("AI is not ready yet.")
            val key = ProviderKeys.requireEligibleKey(ctx, id, lease)
            AiSession.limitMessage()?.let { throw AiException(it) }
            val model = req.model.takeIf(modelOk) ?: ProviderSettings.model(ctx, id).takeIf(modelOk) ?: DEFAULT_MODEL
            requireFreeModel(id, model)
            val body = JSONObject(buildBody(req, model)).put("stream", true).put("stream_options", JSONObject().put("include_usage", true)).toString()
            val sb = StringBuilder(); var inT = 0L; var outT = 0L
            AiSession.requireActive(lease)
            val (code, error) = sse("$base/chat/completions", auth(key), body, { ProviderKeys.requireEligible(ctx, id, lease, key) }) { d ->
                AiSession.requireActive(lease)
                if (d == "[DONE]") return@sse
                val o = runCatching { JSONObject(d) }.getOrNull() ?: return@sse
                o.optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("delta")?.optString("content")?.takeIf { it.isNotEmpty() && it != "null" }?.let { sb.append(it); onText(sb.toString()) }
                o.optJSONObject("usage")?.let { u -> inT = u.optLong("prompt_tokens"); outT = u.optLong("completion_tokens") }
            }
            if (code !in 200..299) throw providerError(displayName, code, error)
            AiSession.requireActive(lease)
            AiSession.record(inT + outT, false); ProviderSettings.addCost(ctx, id, inT, outT)
            GeminiClient.Reply(sb.toString().ifBlank { "(No answer.)" }, emptyList(), "$displayName · $model", inT + outT, false)
        }
    }

    override suspend fun listModels(lease: AiSession.Lease): List<String> = withContext(Dispatchers.IO) {
        requireFreeModel(id, DEFAULT_MODEL)
        val ctx = AiSession.appContext ?: throw AiException("AI is not ready yet.")
        val key = ProviderKeys.requireEligibleKey(ctx, id, lease)
        val (code, text) = http("$base/models", auth(key), null) { ProviderKeys.requireEligible(ctx, id, lease, key) }
        if (code !in 200..299) throw providerError(displayName, code, text)
        JSONObject(text).optJSONArray("data")?.let { a -> (0 until a.length()).map { a.getJSONObject(it).optString("id") } }.orEmpty()
            .filter { AiRouting.isFreeModel(id, it) }.sorted()
    }

    override suspend fun test(lease: AiSession.Lease): String = withContext(Dispatchers.IO) {
        requireFreeModel(id, DEFAULT_MODEL)
        val ctx = AiSession.appContext ?: throw AiException("AI is not ready yet.")
        val key = ProviderKeys.requireEligibleKey(ctx, id, lease)
        val body = freeOnlyOptions(JSONObject().put("model", DEFAULT_MODEL).put("max_tokens", 5)
            .put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", "Reply with OK")))).toString()
        val (code, text) = http("$base/chat/completions", auth(key), body) { ProviderKeys.requireEligible(ctx, id, lease, key) }
        if (code !in 200..299) throw providerError(displayName, code, text)
        DEFAULT_MODEL
    }
}

object OpenAiClient : OpenAiCompat("openai", "OpenAI", "https://api.openai.com/v1", "gpt-4o-mini", { it.startsWith("gpt") || it.startsWith("o") })

/** Free: openrouter.ai key (no card); "openrouter/free" picks a free model for each request. */
object OpenRouterClient : OpenAiCompat("openrouter", "OpenRouter (free)", "https://openrouter.ai/api/v1", AiRouting.OPENROUTER_FREE_MODEL, { AiRouting.isFreeModel("openrouter", it) },
    mapOf("X-Title" to "ALZERA"))

/** GroqCloud Free Plan: supports the pinned Qwen model. */
object GroqClient : OpenAiCompat("groq", "Groq (free)", "https://api.groq.com/openai/v1", AiRouting.GROQ_FREE_MODEL, { AiRouting.isFreeModel("groq", it) })

object AnthropicClient : AiProvider {
    override val id = "anthropic"
    override val displayName = "Anthropic Claude"
    const val DEFAULT_MODEL = "claude-haiku-4-5"
    private const val VERSION = "2023-06-01"

    fun buildBody(req: GeminiClient.ChatRequest, model: String): String {
        val msgs = JSONArray()
        // Claude needs turns to alternate and start with the user.
        val turns = req.messages.dropWhile { !it.fromUser }
        turns.forEach { m ->
            val img = m.parts.firstOrNull { it.mime?.startsWith("image/") == true && it.base64 != null }
            val content = if (img != null && m.fromUser) JSONArray()
                .put(JSONObject().put("type", "image").put("source", JSONObject().put("type", "base64").put("media_type", img.mime).put("data", img.base64)))
                .put(JSONObject().put("type", "text").put("text", textOf(m).ifBlank { "(image)" }))
            else textOf(m).ifBlank { "…" }
            msgs.put(JSONObject().put("role", if (m.fromUser) "user" else "assistant").put("content", content))
        }
        val system = req.system + if (req.json) "\nReply with one JSON object only." else ""
        return JSONObject().put("model", model).put("max_tokens", 2048).put("system", system).put("messages", msgs).put("temperature", req.temperature).toString()
    }

    private fun headers(key: String): Map<String, String> {
        requireFreeModel(id, DEFAULT_MODEL)
        return mapOf("x-api-key" to key, "anthropic-version" to VERSION)
    }

    override suspend fun chat(req: GeminiClient.ChatRequest): GeminiClient.Reply = withContext(Dispatchers.IO) {
        val ctx = AiSession.appContext ?: throw AiException("AI is not ready yet.")
        val lease = AiSession.lease()
        val key = ProviderKeys.requireEligibleKey(ctx, id, lease)
        AiSession.limitMessage()?.let { throw AiException(it) }
        val model = req.model.takeIf { it.startsWith("claude") } ?: ProviderSettings.model(ctx, id).ifBlank { DEFAULT_MODEL }
        val (code, text) = http("https://api.anthropic.com/v1/messages", headers(key), buildBody(req, model)) { ProviderKeys.requireEligible(ctx, id, lease, key) }
        if (code !in 200..299) throw providerError(displayName, code, text)
        val o = JSONObject(text)
        val parts = o.optJSONArray("content")
        val out = parts?.let { a -> (0 until a.length()).map { a.getJSONObject(it) }.filter { it.optString("type") == "text" }.joinToString("") { it.optString("text") } }.orEmpty()
        val u = o.optJSONObject("usage")
        val inT = u?.optLong("input_tokens") ?: 0L; val outT = u?.optLong("output_tokens") ?: 0L
        AiSession.record(inT + outT, false)
        ProviderSettings.addCost(ctx, id, inT, outT)
        GeminiClient.Reply(out.ifBlank { "(No answer.)" }, emptyList(), "Claude · $model", inT + outT, false)
    }

    /** Streams the answer as it is written (Anthropic Messages API with stream=true). */
    suspend fun chatStream(req: GeminiClient.ChatRequest, onText: (String) -> Unit): GeminiClient.Reply = withContext(Dispatchers.IO) {
        val ctx = AiSession.appContext ?: throw AiException("AI is not ready yet.")
        val lease = AiSession.lease()
        val key = ProviderKeys.requireEligibleKey(ctx, id, lease)
        AiSession.limitMessage()?.let { throw AiException(it) }
        val model = req.model.takeIf { it.startsWith("claude") } ?: ProviderSettings.model(ctx, id).ifBlank { DEFAULT_MODEL }
        val body = JSONObject(buildBody(req, model)).put("stream", true).toString()
        val sb = StringBuilder(); var inT = 0L; var outT = 0L
        val (code, error) = sse("https://api.anthropic.com/v1/messages", headers(key), body, { ProviderKeys.requireEligible(ctx, id, lease, key) }) { d ->
            val o = runCatching { JSONObject(d) }.getOrNull() ?: return@sse
            when (o.optString("type")) {
                "message_start" -> inT = o.optJSONObject("message")?.optJSONObject("usage")?.optLong("input_tokens") ?: 0L
                "content_block_delta" -> o.optJSONObject("delta")?.takeIf { it.optString("type") == "text_delta" }?.optString("text")?.let { sb.append(it); onText(sb.toString()) }
                "message_delta" -> outT = o.optJSONObject("usage")?.optLong("output_tokens") ?: outT
            }
        }
        if (code !in 200..299) throw providerError(displayName, code, error)
        AiSession.record(inT + outT, false); ProviderSettings.addCost(ctx, id, inT, outT)
        GeminiClient.Reply(sb.toString().ifBlank { "(No answer.)" }, emptyList(), "Claude · $model", inT + outT, false)
    }

    override suspend fun listModels(lease: AiSession.Lease): List<String> = withContext(Dispatchers.IO) {
        val ctx = AiSession.appContext ?: throw AiException("AI is not ready yet.")
        val key = ProviderKeys.requireEligibleKey(ctx, id, lease)
        val (code, text) = http("https://api.anthropic.com/v1/models", headers(key), null) { ProviderKeys.requireEligible(ctx, id, lease, key) }
        if (code !in 200..299) throw providerError(displayName, code, text)
        JSONObject(text).optJSONArray("data")?.let { a -> (0 until a.length()).map { a.getJSONObject(it).optString("id") } }.orEmpty()
    }

    override suspend fun test(lease: AiSession.Lease): String = withContext(Dispatchers.IO) {
        requireFreeModel(id, DEFAULT_MODEL)
        val ctx = AiSession.appContext ?: throw AiException("AI is not ready yet.")
        val key = ProviderKeys.requireEligibleKey(ctx, id, lease)
        val body = JSONObject().put("model", DEFAULT_MODEL).put("max_tokens", 5)
            .put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", "Reply with OK"))).toString()
        val (code, text) = http("https://api.anthropic.com/v1/messages", headers(key), body) { ProviderKeys.requireEligible(ctx, id, lease, key) }
        if (code !in 200..299) throw providerError(displayName, code, text)
        DEFAULT_MODEL
    }
}

/** Router settings, prices you can edit (they change), estimated spend and health/finance consent per provider. */
object ProviderSettings {
    private fun p(ctx: Context) = ctx.applicationContext.getSharedPreferences("ai_router_" + (AccountScope.key(AiSession.uid) ?: "signed_out"), Context.MODE_PRIVATE)

    fun mode(ctx: Context) = runCatching { AiRouting.Mode.valueOf(p(ctx).getString("mode", "MANUAL")!!) }.getOrDefault(AiRouting.Mode.MANUAL)
    fun setMode(ctx: Context, m: AiRouting.Mode) = p(ctx).edit().putString("mode", m.name).apply()
    fun chosen(ctx: Context) = p(ctx).getString("chosen", "gemini") ?: "gemini"
    fun setChosen(ctx: Context, id: String) = p(ctx).edit().putString("chosen", id).apply()
    fun fallback(ctx: Context): Set<String> = p(ctx).getStringSet("fallback", emptySet()).orEmpty()
    fun setFallback(ctx: Context, s: Set<String>) = p(ctx).edit().putStringSet("fallback", s).apply()
    fun model(ctx: Context, id: String) = p(ctx).getString("model_$id", "") ?: ""
    fun setModel(ctx: Context, id: String, m: String) = p(ctx).edit().putString("model_$id", m.trim()).apply()
    fun consent(ctx: Context): Set<String> = p(ctx).getStringSet("consent", emptySet()).orEmpty()
    fun setConsent(ctx: Context, s: Set<String>) = p(ctx).edit().putStringSet("consent", s).apply()

    /** US$ per million tokens (input, output). Defaults are rough; edit them in settings to match your plan. */
    val DEFAULT_PRICE = mapOf("gemini" to (0.10 to 0.40), "openrouter" to (0.0 to 0.0), "groq" to (0.0 to 0.0), "openai" to (0.15 to 0.60), "anthropic" to (1.0 to 5.0))
    fun price(ctx: Context, id: String): Pair<Double, Double> {
        val d = DEFAULT_PRICE[id] ?: (0.0 to 0.0)
        return (p(ctx).getFloat("pin_$id", d.first.toFloat()).toDouble()) to (p(ctx).getFloat("pout_$id", d.second.toFloat()).toDouble())
    }
    fun setPrice(ctx: Context, id: String, inP: Double, outP: Double) = p(ctx).edit().putFloat("pin_$id", inP.toFloat()).putFloat("pout_$id", outP.toFloat()).apply()

    fun addCost(ctx: Context, id: String, inT: Long, outT: Long) {
        val (a, b) = price(ctx, id)
        val month = java.text.SimpleDateFormat("yyyyMM", java.util.Locale.US).format(java.util.Date())
        val k = "cost_${id}_$month"
        p(ctx).edit().putFloat(k, p(ctx).getFloat(k, 0f) + AiRouting.cost(inT, outT, a, b).toFloat()).apply()
    }
    fun monthCost(ctx: Context, id: String): Double {
        val month = java.text.SimpleDateFormat("yyyyMM", java.util.Locale.US).format(java.util.Date())
        return p(ctx).getFloat("cost_${id}_$month", 0f).toDouble()
    }
}

/**
 * Picks who answers, by the person's choice: Manual (one provider), Preferred (with the fallbacks they allowed)
 * or Auto (cheapest connected among those allowed). The reply always names the provider and model.
 */
object AiRouter {
    fun provider(id: String): AiProvider = when (id) { "gemini" -> GeminiClient; "openrouter" -> OpenRouterClient; "groq" -> GroqClient; else -> throw AiException("This provider is disabled in free-only mode.") }

    /** SARAH AI is configured for free-tier providers only; paid OpenAI/Anthropic routes are excluded. */
    fun order(ctx: Context): List<String> = AiRouting.order(ProviderSettings.mode(ctx), ProviderSettings.chosen(ctx), ProviderKeys.connected(ctx),
        ProviderSettings.fallback(ctx), ProviderKeys.ALL.associateWith { ProviderSettings.price(ctx, it).first }, freeOnly = true)

    fun anyConnected(ctx: Context) = order(ctx).isNotEmpty()

    /** Streams through connected free-tier providers, applying family-data consent to every attempt. */
    suspend fun chatStream(
        ctx: Context,
        req: GeminiClient.ChatRequest,
        familyRequest: GeminiClient.ChatRequest? = null,
        lease: AiSession.Lease = AiSession.lease(),
        onText: (String) -> Unit
    ): GeminiClient.Reply {
        AiSession.requireActive(lease)
        val ids = order(ctx)
        if (ids.isEmpty()) throw AiException(
            if (ProviderKeys.connected(ctx).isEmpty()) "Save a Gemini, Groq or OpenRouter key and confirm its free, unbilled account configuration in AI settings → Providers. Local assistance is still available."
            else "SARAH AI is in free-only mode. Choose Gemini, Groq or OpenRouter; paid OpenAI and Anthropic routes are disabled.")
        var last: Exception? = null
        for ((n, id) in ids.withIndex()) {
            AiSession.requireActive(lease)
            try {
                val attempt = AiRouting.requestForProvider(id, ProviderSettings.consent(ctx), req, familyRequest)
                val r2 = attempt.copy(
                    webSearch = false,
                    model = when {
                        // Never let a saved custom OpenRouter model switch the zero-cost route to a paid model.
                        id == "openrouter" -> AiRouting.OPENROUTER_FREE_MODEL
                        n == 0 && ProviderSettings.mode(ctx) == AiRouting.Mode.MANUAL -> attempt.model
                        else -> ""
                    }
                )
                val r = when (id) {
                    "gemini" -> GeminiClient.chatStream(r2, lease, onText)
                    "openrouter" -> OpenRouterClient.chatStream(r2, lease, onText)
                    "groq" -> GroqClient.chatStream(r2, lease, onText)
                    else -> throw AiException("This provider is disabled in free-only mode.")
                }
                AiSession.requireActive(lease)
                val reply = r.copy(usedFamilyContext = attempt === familyRequest)
                if (n > 0) {
                    AuditLog.add(ctx, "AI router", "Answered by ${ProviderKeys.label(id)} after ${ProviderKeys.label(ids[0])} failed", "Fallback you allowed")
                    return reply.copy(model = reply.model + " (fallback)")
                }
                return reply
            } catch (e: AiException) { last = e }
        }
        throw last ?: AiException("No AI provider answered.")
    }
}
