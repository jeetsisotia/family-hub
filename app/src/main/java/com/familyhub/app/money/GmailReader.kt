package com.familyhub.app.money

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.text.Html
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.Scope
import kotlinx.coroutines.Dispatchers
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

    sealed class Auth {
        data class Token(val token: String) : Auth()
        data class NeedsConsent(val result: AuthorizationResult) : Auth()
    }

    private fun request(): AuthorizationRequest =
        AuthorizationRequest.builder().setRequestedScopes(listOf(Scope(SCOPE))).build()

    /** Returns a token straight away if access was granted before, otherwise the consent screen to show. */
    suspend fun authorize(activity: Activity): Auth {
        val result = Identity.getAuthorizationClient(activity).authorize(request()).await()
        val token = result.accessToken
        return if (result.hasResolution() || token.isNullOrBlank()) Auth.NeedsConsent(result) else Auth.Token(token)
    }

    fun tokenFromConsent(context: Context, data: Intent?): String? = try {
        Identity.getAuthorizationClient(context).getAuthorizationResultFromIntent(data).accessToken
    } catch (e: Exception) {
        null
    }

    private fun get(url: String, token: String): JSONObject {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.setRequestProperty("Authorization", "Bearer $token")
        conn.connectTimeout = 15_000
        conn.readTimeout = 20_000
        try {
            val code = conn.responseCode
            if (code == 401 || code == 403) {
                val err = conn.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                throw GmailAuthException(
                    if ("SERVICE_DISABLED" in err || "has not been used" in err) "Gmail access is not switched on for this app yet."
                    else "Gmail access expired. Connect Gmail again."
                )
            }
            if (code !in 200..299) throw Exception("Gmail returned error $code")
            return JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
        } finally {
            conn.disconnect()
        }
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
    suspend fun fetchStatementPdfs(token: String, days: Int, max: Int = 25): List<StatementPdf> = withContext(Dispatchers.IO) {
        val q = "newer_than:${days}d has:attachment filename:pdf (statement OR \"credit card\" OR \"card account\")"
        val msgs = get("$API/messages?maxResults=$max&q=" + URLEncoder.encode(q, "UTF-8"), token).optJSONArray("messages") ?: return@withContext emptyList()
        val out = ArrayList<StatementPdf>()
        for (i in 0 until msgs.length()) {
            val id = msgs.getJSONObject(i).optString("id")
            val m = runCatching { get("$API/messages/$id?format=full", token) }.getOrNull() ?: continue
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
                val att = runCatching { get("$API/messages/$id/attachments/$attId", token) }.getOrNull() ?: continue
                val data = att.optString("data"); if (data.isBlank()) continue
                out.add(StatementPdf(id, sender, decode(subject), date, b64url(data)))
                break
            }
        }
        out
    }

    /** Bills, renewals, policy dates and pending actions in email from the last [days] days. */
    suspend fun fetchAlerts(token: String, days: Int, max: Int = 150): List<ParsedAlert> = withContext(Dispatchers.IO) {
        val q = "newer_than:${days}d -category:promotions -category:social " +
            "(\"due date\" OR \"payment due\" OR \"is due\" OR renewal OR renew OR expiry OR expires OR premium OR " +
            "statement OR \"action required\" OR kyc OR subscription OR \"bill\")"
        val list = get("$API/messages?maxResults=$max&q=" + URLEncoder.encode(q, "UTF-8"), token)
        val msgs = list.optJSONArray("messages") ?: return@withContext emptyList()
        val out = ArrayList<ParsedAlert>()
        for (i in 0 until msgs.length()) {
            val id = msgs.getJSONObject(i).optString("id")
            if (id.isBlank()) continue
            val m = try {
                get("$API/messages/$id?format=metadata&metadataHeaders=From&metadataHeaders=Subject", token)
            } catch (e: GmailAuthException) {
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
            if (Regex("(?i)statement|due|bill|e-?mandate|payment").containsMatchIn(subject)) runCatching {
                val full = get("$API/messages/$id?format=full", token)
                text = decode(subject) + ". " + bodyText(full.optJSONObject("payload"))
            }
            AlertParser.parse(text, sender, date, "Email", "mail$id")?.let { out.add(it) }
        }
        out.sortedByDescending { it.receivedMillis }
            .distinctBy { it.kind + "|" + it.title.lowercase() + "|" + (it.dueMillis?.let { d -> d / 86_400_000L } ?: "") }
    }

    /** A token without showing anything, if the person already allowed Gmail; null otherwise. */
    suspend fun silentToken(context: Context): String? = try {
        val r = Identity.getAuthorizationClient(context).authorize(request()).await()
        if (r.hasResolution()) null else r.accessToken
    } catch (e: Exception) {
        null
    }

    /** Bank and card alert emails from the last [days] days, newest first. */
    suspend fun fetch(token: String, days: Int, max: Int = 120): List<ParsedTxn> = withContext(Dispatchers.IO) {
        val q = "newer_than:${days}d -category:promotions " +
            "(debited OR credited OR spent OR \"transaction alert\" OR \"payment received\" OR \"txn\" OR \"upi\")"
        val list = get("$API/messages?maxResults=$max&q=" + URLEncoder.encode(q, "UTF-8"), token)
        val msgs = list.optJSONArray("messages") ?: return@withContext emptyList()
        val out = ArrayList<ParsedTxn>()
        for (i in 0 until msgs.length()) {
            val id = msgs.getJSONObject(i).optString("id")
            if (id.isBlank()) continue
            val m = try {
                get("$API/messages/$id?format=metadata&metadataHeaders=From&metadataHeaders=Subject", token)
            } catch (e: GmailAuthException) {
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
        out
    }
}
