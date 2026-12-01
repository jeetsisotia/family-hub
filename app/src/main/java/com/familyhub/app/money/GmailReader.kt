package com.familyhub.app.money

import android.accounts.Account
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.text.Html
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.security.AccountScope
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.Scope
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

class GmailAuthException(message: String) : Exception(message)

/**
 * Reads bank alert emails with read-only Gmail access that the person grants on the Google screen.
 * Only the subject and the short preview of matching emails are read; nothing is stored except what is imported.
 */
object GmailReader {
    private const val SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
    private const val API = "https://gmail.googleapis.com/gmail/v1/users/me"

    /** A token is usable only by the account session that requested it; never persist the token. */
    class Access internal constructor(val lease: AiSession.Lease, internal val token: String)

    sealed class Auth {
        data class Token(val token: Access) : Auth()
        data class NeedsConsent(val result: AuthorizationResult) : Auth()
    }

    fun requireActive(lease: AiSession.Lease) {
        if (AiSession.leaseFor(lease.uid) != lease) throw CancellationException("The signed-in account changed.")
    }

    private fun request(lease: AiSession.Lease): AuthorizationRequest {
        requireActive(lease)
        val user = FirebaseAuth.getInstance().currentUser?.takeIf { it.uid == lease.uid }
        val email = user?.providerData?.firstOrNull { it.providerId == "google.com" }?.email
            ?.takeIf { it.isNotBlank() } ?: throw GmailAuthException("Sign in with Google to connect Gmail.")
        return AuthorizationRequest.builder().setAccount(Account(email, "com.google"))
            .setRequestedScopes(listOf(Scope(SCOPE))).build()
    }

    private fun prefs(context: Context, lease: AiSession.Lease): android.content.SharedPreferences {
        requireActive(lease)
        val owner = AccountScope.key(lease.uid) ?: throw CancellationException("Sign in to connect Gmail.")
        return context.getSharedPreferences("gmail_reader_$owner", Context.MODE_PRIVATE)
    }

    fun isConnected(context: Context, lease: AiSession.Lease): Boolean = prefs(context, lease).getBoolean("connected", false)

    /** Legacy device-wide opt-ins have no verified owner and are left untouched. */
    fun enableBackground(context: Context, access: Access) {
        prefs(context, access.lease).edit().putBoolean("connected", true).apply()
    }

    /** Returns a token straight away if access was granted before, otherwise the consent screen to show. */
    suspend fun authorize(activity: Activity, lease: AiSession.Lease): Auth {
        val result = Identity.getAuthorizationClient(activity).authorize(request(lease)).await()
        requireActive(lease)
        val token = result.accessToken
        return if (result.hasResolution() || token.isNullOrBlank()) Auth.NeedsConsent(result) else Auth.Token(Access(lease, token))
    }

    fun tokenFromConsent(context: Context, data: Intent?, lease: AiSession.Lease): Access? = try {
        requireActive(lease)
        val token = Identity.getAuthorizationClient(context).getAuthorizationResultFromIntent(data).accessToken
        requireActive(lease)
        token?.takeIf { it.isNotBlank() }?.let { Access(lease, it) }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        null
    }

    private suspend fun get(url: String, access: Access): JSONObject {
        currentCoroutineContext().ensureActive()
        requireActive(access.lease)
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.instanceFollowRedirects = false
        conn.setRequestProperty("Authorization", "Bearer ${access.token}")
        conn.connectTimeout = 15_000
        conn.readTimeout = 20_000
        try {
            currentCoroutineContext().ensureActive()
            requireActive(access.lease)
            val code = conn.responseCode
            currentCoroutineContext().ensureActive()
            requireActive(access.lease)
            if (code == 401 || code == 403) {
                val err = conn.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                throw GmailAuthException(
                    if ("SERVICE_DISABLED" in err || "has not been used" in err) "Gmail access is not switched on for this app yet."
                    else "Gmail access expired. Connect Gmail again."
                )
            }
            if (code !in 200..299) throw Exception("Gmail returned error $code")
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            currentCoroutineContext().ensureActive()
            requireActive(access.lease)
            return JSONObject(body)
        } finally {
            conn.disconnect()
        }
    }

    private inline fun <T> optional(block: () -> T): T? = try {
        block()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        null
    }

    @Suppress("DEPRECATION")
    private fun decode(s: String): String = Html.fromHtml(s).toString()

    private fun b64url(s: String): ByteArray = android.util.Base64.decode(s, android.util.Base64.URL_SAFE or android.util.Base64.NO_WRAP)

    /** The readable text of a message (plain text, or HTML turned into text), from a format=full payload. */
    private fun bodyText(payload: JSONObject?): String {
        if (payload == null) return ""
        val plain = StringBuilder(); val html = StringBuilder()
        fun walk(p: JSONObject) {
            val mime = p.optString("mimeType"); val data = p.optJSONObject("body")?.optString("data").orEmpty()
            if (data.isNotBlank() && p.optString("filename").isBlank()) runCatching {
                val t = String(b64url(data), Charsets.UTF_8)
                when (mime) { "text/plain" -> { plain.append(t); plain.append('\n') }; "text/html" -> { html.append(t) } }
                Unit
            }
            p.optJSONArray("parts")?.let { a -> for (i in 0 until a.length()) walk(a.getJSONObject(i)) }
        }
        walk(payload)
        return (if (plain.isNotBlank()) plain.toString() else decode(html.toString())).replace(Regex("\\s+"), " ").take(6000)
    }

    data class StatementPdf(val messageId: String, val sender: String, val subject: String, val receivedMillis: Long, val bytes: ByteArray)

    /** Card and bank statement PDFs attached to emails (most are locked with a password; see [PdfText]). */
    suspend fun fetchStatementPdfs(token: Access, days: Int, max: Int = 25): List<StatementPdf> = withContext(Dispatchers.IO) {
        ensureActive()
        requireActive(token.lease)
        val q = "newer_than:${days}d has:attachment filename:pdf (statement OR \"credit card\" OR \"card account\")"
        val msgs = get("$API/messages?maxResults=$max&q=" + URLEncoder.encode(q, "UTF-8"), token).optJSONArray("messages") ?: return@withContext emptyList()
        val out = ArrayList<StatementPdf>()
        for (i in 0 until msgs.length()) {
            ensureActive()
            val id = msgs.getJSONObject(i).optString("id")
            val m = optional { get("$API/messages/$id?format=full", token) } ?: continue
            val headers = m.optJSONObject("payload")?.optJSONArray("headers")
            var from = ""; var subject = ""
            if (headers != null) for (h in 0 until headers.length()) { val o = headers.getJSONObject(h)
                when (o.optString("name").lowercase()) { "from" -> from = o.optString("value"); "subject" -> subject = o.optString("value") } }
            val sender = from.substringAfter('<', from).substringBefore('>').substringAfter('@', from)
            val date = m.optString("internalDate").toLongOrNull() ?: continue
            fun parts(p: JSONObject, acc: MutableList<JSONObject>) { acc.add(p); p.optJSONArray("parts")?.let { a -> for (k in 0 until a.length()) parts(a.getJSONObject(k), acc) } }
            val all = ArrayList<JSONObject>(); m.optJSONObject("payload")?.let { parts(it, all) }
            for (p in all.filter { it.optString("filename").lowercase().endsWith(".pdf") }) {
                val attId = p.optJSONObject("body")?.optString("attachmentId").orEmpty()
                if (attId.isBlank()) continue
                val att = optional { get("$API/messages/$id/attachments/$attId", token) } ?: continue
                val data = att.optString("data"); if (data.isBlank()) continue
                out.add(StatementPdf(id, sender, decode(subject), date, b64url(data)))
                break
            }
        }
        requireActive(token.lease)
        out
    }

    /** Bills, renewals, policy dates and pending actions in email from the last [days] days. */
    suspend fun fetchAlerts(token: Access, days: Int, max: Int = 150): List<ParsedAlert> = withContext(Dispatchers.IO) {
        ensureActive()
        requireActive(token.lease)
        val q = "newer_than:${days}d -category:promotions -category:social " +
            "(\"due date\" OR \"payment due\" OR \"is due\" OR renewal OR renew OR expiry OR expires OR premium OR " +
            "statement OR \"action required\" OR kyc OR subscription OR \"bill\")"
        val list = get("$API/messages?maxResults=$max&q=" + URLEncoder.encode(q, "UTF-8"), token)
        val msgs = list.optJSONArray("messages") ?: return@withContext emptyList()
        val out = ArrayList<ParsedAlert>()
        for (i in 0 until msgs.length()) {
            ensureActive()
            val id = msgs.getJSONObject(i).optString("id")
            if (id.isBlank()) continue
            val m = try {
                get("$API/messages/$id?format=metadata&metadataHeaders=From&metadataHeaders=Subject", token)
            } catch (e: GmailAuthException) {
                throw e
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                continue
            }
            val headers = m.optJSONObject("payload")?.optJSONArray("headers")
            var from = ""
            var subject = ""
            if (headers != null) {
                for (h in 0 until headers.length()) {
                    val o = headers.getJSONObject(h)
                    when (o.optString("name").lowercase()) {
                        "from" -> from = o.optString("value")
                        "subject" -> subject = o.optString("value")
                    }
                }
            }
            val sender = from.substringAfter('<', from).substringBefore('>').substringAfter('@', from)
            var text = decode(subject) + ". " + decode(m.optString("snippet"))
            val date = m.optString("internalDate").toLongOrNull() ?: continue
            // Bills and statements: read the whole email, not just the preview, so the amount, minimum and due date are found.
            if (Regex("(?i)statement|due|bill|e-?mandate|payment").containsMatchIn(subject)) optional {
                val full = get("$API/messages/$id?format=full", token)
                text = decode(subject) + ". " + bodyText(full.optJSONObject("payload"))
            }
            AlertParser.parse(text, sender, date, "Email", "mail$id")?.let { out.add(it) }
        }
        requireActive(token.lease)
        out.sortedByDescending { it.receivedMillis }
            .distinctBy { it.kind + "|" + it.title.lowercase() + "|" + (it.dueMillis?.let { d -> d / 86_400_000L } ?: "") }
    }

    /** A token without showing anything, if the person already allowed Gmail; null otherwise. */
    suspend fun silentToken(context: Context, lease: AiSession.Lease): Access? {
        if (!isConnected(context, lease)) return null
        return try {
            val r = Identity.getAuthorizationClient(context).authorize(request(lease)).await()
            requireActive(lease)
            if (r.hasResolution()) null else r.accessToken?.takeIf { it.isNotBlank() }?.let { Access(lease, it) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            requireActive(lease)
            null
        }
    }

    /** Bank and card alert emails from the last [days] days, newest first. */
    suspend fun fetch(token: Access, days: Int, max: Int = 120): List<ParsedTxn> = withContext(Dispatchers.IO) {
        ensureActive()
        requireActive(token.lease)
        val q = "newer_than:${days}d -category:promotions " +
            "(debited OR credited OR spent OR \"transaction alert\" OR \"payment received\" OR \"txn\" OR \"upi\")"
        val list = get("$API/messages?maxResults=$max&q=" + URLEncoder.encode(q, "UTF-8"), token)
        val msgs = list.optJSONArray("messages") ?: return@withContext emptyList()
        val out = ArrayList<ParsedTxn>()
        for (i in 0 until msgs.length()) {
            ensureActive()
            val id = msgs.getJSONObject(i).optString("id")
            if (id.isBlank()) continue
            val m = try {
                get("$API/messages/$id?format=metadata&metadataHeaders=From&metadataHeaders=Subject", token)
            } catch (e: GmailAuthException) {
                throw e
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                continue
            }
            val headers = m.optJSONObject("payload")?.optJSONArray("headers")
            var from = ""
            var subject = ""
            if (headers != null) {
                for (h in 0 until headers.length()) {
                    val o = headers.getJSONObject(h)
                    when (o.optString("name").lowercase()) {
                        "from" -> from = o.optString("value")
                        "subject" -> subject = o.optString("value")
                    }
                }
            }
            val sender = from.substringAfter('<', from).substringBefore('>').substringAfter('@', from)
            val text = decode(subject) + ". " + decode(m.optString("snippet"))
            val date = m.optString("internalDate").toLongOrNull() ?: continue
            TxnParser.parse(text, sender, date, "Email")?.let { out.add(it.copy(key = "email-$id")) }
        }
        requireActive(token.lease)
        out
    }
}
