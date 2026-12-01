package com.familyhub.app.core.ai

import android.content.Context
import android.util.Log
import com.familyhub.app.core.security.AccountScope
import com.familyhub.app.core.platform.AiRouting
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.util.Calendar
import java.util.Locale

class AiException(message: String) : Exception(message)

/** Remote operations use the current account's saved, explicitly confirmed free-tier key. */
interface AiProvider {
    val id: String
    val displayName: String
    suspend fun chat(req: GeminiClient.ChatRequest): GeminiClient.Reply
    suspend fun listModels(lease: AiSession.Lease = AiSession.lease()): List<String>
    /** Tests only a saved, confirmed key; there is no raw-key network entry point. */
    suspend fun test(lease: AiSession.Lease = AiSession.lease()): String
}

/**
 * The signed-in person's AI connection: their own key (from [KeyVault]), chosen model, limits and usage, all kept
 * on this phone only. Nothing here is shared with other family members.
 */
object AiSession {
    @Volatile var appContext: Context? = null
        private set
    data class Lease(val uid: String, val generation: Long)
    private data class Account(val lease: Lease, val key: String)
    @Volatile private var active = Account(Lease("", 0), "")

    private fun current(): Account? = active.takeIf {
        it.lease.uid.isNotBlank() && FirebaseAuth.getInstance().currentUser?.uid == it.lease.uid
    }

    val uid: String get() = current()?.lease?.uid.orEmpty()
    val key: String get() = current()?.key.orEmpty()

    fun lease() = current()?.lease ?: throw AiException("Sign in to use the assistant.")
    fun leaseFor(uid: String): Lease? = current()?.lease?.takeIf { it.uid == uid }
    fun requireActive(lease: Lease) { keyFor(lease) }

    fun keyFor(lease: Lease): String = current()?.takeIf { it.lease == lease }?.key
        ?: throw AiException("The signed-in account changed.")

    @Synchronized
    fun start(ctx: Context, uid: String) {
        if (uid.isBlank() || FirebaseAuth.getInstance().currentUser?.uid != uid) return
        appContext = ctx.applicationContext
        if (active.lease.uid == uid) return
        val key = runCatching { KeyVault.loadBlob(ctx, "ai_key_gemini", uid) }.getOrNull().orEmpty()
        active = Account(Lease(uid, active.lease.generation + 1), key)
    }

    @Synchronized
    internal fun setKey(ctx: Context, lease: Lease, newKey: String?) {
        val account = current()?.takeIf { it.lease == lease }
            ?: throw AiException("The signed-in account changed.")
        val value = newKey?.trim().orEmpty()
        if (value.isBlank()) KeyVault.clearBlob(ctx, "ai_key_gemini", account.lease.uid)
        else KeyVault.saveBlob(ctx, "ai_key_gemini", account.lease.uid, value)
        active = Account(account.lease.copy(generation = account.lease.generation + 1), value)
    }

    /** Revoke queued/in-flight operations even when the same key is removed and reconfirmed. */
    @Synchronized
    internal fun credentialsChanged(lease: Lease): Lease {
        val account = current()?.takeIf { it.lease == lease }
            ?: throw AiException("The signed-in account or saved AI configuration changed.")
        active = account.copy(lease = account.lease.copy(generation = account.lease.generation + 1))
        return active.lease
    }

    @Synchronized
    fun signOut() {
        active = Account(Lease("", active.lease.generation + 1), "")
    }

    private fun prefs() = AccountScope.key(uid)?.let { owner ->
        appContext?.getSharedPreferences("ai_settings_$owner", Context.MODE_PRIVATE)
    }

    /** Empty means automatic (the cheapest free model that works). */
    var model: String
        get() = when (val model = prefs()?.getString("model", "").orEmpty()) {
            "gemini-flash-lite-latest" -> AiRouting.GEMINI_MODELS[0]
            "gemini-flash-latest" -> AiRouting.GEMINI_MODELS[1]
            else -> model.takeIf { AiRouting.isFreeModel("gemini", it) }.orEmpty()
        }
        set(v) { prefs()?.edit()?.putString("model", v)?.apply() }

    var dailyLimit: Int
        get() = prefs()?.getInt("dailyLimit", 100) ?: 100
        set(v) { prefs()?.edit()?.putInt("dailyLimit", v.coerceIn(1, 5000))?.apply() }

    var monthlyLimit: Int
        get() = prefs()?.getInt("monthlyLimit", 1500) ?: 1500
        set(v) { prefs()?.edit()?.putInt("monthlyLimit", v.coerceIn(1, 100_000))?.apply() }

    // Search grounding is outside the free-only routes.
    val webSearchAllowed: Boolean get() = false

    private fun dayKey(now: Long): String {
        val c = Calendar.getInstance().apply { timeInMillis = now }
        return String.format(Locale.US, "%04d%02d%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))
    }

    data class Usage(val today: Int, val month: Int, val tokensToday: Long, val tokensMonth: Long, val searchesMonth: Int)

    fun usage(now: Long = System.currentTimeMillis()): Usage {
        val p = prefs() ?: return Usage(0, 0, 0, 0, 0)
        val d = dayKey(now)
        val m = d.take(6)
        return Usage(
            p.getInt("req_$d", 0), p.getInt("req_$m", 0), p.getLong("tok_$d", 0), p.getLong("tok_$m", 0), p.getInt("web_$m", 0)
        )
    }

    fun record(tokens: Long, searched: Boolean, now: Long = System.currentTimeMillis()) {
        val p = prefs() ?: return
        val d = dayKey(now)
        val m = d.take(6)
        p.edit()
            .putInt("req_$d", p.getInt("req_$d", 0) + 1).putInt("req_$m", p.getInt("req_$m", 0) + 1)
            .putLong("tok_$d", p.getLong("tok_$d", 0) + tokens).putLong("tok_$m", p.getLong("tok_$m", 0) + tokens)
            .putInt("web_$m", p.getInt("web_$m", 0) + if (searched) 1 else 0)
            .apply()
    }

    /** Null if a request may go now; otherwise the message to show (limits set in AI settings). */
    fun limitMessage(now: Long = System.currentTimeMillis()): String? {
        val u = usage(now)
        return AiLimiter.usageLimit(u.today, u.month, dailyLimit, monthlyLimit) ?: AiLimiter.tryAcquire(now)
    }
}

/**
 * Google's Gemini API, called directly with the person's own key (never a key built into the app). Picks the chosen
 * model, or the cheapest working free model, and never switches to a paid-only model by itself.
 */
object GeminiClient : AiProvider {
    private const val API = "https://generativelanguage.googleapis.com/v1beta"
    // The lite model answers fastest and has been the most available on the free tier.
    private val PREFERRED = AiRouting.GEMINI_MODELS

    override val id = "gemini"
    override val displayName = "Google Gemini"


    data class Turn(val fromUser: Boolean, val text: String)

    /** One piece of a message: text, or a file (image, PDF or text) sent inline as base64. */
    data class Part(val text: String? = null, val mime: String? = null, val base64: String? = null)
    data class Msg(val fromUser: Boolean, val parts: List<Part>)
    data class Source(val title: String, val url: String)
    data class ChatRequest(
        val system: String,
        val messages: List<Msg>,
        val model: String = "",
        val webSearch: Boolean = false,
        val json: Boolean = false,
        val temperature: Double = 0.4
    )
    data class Reply(
        val text: String,
        val sources: List<Source>,
        val model: String,
        val tokens: Long,
        /** True when Google Search was actually used for this answer. */
        val searched: Boolean,
        val usedFamilyContext: Boolean = false
    )

    private class ModelUnavailable(message: String) : Exception(message)

    fun isConfigured(): Boolean = AiSession.appContext?.let { ProviderKeys.isFreeTierConfirmed(it, id) } ?: false

    private fun eligibleKey(lease: AiSession.Lease): String = ProviderKeys.requireEligibleKey(
        AiSession.appContext ?: throw AiException("AI is not ready yet."), id, lease)

    private fun requireEligible(lease: AiSession.Lease, key: String) = ProviderKeys.requireEligible(
        AiSession.appContext ?: throw AiException("AI is not ready yet."), id, lease, key)

    /** Returns the model's text reply. With [json] = true the reply is a JSON object. */
    suspend fun generate(system: String, turns: List<Turn>, json: Boolean = false, temperature: Double = 0.4): String =
        chat(ChatRequest(system, turns.map { Msg(it.fromUser, listOf(Part(text = it.text))) }, AiSession.model, false, json, temperature)).text

    override suspend fun chat(req: ChatRequest): Reply {
        val lease = AiSession.lease()
        return withContext(Dispatchers.IO) {
            val key = eligibleKey(lease)
            AiSession.limitMessage()?.let { throw AiException(it) }
            val body = buildBody(req.copy(webSearch = false))

            var lastError: Exception? = null
            for (model in allowedModels(req.model)) {
                try {
                    AiSession.requireActive(lease)
                    val reply = call(lease, key, model, body)
                    AiSession.requireActive(lease)
                    AiSession.record(reply.tokens, reply.searched)
                    return@withContext reply
                } catch (e: ModelUnavailable) {
                    lastError = e
                }
            }
            throw AiException(lastError?.message ?: "No AI model is available for this key right now.")
        }
    }

    private fun allowedModels(selected: String): List<String> =
        if (selected in PREFERRED) listOf(selected) else PREFERRED

    override suspend fun listModels(lease: AiSession.Lease): List<String> {
        eligibleKey(lease)
        return PREFERRED
    }

    override suspend fun test(lease: AiSession.Lease): String = withContext(Dispatchers.IO) {
        val key = eligibleKey(lease)
        val body = JSONObject()
            .put("contents", JSONArray().put(JSONObject().put("role", "user").put("parts", JSONArray().put(JSONObject().put("text", "Reply with OK")))))
            .put("generationConfig", JSONObject().put("maxOutputTokens", 5))
            .toString()
        var last: Exception? = null
        for (m in PREFERRED) {
            try {
                call(lease, key, m, body, allowEmpty = true)
                return@withContext m
            } catch (e: ModelUnavailable) {
                last = e
            }
        }
        throw AiException(last?.message ?: "The key works, but no free model answered.")
    }

    private fun open(key: String, url: String, method: String): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            instanceFollowRedirects = false
            connectTimeout = 15_000
            readTimeout = 60_000
            setRequestProperty("x-goog-api-key", key)
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
        }

    private fun call(lease: AiSession.Lease, key: String, model: String, body: String, allowEmpty: Boolean = false): Reply {
        requireEligible(lease, key)
        val conn = open(key, "$API/models/$model:generateContent", "POST")
        try {
            requireEligible(lease, key)
            conn.doOutput = true
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.use { it.readText() }.orEmpty()
            requireEligible(lease, key)
            if (code !in 200..299) {
                throw errorFor(code, text, model, false)
            }
            return parse(text, model, allowEmpty)
        } catch (e: UnknownHostException) {
            throw AiException(GeminiErrors.NETWORK)
        } catch (e: SocketTimeoutException) {
            throw AiException(GeminiErrors.TIMEOUT)
        } finally {
            conn.disconnect()
        }
    }

    private fun errorFor(code: Int, text: String, model: String, webSearch: Boolean): Exception {
        Log.w("GeminiClient", "$model -> HTTP $code")
        val r = GeminiErrors.classify(code, text, model, webSearch)
        return if (r.tryNextModel) ModelUnavailable(r.message) else AiException(r.message)
    }

    /** Reads one full response (or the last streamed chunk set) into a reply. */
    private fun parse(text: String, model: String, allowEmpty: Boolean): Reply {
        val root = JSONObject(text)
        val cands = root.optJSONArray("candidates")
        val tokens = root.optJSONObject("usageMetadata")?.optLong("totalTokenCount", 0L) ?: 0L
        if (cands == null || cands.length() == 0) {
            if (allowEmpty) return Reply("", emptyList(), model, tokens, false)
            val reason = root.optJSONObject("promptFeedback")?.optString("blockReason").orEmpty()
            throw AiException(if (reason.isNotBlank()) "The AI could not answer that ($reason)." else "The AI gave no answer.")
        }
        val cand = cands.getJSONObject(0)
        val parts = cand.optJSONObject("content")?.optJSONArray("parts") ?: JSONArray()
        val sb = StringBuilder()
        for (i in 0 until parts.length()) {
            val p = parts.getJSONObject(i)
            if (p.optBoolean("thought", false)) continue
            sb.append(p.optString("text"))
        }
        // Sources come only from Google's grounding data, never from the model's own text.
        val sources = ArrayList<Source>()
        val gm = cand.optJSONObject("groundingMetadata")
        gm?.optJSONArray("groundingChunks")?.let { chunks ->
            for (i in 0 until chunks.length()) {
                val web = chunks.getJSONObject(i).optJSONObject("web") ?: continue
                val uri = web.optString("uri")
                if (uri.startsWith("http")) sources.add(Source(web.optString("title").ifBlank { uri }, uri))
            }
        }
        val searched = gm != null && (sources.isNotEmpty() || (gm.optJSONArray("webSearchQueries")?.length() ?: 0) > 0)
        val out = sb.toString().trim()
        if (out.isEmpty() && !allowEmpty) throw AiException("The AI gave an empty answer. Please ask again.")
        return Reply(out, sources.distinctBy { it.url }, model, tokens, searched)
    }

    private fun buildBody(req: ChatRequest): String = JSONObject().apply {
        put("systemInstruction", JSONObject().put("parts", JSONArray().put(JSONObject().put("text", req.system))))
        val contents = JSONArray()
        for (m in req.messages) {
            val parts = JSONArray()
            for (p in m.parts) {
                if (p.base64 != null && p.mime != null) {
                    parts.put(JSONObject().put("inline_data", JSONObject().put("mime_type", p.mime).put("data", p.base64)))
                } else if (!p.text.isNullOrEmpty()) parts.put(JSONObject().put("text", p.text))
            }
            if (parts.length() > 0) contents.put(JSONObject().put("role", if (m.fromUser) "user" else "model").put("parts", parts))
        }
        put("contents", contents)
        val cfg = JSONObject().put("temperature", req.temperature)
        if (req.json && !req.webSearch) cfg.put("responseMimeType", "application/json")
        put("generationConfig", cfg)
        if (req.webSearch) put("tools", JSONArray().put(JSONObject().put("google_search", JSONObject())))
    }.toString()

    /**
     * Like [chat], but the answer arrives piece by piece: [onText] gets the text so far. Cancelling the calling
     * coroutine (Stop) closes the connection at once.
     */
    suspend fun chatStream(req: ChatRequest, lease: AiSession.Lease, onText: (String) -> Unit): Reply {
        return withContext(Dispatchers.IO) {
            val key = eligibleKey(lease)
            AiSession.limitMessage()?.let { throw AiException(it) }
            val body = buildBody(req.copy(webSearch = false))
            var lastError: Exception? = null
            for (model in allowedModels(req.model)) {
                try {
                    AiSession.requireActive(lease)
                    val reply = stream(lease, key, model, body, false) { text ->
                        requireEligible(lease, key)
                        onText(text)
                    }
                    AiSession.requireActive(lease)
                    AiSession.record(reply.tokens, reply.searched)
                    return@withContext reply
                } catch (e: ModelUnavailable) {
                    lastError = e
                }
            }
            throw AiException(lastError?.message ?: "No AI model is available for this key right now.")
        }
    }

    private suspend fun stream(lease: AiSession.Lease, key: String, model: String, body: String, webSearch: Boolean, onText: (String) -> Unit): Reply {
        requireEligible(lease, key)
        val conn = open(key, "$API/models/$model:streamGenerateContent?alt=sse", "POST")
        val ctx = kotlin.coroutines.coroutineContext
        val stop = ctx[kotlinx.coroutines.Job]?.invokeOnCompletion { try { conn.disconnect() } catch (_: Exception) { } }
        try {
            requireEligible(lease, key)
            conn.doOutput = true
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            requireEligible(lease, key)
            if (code !in 200..299) {
                throw errorFor(code, conn.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty(), model, webSearch)
            }
            val sb = StringBuilder()
            val sources = ArrayList<Source>()
            var tokens = 0L
            var searched = false
            var blocked = ""
            conn.inputStream.bufferedReader().useLines { lines ->
                for (line in lines) {
                    ctx.ensureActive()
                    requireEligible(lease, key)
                    if (!line.startsWith("data:")) continue
                    val chunk = try { JSONObject(line.removePrefix("data:").trim()) } catch (e: Exception) { continue }
                    chunk.optJSONObject("usageMetadata")?.optLong("totalTokenCount", 0L)?.let { if (it > 0) tokens = it }
                    chunk.optJSONObject("promptFeedback")?.optString("blockReason")?.let { if (it.isNotBlank()) blocked = it }
                    val cand = chunk.optJSONArray("candidates")?.optJSONObject(0) ?: continue
                    val parts = cand.optJSONObject("content")?.optJSONArray("parts")
                    if (parts != null) for (i in 0 until parts.length()) {
                        val p = parts.getJSONObject(i)
                        if (!p.optBoolean("thought", false)) sb.append(p.optString("text"))
                    }
                    cand.optJSONObject("groundingMetadata")?.let { gm ->
                        gm.optJSONArray("groundingChunks")?.let { ch ->
                            for (i in 0 until ch.length()) {
                                val web = ch.getJSONObject(i).optJSONObject("web") ?: continue
                                val uri = web.optString("uri")
                                if (uri.startsWith("http")) sources.add(Source(web.optString("title").ifBlank { uri }, uri))
                            }
                        }
                        if (sources.isNotEmpty() || (gm.optJSONArray("webSearchQueries")?.length() ?: 0) > 0) searched = true
                    }
                    if (sb.isNotEmpty()) onText(sb.toString())
                }
            }
            val out = sb.toString().trim()
            if (out.isEmpty()) throw AiException(if (blocked.isNotBlank()) "The AI could not answer that ($blocked)." else "The AI gave an empty answer. Please ask again.")
            return Reply(out, sources.distinctBy { it.url }, model, tokens, searched)
        } catch (e: java.io.IOException) {
            ctx.ensureActive()
            if (e is UnknownHostException) throw AiException(GeminiErrors.NETWORK)
            if (e is SocketTimeoutException) throw AiException(GeminiErrors.TIMEOUT)
            throw AiException(GeminiErrors.INTERRUPTED)
        } finally {
            stop?.dispose()
            conn.disconnect()
        }
    }

}
