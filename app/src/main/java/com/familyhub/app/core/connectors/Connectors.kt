package com.familyhub.app.core.connectors

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Base64
import com.familyhub.app.core.ai.GoogleLinks
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.Scope
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** One connected app as the App Hub shows it: what it can do, which permission it asks for, and what it still needs. */
data class Connector(val id: String, val name: String, val can: String, val scope: String, val status: String)

private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

private fun call(url: String, method: String, token: String?, body: ByteArray?, contentType: String?): Pair<Int, String> {
    val c = (URL(url).openConnection() as HttpURLConnection).apply {
        requestMethod = method; connectTimeout = 15_000; readTimeout = 60_000
        token?.let { setRequestProperty("Authorization", "Bearer $it") }
        contentType?.let { setRequestProperty("Content-Type", it) }
    }
    try {
        if (body != null) { c.doOutput = true; c.outputStream.use { it.write(body) } }
        val code = c.responseCode
        val text = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
        return code to text
    } finally { c.disconnect() }
}

/**
 * Google write access, asked for separately from the read-only access (GoogleLinks) and only when used:
 * "calendar.events" to add an event you chose, "drive.file" to save a file you chose (Drive then shows only files
 * this app made). Tokens stay in memory. Each write is confirmed by you first.
 */
object GoogleWrite {
    enum class Kind(val label: String, val scope: String) {
        CALENDAR_EVENTS("Google Calendar: add events", "https://www.googleapis.com/auth/calendar.events"),
        DRIVE_FILE("Google Drive: save files", "https://www.googleapis.com/auth/drive.file")
    }
    private val tokens = HashMap<Kind, String>()

    suspend fun authorize(activity: Activity, k: Kind): GoogleLinks.Auth {
        tokens[k]?.let { return GoogleLinks.Auth.Token(it) }
        val r = Identity.getAuthorizationClient(activity).authorize(AuthorizationRequest.builder().setRequestedScopes(listOf(Scope(k.scope))).build()).await()
        val t = r.accessToken
        return if (r.hasResolution() || t.isNullOrBlank()) GoogleLinks.Auth.NeedsConsent(r) else GoogleLinks.Auth.Token(t).also { tokens[k] = t }
    }

    fun tokenFromConsent(ctx: Context, k: Kind, data: Intent?): String? = try {
        Identity.getAuthorizationClient(ctx).getAuthorizationResultFromIntent(data).accessToken?.also { tokens[k] = it }
    } catch (e: Exception) { null }

    fun forget() = tokens.clear()

    private fun check(k: Kind, code: Int, text: String) {
        if (code in 200..299) return
        if (code == 401) { tokens.remove(k); throw GoogleLinks.LinkException("Google access expired. Try again.") }
        if ("SERVICE_DISABLED" in text || "accessNotConfigured" in text) throw GoogleLinks.LinkException("This Google API is not switched on for the app in Google Cloud yet.")
        throw GoogleLinks.LinkException("Google error $code.")
    }

    /** Adds one event to your primary Google Calendar. Returns its link. */
    suspend fun addEvent(token: String, title: String, startMillis: Long, endMillis: Long, details: String): String = withContext(Dispatchers.IO) {
        val f = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US).apply { timeZone = TimeZone.getDefault() }
        val body = JSONObject().put("summary", title).put("description", details)
            .put("start", JSONObject().put("dateTime", f.format(Date(startMillis))))
            .put("end", JSONObject().put("dateTime", f.format(Date(endMillis)))).toString()
        val (code, text) = call("https://www.googleapis.com/calendar/v3/calendars/primary/events", "POST", token, body.toByteArray(), "application/json; charset=utf-8")
        check(Kind.CALENDAR_EVENTS, code, text)
        JSONObject(text).optString("htmlLink")
    }

    /** Saves one file to your Google Drive (multipart upload). Returns its name. */
    suspend fun saveFile(token: String, file: File, mime: String): String = withContext(Dispatchers.IO) {
        val boundary = "fh" + System.currentTimeMillis()
        val meta = JSONObject().put("name", file.name).toString()
        val out = java.io.ByteArrayOutputStream()
        out.write("--$boundary\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n$meta\r\n--$boundary\r\nContent-Type: $mime\r\n\r\n".toByteArray())
        out.write(file.readBytes())
        out.write("\r\n--$boundary--\r\n".toByteArray())
        val (code, text) = call("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", "POST", token, out.toByteArray(), "multipart/related; boundary=$boundary")
        check(Kind.DRIVE_FILE, code, text)
        JSONObject(text).optString("name", file.name)
    }
}

/**
 * Microsoft 365 (Outlook mail, calendar, OneDrive), read-only, through Microsoft Graph. Uses the standard sign-in
 * for phone apps (OAuth 2 with PKCE, no secret): you register a free app in Microsoft Entra (Azure) with the
 * redirect URI [REDIRECT] under "Mobile and desktop applications" and paste its Application (client) ID here.
 * Tokens stay in memory only; nothing is sent, changed or deleted.
 */
object MicrosoftLink {
    const val REDIRECT = "com.familyhub.app://oauth/microsoft"
    const val SCOPES = "openid offline_access User.Read Mail.Read Calendars.Read Files.Read"
    private const val AUTH = "https://login.microsoftonline.com/common/oauth2/v2.0"

    sealed class State { object Off : State(); object Waiting : State(); data class On(val who: String) : State(); data class Failed(val why: String) : State() }
    private val _state = MutableStateFlow<State>(State.Off)
    val state: StateFlow<State> = _state
    @Volatile private var token: String? = null
    @Volatile private var verifier: String = ""
    @Volatile private var expectState: String = ""
    @Volatile private var clientIdInUse: String = ""
    private val io = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun clientId(ctx: Context) = ctx.getSharedPreferences("fh_connectors", Context.MODE_PRIVATE).getString("ms_client", "").orEmpty()
    fun setClientId(ctx: Context, v: String) = ctx.getSharedPreferences("fh_connectors", Context.MODE_PRIVATE).edit().putString("ms_client", v.trim()).apply()

    private fun b64(b: ByteArray) = Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

    /** The Microsoft sign-in page to open in the phone's browser. */
    fun signInUrl(ctx: Context): String? {
        val id = clientId(ctx).ifBlank { return null }
        val r = ByteArray(32).also { SecureRandom().nextBytes(it) }
        verifier = b64(r)
        expectState = b64(ByteArray(16).also { SecureRandom().nextBytes(it) })
        clientIdInUse = id
        val challenge = b64(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        _state.value = State.Waiting
        return "$AUTH/authorize?client_id=${enc(id)}&response_type=code&redirect_uri=${enc(REDIRECT)}&response_mode=query" +
            "&scope=${enc(SCOPES)}&state=${enc(expectState)}&code_challenge=$challenge&code_challenge_method=S256&prompt=select_account"
    }

    /** Called by the redirect screen with Microsoft's answer. */
    fun complete(uri: Uri) {
        val err = uri.getQueryParameter("error_description") ?: uri.getQueryParameter("error")
        if (err != null) { _state.value = State.Failed(err.take(160)); return }
        if (uri.getQueryParameter("state") != expectState || expectState.isBlank()) { _state.value = State.Failed("The sign-in answer didn't match. Try again."); return }
        val code = uri.getQueryParameter("code") ?: run { _state.value = State.Failed("No sign-in code came back."); return }
        io.launch {
            try {
                val form = "client_id=${enc(clientIdInUse)}&grant_type=authorization_code&code=${enc(code)}&redirect_uri=${enc(REDIRECT)}&code_verifier=${enc(verifier)}&scope=${enc(SCOPES)}"
                val (c, text) = call("$AUTH/token", "POST", null, form.toByteArray(), "application/x-www-form-urlencoded")
                if (c !in 200..299) { _state.value = State.Failed(JSONObject(text).optString("error_description", "Sign-in failed ($c)").take(200)); return@launch }
                token = JSONObject(text).optString("access_token")
                val me = JSONObject(graph("/me"))
                _state.value = State.On(me.optString("mail").ifBlank { me.optString("userPrincipalName") })
            } catch (e: Exception) { _state.value = State.Failed(e.message ?: "Sign-in failed") }
            finally { verifier = ""; expectState = "" }
        }
    }

    fun signOut() { token = null; _state.value = State.Off }

    private fun graph(path: String): String {
        val t = token ?: throw GoogleLinks.LinkException("Connect Microsoft 365 first.")
        val (code, text) = call("https://graph.microsoft.com/v1.0$path", "GET", t, null, null)
        if (code == 401) { signOut(); throw GoogleLinks.LinkException("Microsoft access expired. Connect again.") }
        if (code !in 200..299) throw GoogleLinks.LinkException("Microsoft Graph error $code.")
        return text
    }

    suspend fun recentMail(): List<String> = withContext(Dispatchers.IO) {
        val a = JSONObject(graph("/me/messages?\$top=10&\$select=subject,from,receivedDateTime")).optJSONArray("value")
        (0 until (a?.length() ?: 0)).map { a!!.getJSONObject(it) }.map {
            it.optString("subject").ifBlank { "(no subject)" } + " · " + it.optJSONObject("from")?.optJSONObject("emailAddress")?.optString("name").orEmpty()
        }
    }

    suspend fun nextEvents(): List<String> = withContext(Dispatchers.IO) {
        val f = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
        val now = System.currentTimeMillis()
        val a = JSONObject(graph("/me/calendarView?startDateTime=${f.format(Date(now))}&endDateTime=${f.format(Date(now + 7 * 86_400_000L))}&\$top=20&\$select=subject,start")).optJSONArray("value")
        (0 until (a?.length() ?: 0)).map { a!!.getJSONObject(it) }.map { it.optString("subject") + " · " + it.optJSONObject("start")?.optString("dateTime").orEmpty().take(16).replace('T', ' ') }
    }

    suspend fun recentFiles(): List<String> = withContext(Dispatchers.IO) {
        val a = JSONObject(graph("/me/drive/recent?\$top=15")).optJSONArray("value")
        (0 until (a?.length() ?: 0)).map { a!!.getJSONObject(it).optString("name") }
    }
}

object ConnectorRegistry {
    fun all(ctx: Context): List<Connector> = listOf(
        Connector("gmail", "Gmail", "Search your mail for the assistant (read-only)", "gmail.readonly", "Ready (needs the Google Cloud consent screen)"),
        Connector("gdrive", "Google Drive", "Search your files (read-only); save files you choose", "drive.readonly · drive.file", "Ready (needs the Google Cloud consent screen)"),
        Connector("gcal", "Google Calendar", "Read your calendar; add events you choose", "calendar.readonly · calendar.events", "Ready (needs the Google Cloud consent screen)"),
        Connector("ms365", "Microsoft 365", "Outlook mail, calendar and OneDrive (read-only)", "Mail.Read Calendars.Read Files.Read",
            if (MicrosoftLink.clientId(ctx).isBlank()) "Needs your Azure app's client ID" else "Ready to connect"),
        Connector("weather", "Weather", "Today's forecast for your city (Open-Meteo)", "your city name only", "Built in · free, no key"),
        Connector("news", "News", "Top headlines and topics (Google News)", "none", "Built in · free, no key"),
        Connector("fx", "Currency", "Live exchange rates (ECB via Frankfurter)", "none", "Built in · free, no key"),
        Connector("wiki", "Wikipedia", "Quick summaries in search and the AI", "your search words", "Built in · free, no key"),
        Connector("slack", "Slack", "—", "—", "Not possible yet: Slack's sign-in needs a secret server (paid backend)"),
        Connector("github", "GitHub", "Issues and pull requests", "your personal token", if (TokenConnectors.connected(ctx, "github")) "Connected" else "Free · paste a token below"),
        Connector("todoist", "Todoist", "Tasks; add tasks you confirm", "your API token", if (TokenConnectors.connected(ctx, "todoist")) "Connected" else "Free · paste a token below"),
        Connector("notion", "Notion", "Pages and databases you share", "your integration secret", if (TokenConnectors.connected(ctx, "notion")) "Connected" else "Free · paste a token below"),
        Connector("trello", "Trello", "Cards across your boards", "your key and token", if (TokenConnectors.connected(ctx, "trello")) "Connected" else "Free · paste a token below")
    )
}
