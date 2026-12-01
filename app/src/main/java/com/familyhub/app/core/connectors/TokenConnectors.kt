package com.familyhub.app.core.connectors

import android.content.Context
import com.familyhub.app.core.ai.KeyVault
import com.familyhub.app.core.security.AccountScope
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Free connectors that work with a personal token you create in the app itself (no server, no paid plan):
 * GitHub, Todoist and Trello. Tokens are kept encrypted on this phone (Android Keystore) and are never sent to the AI.
 * Reading is free to use; anything that writes (a new Todoist task, a Trello card) waits for your confirmation.
 */
object TokenConnectors {
    data class Def(val id: String, val name: String, val can: String, val howTo: String, val tokenUrl: String, val twoPart: Boolean = false)
    data class Item(val title: String, val detail: String, val url: String)

    val ALL = listOf(
        Def("github", "GitHub", "Your assigned issues and pull requests; search them",
            "github.com → Settings → Developer settings → Fine-grained tokens → Generate (read-only access is enough).", "https://github.com/settings/personal-access-tokens/new"),
        Def("todoist", "Todoist", "Your tasks; add tasks you confirm",
            "todoist.com → Settings → Integrations → Developer → copy the API token.", "https://app.todoist.com/app/settings/integrations/developer"),
        Def("notion", "Notion", "Your pages and databases; search them",
            "notion.so/my-integrations → New integration → copy the secret, then in Notion share the pages you want with it (⋯ → Connections).", "https://www.notion.so/my-integrations"),
        Def("trello", "Trello", "Your cards across boards; search them",
            "trello.com/power-ups/admin → create a Power-Up to get an API key, then press Token. Paste as key:token.", "https://trello.com/power-ups/admin", twoPart = true)
    )

    private fun owner() = FirebaseAuth.getInstance().currentUser?.uid?.takeIf { it.isNotBlank() }
    private fun slot(id: String, uid: String) = "connector:${AccountScope.key(uid)}:$id"
    fun token(ctx: Context, id: String): String? = owner()?.let { KeyVault.load(ctx, slot(id, it))?.takeIf(String::isNotBlank) }
    fun connected(ctx: Context, id: String) = token(ctx, id) != null
    fun disconnect(ctx: Context, id: String) { owner()?.let { KeyVault.clear(ctx, slot(id, it)) } }

    private fun call(url: String, headers: Map<String, String>, body: String? = null): String {
        val c = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000; readTimeout = 20_000
            headers.forEach { (k, v) -> setRequestProperty(k, v) }
            if (body != null) { requestMethod = "POST"; doOutput = true; setRequestProperty("Content-Type", "application/json"); outputStream.use { it.write(body.toByteArray()) } }
        }
        val code = c.responseCode
        val text = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
        if (code !in 200..299) throw IllegalStateException(when (code) { 401, 403 -> "The token was refused. Check it and its permissions."; 429 -> "Too many requests. Try again in a minute."; else -> "Error $code" })
        return text
    }

    private fun gh(t: String) = mapOf("Authorization" to "Bearer $t", "Accept" to "application/vnd.github+json")
    private fun td(t: String) = mapOf("Authorization" to "Bearer $t")
    private fun nt(t: String) = mapOf("Authorization" to "Bearer $t", "Notion-Version" to "2022-06-28")
    private fun notionTitle(o: JSONObject): String {
        val props = o.optJSONObject("properties") ?: return o.optString("object")
        for (k in props.keys()) { val p = props.getJSONObject(k)
            if (p.optString("type") == "title") { val a = p.optJSONArray("title"); if (a != null && a.length() > 0) return (0 until a.length()).joinToString("") { a.getJSONObject(it).optString("plain_text") } } }
        o.optJSONArray("title")?.let { a -> if (a.length() > 0) return a.getJSONObject(0).optString("plain_text") }
        return "Untitled"
    }
    private fun tr(t: String): Map<String, String> { val (k, tok) = t.split(':', limit = 2).let { it[0] to it.getOrElse(1) { "" } }
        return mapOf("Authorization" to "OAuth oauth_consumer_key=\"$k\", oauth_token=\"$tok\"") }

    /** Checks the token with a harmless read and saves it only if it works. Returns who it belongs to. */
    suspend fun connect(ctx: Context, id: String, token: String): String = withContext(Dispatchers.IO) {
        val uid = owner() ?: throw IllegalStateException("Sign in before connecting an account.")
        val t = token.trim()
        val who = when (id) {
            "github" -> JSONObject(call("https://api.github.com/user", gh(t))).optString("login")
            "todoist" -> { call("https://api.todoist.com/api/v1/projects?limit=1", td(t)); "your Todoist" }
            "notion" -> JSONObject(call("https://api.notion.com/v1/users/me", nt(t))).optString("name").ifBlank { "your Notion" }
            "trello" -> { require(':' in t) { "Paste it as key:token" }; JSONObject(call("https://api.trello.com/1/members/me", tr(t))).optString("username") }
            else -> throw IllegalArgumentException("Unknown connector")
        }
        check(owner() == uid) { "The signed-in account changed. Connect again." }
        KeyVault.save(ctx, slot(id, uid), t); who
    }

    /** Recent or matching items (query blank = what needs you). */
    suspend fun items(ctx: Context, id: String, query: String = ""): List<Item> = withContext(Dispatchers.IO) {
        val t = token(ctx, id) ?: return@withContext emptyList()
        val q = query.trim()
        when (id) {
            "github" -> {
                val url = if (q.isBlank()) "https://api.github.com/issues?filter=assigned&state=open&per_page=15"
                    else "https://api.github.com/search/issues?per_page=10&q=" + URLEncoder.encode("$q involves:@me", "UTF-8")
                val raw = call(url, gh(t))
                val arr = if (q.isBlank()) JSONArray(raw) else JSONObject(raw).optJSONArray("items") ?: JSONArray()
                (0 until arr.length()).map { arr.getJSONObject(it) }.map { o ->
                    Item(o.optString("title"), (if (o.has("pull_request")) "Pull request · " else "Issue · ") + o.optString("repository_url").substringAfter("repos/"), o.optString("html_url"))
                }
            }
            "todoist" -> {
                val raw = call("https://api.todoist.com/api/v1/tasks?limit=50", td(t))
                val arr = JSONObject(raw).optJSONArray("results") ?: JSONArray()
                (0 until arr.length()).map { arr.getJSONObject(it) }
                    .filter { q.isBlank() || it.optString("content").contains(q, true) }
                    .map { o -> Item(o.optString("content"), o.optJSONObject("due")?.optString("string")?.let { "Due $it" } ?: "No date", "https://app.todoist.com/app/task/" + o.optString("id")) }
                    .take(20)
            }
            "notion" -> {
                val body = JSONObject().put("page_size", 15).apply { if (q.isNotBlank()) put("query", q) }
                    .put("sort", JSONObject().put("direction", "descending").put("timestamp", "last_edited_time"))
                val arr = JSONObject(call("https://api.notion.com/v1/search", nt(t), body.toString())).optJSONArray("results") ?: JSONArray()
                (0 until arr.length()).map { arr.getJSONObject(it) }.map { o ->
                    Item(notionTitle(o), (if (o.optString("object") == "database") "Database" else "Page") + " · edited " + o.optString("last_edited_time").take(10), o.optString("url"))
                }
            }
            "trello" -> {
                val raw = if (q.isBlank()) call("https://api.trello.com/1/members/me/cards?filter=open&fields=name,due,shortUrl", tr(t))
                    else JSONObject(call("https://api.trello.com/1/search?modelTypes=cards&cards_limit=10&query=" + URLEncoder.encode(q, "UTF-8"), tr(t))).optJSONArray("cards")?.toString() ?: "[]"
                val arr = JSONArray(raw)
                (0 until arr.length()).map { arr.getJSONObject(it) }.map { o -> Item(o.optString("name"), o.optString("due").takeIf { it.isNotBlank() && it != "null" }?.let { "Due " + it.take(10) } ?: "Card", o.optString("shortUrl")) }.take(20)
            }
            else -> emptyList()
        }
    }

    /** Adds a Todoist task (only after you confirm in the app). Todoist understands dates written in words. */
    suspend fun addTodoist(ctx: Context, content: String, due: String = ""): String = withContext(Dispatchers.IO) {
        val t = token(ctx, "todoist") ?: throw IllegalStateException("Connect Todoist first")
        val body = JSONObject().put("content", content.take(500)).apply { if (due.isNotBlank()) put("due_string", due) }
        JSONObject(call("https://api.todoist.com/api/v1/tasks", td(t), body.toString())).optString("id")
    }

    /** Search everything connected, for universal search and the AI. */
    suspend fun searchAll(ctx: Context, query: String): List<Pair<String, Item>> =
        ALL.filter { connected(ctx, it.id) }.flatMap { d -> runCatching { items(ctx, d.id, query) }.getOrDefault(emptyList()).take(5).map { d.name to it } }
}
