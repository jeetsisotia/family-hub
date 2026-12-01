package com.familyhub.app.ui.browser

import android.content.Context
import com.familyhub.app.core.security.AccountScope
import com.familyhub.app.core.security.WebUrlPolicy
import org.json.JSONArray
import org.json.JSONObject

/**
 * Bookmarks, history, downloads and per-site permissions for the built-in browser. Kept on this phone only
 * (app-private storage), never synced to the family and never sent to the AI.
 */
class BrowserStore(ctx: Context, uid: String) {
    private val prefs = ctx.applicationContext.getSharedPreferences("fh_browser_" + requireNotNull(AccountScope.key(uid)), Context.MODE_PRIVATE)
    data class Entry(val url: String, val title: String, val at: Long)
    data class Download(val id: Long, val name: String, val url: String, val at: Long)

    private fun readList(key: String): List<Entry> = runCatching {
        val a = JSONArray(prefs.getString(key, "[]"))
        (0 until a.length()).map { a.getJSONObject(it) }.map { Entry(it.optString("u"), it.optString("t"), it.optLong("a")) }
    }.getOrDefault(emptyList())

    private fun writeList(key: String, l: List<Entry>) {
        val a = JSONArray(); l.forEach { a.put(JSONObject().put("u", it.url).put("t", it.title).put("a", it.at)) }
        prefs.edit().putString(key, a.toString()).apply()
    }

    fun bookmarks() = readList("bookmarks")
    fun isBookmarked(url: String) = bookmarks().any { it.url == url }
    fun toggleBookmark(url: String, title: String): Boolean {
        val l = bookmarks()
        return if (l.any { it.url == url }) { writeList("bookmarks", l.filterNot { it.url == url }); false }
        else { writeList("bookmarks", listOf(Entry(url, title, System.currentTimeMillis())) + l); true }
    }
    fun removeBookmark(url: String) = writeList("bookmarks", bookmarks().filterNot { it.url == url })

    fun history() = readList("history")
    fun addHistory(url: String, title: String) {
        if (url.isBlank() || url == "about:blank") return
        val l = history().filterNot { it.url == url }
        writeList("history", (listOf(Entry(url, title, System.currentTimeMillis())) + l).take(300))
    }
    fun clearHistory() = writeList("history", emptyList())

    fun downloads(): List<Download> = runCatching {
        val a = JSONArray(prefs.getString("downloads", "[]"))
        (0 until a.length()).map { a.getJSONObject(it) }.map { Download(it.optLong("i"), it.optString("n"), it.optString("u"), it.optLong("a")) }
    }.getOrDefault(emptyList())
    fun addDownload(d: Download) {
        val a = JSONArray(); (listOf(d) + downloads()).take(100).forEach { a.put(JSONObject().put("i", it.id).put("n", it.name).put("u", it.url).put("a", it.at)) }
        prefs.edit().putString("downloads", a.toString()).apply()
    }
    fun clearDownloads() = prefs.edit().putString("downloads", "[]").apply()

    /** "allow" or "block" per site and kind (camera, mic, location), or null to ask each time. */
    fun sitePermission(origin: String, kind: String): String? = prefs.getString("perm|$origin|$kind", null)
    fun setSitePermission(origin: String, kind: String, v: String?) {
        prefs.edit().apply { if (v == null) remove("perm|$origin|$kind") else putString("perm|$origin|$kind", v) }.apply()
    }
    fun sitePermissions(): List<Triple<String, String, String>> =
        prefs.all.keys.filter { it.startsWith("perm|") }.mapNotNull { k ->
            val parts = k.split("|"); if (parts.size != 3) null else Triple(parts[1], parts[2], prefs.getString(k, "") ?: "")
        }.sortedBy { it.first }
    fun clearSitePermissions() = prefs.edit().apply { prefs.all.keys.filter { it.startsWith("perm|") }.forEach { remove(it) } }.apply()

    var searchEngine: String
        get() = prefs.getString("engine", "Google") ?: "Google"
        set(v) { prefs.edit().putString("engine", v).apply() }

    companion object {
        val ENGINES = linkedMapOf(
            "Google" to "https://www.google.com/search?q=",
            "DuckDuckGo" to "https://duckduckgo.com/?q=",
            "Bing" to "https://www.bing.com/search?q="
        )

        /** Turns what was typed into a web address: a URL as is, a bare domain with https, anything else as a search. */
        fun toUrl(typed: String, engine: String = "Google"): String {
            val t = typed.trim()
            if (t.isEmpty()) return "about:blank"
            if (WebUrlPolicy.isBrowserUrl(t)) return t
            if (WebUrlPolicy.isRejectedAddress(t)) return "about:blank"
            if (!t.contains(' ') && Regex("^[\\w-]+(\\.[\\w-]+)+(:\\d+)?(/.*)?$").matches(t) && WebUrlPolicy.isHttpsUrl("https://$t")) return "https://$t"
            return (ENGINES[engine] ?: ENGINES.getValue("Google")) + java.net.URLEncoder.encode(t, "UTF-8")
        }

        fun origin(url: String): String = WebUrlPolicy.origin(url).ifBlank { "Unknown site" }
    }
}
