package com.familyhub.app.ui.browser

import android.content.Context
import com.familyhub.app.core.security.WebUrlPolicy
import org.json.JSONArray
import org.json.JSONObject

/**
 * Bookmarks, history, downloads and per-site permissions for the built-in browser. Kept on this phone only
 * (app-private storage), never synced to the family and never sent to the AI.
 */
object BrowserStore {
    private const val PREFS = "fh_browser"
    data class Entry(val url: String, val title: String, val at: Long)
    data class Download(val id: Long, val name: String, val url: String, val at: Long)

    private fun p(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun readList(ctx: Context, key: String): List<Entry> = runCatching {
        val a = JSONArray(p(ctx).getString(key, "[]"))
        (0 until a.length()).map { a.getJSONObject(it) }.map { Entry(it.optString("u"), it.optString("t"), it.optLong("a")) }
    }.getOrDefault(emptyList())

    private fun writeList(ctx: Context, key: String, l: List<Entry>) {
        val a = JSONArray(); l.forEach { a.put(JSONObject().put("u", it.url).put("t", it.title).put("a", it.at)) }
        p(ctx).edit().putString(key, a.toString()).apply()
    }

    fun bookmarks(ctx: Context) = readList(ctx, "bookmarks")
    fun isBookmarked(ctx: Context, url: String) = bookmarks(ctx).any { it.url == url }
    fun toggleBookmark(ctx: Context, url: String, title: String): Boolean {
        val l = bookmarks(ctx)
        return if (l.any { it.url == url }) { writeList(ctx, "bookmarks", l.filterNot { it.url == url }); false }
        else { writeList(ctx, "bookmarks", listOf(Entry(url, title, System.currentTimeMillis())) + l); true }
    }
    fun removeBookmark(ctx: Context, url: String) = writeList(ctx, "bookmarks", bookmarks(ctx).filterNot { it.url == url })

    fun history(ctx: Context) = readList(ctx, "history")
    fun addHistory(ctx: Context, url: String, title: String) {
        if (url.isBlank() || url == "about:blank") return
        val l = history(ctx).filterNot { it.url == url }
        writeList(ctx, "history", (listOf(Entry(url, title, System.currentTimeMillis())) + l).take(300))
    }
    fun clearHistory(ctx: Context) = writeList(ctx, "history", emptyList())

    fun downloads(ctx: Context): List<Download> = runCatching {
        val a = JSONArray(p(ctx).getString("downloads", "[]"))
        (0 until a.length()).map { a.getJSONObject(it) }.map { Download(it.optLong("i"), it.optString("n"), it.optString("u"), it.optLong("a")) }
    }.getOrDefault(emptyList())
    fun addDownload(ctx: Context, d: Download) {
        val a = JSONArray(); (listOf(d) + downloads(ctx)).take(100).forEach { a.put(JSONObject().put("i", it.id).put("n", it.name).put("u", it.url).put("a", it.at)) }
        p(ctx).edit().putString("downloads", a.toString()).apply()
    }
    fun clearDownloads(ctx: Context) = p(ctx).edit().putString("downloads", "[]").apply()

    /** "allow" or "block" per site and kind (camera, mic, location), or null to ask each time. */
    fun sitePermission(ctx: Context, origin: String, kind: String): String? = p(ctx).getString("perm|$origin|$kind", null)
    fun setSitePermission(ctx: Context, origin: String, kind: String, v: String?) {
        p(ctx).edit().apply { if (v == null) remove("perm|$origin|$kind") else putString("perm|$origin|$kind", v) }.apply()
    }
    fun sitePermissions(ctx: Context): List<Triple<String, String, String>> =
        p(ctx).all.keys.filter { it.startsWith("perm|") }.mapNotNull { k ->
            val parts = k.split("|"); if (parts.size != 3) null else Triple(parts[1], parts[2], p(ctx).getString(k, "") ?: "")
        }.sortedBy { it.first }
    fun clearSitePermissions(ctx: Context) = p(ctx).edit().apply { p(ctx).all.keys.filter { it.startsWith("perm|") }.forEach { remove(it) } }.apply()

    var Context.searchEngine: String
        get() = p(this).getString("engine", "Google") ?: "Google"
        set(v) { p(this).edit().putString("engine", v).apply() }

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
