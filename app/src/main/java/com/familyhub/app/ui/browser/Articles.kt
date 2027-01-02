package com.familyhub.app.ui.browser

/**
 * The text of a web page, for reading without its menus and without a connection (pure Kotlin, tested by ArticlesTest).
 * A kept article is one file: the first line says what it is, every further line is one paragraph.
 */
object Articles {
    data class Part(val heading: Boolean, val text: String)
    data class Head(val url: String, val title: String, val at: Long, val read: Boolean)
    data class Article(val head: Head, val parts: List<Part>)

    const val MAX_KEPT = 200
    const val MAX_CHARS = 300_000
    private const val MIN_CHARS = 200
    private const val MARK = "article1"

    private fun line(s: String) = s.replace(Regex("[\\s\\p{Cntrl}]+"), " ").trim()

    /** What is worth reading of the pieces found on a page, or null when there is hardly any text (a list of links, a video, a sign-in page). */
    fun make(url: String, title: String, found: List<Pair<String, String>>, now: Long): Article? {
        val parts = ArrayList<Part>()
        for ((tag, raw) in found) {
            val t = line(raw)
            if (t.isEmpty() || parts.lastOrNull()?.text == t) continue
            parts.add(Part(tag.startsWith("h", ignoreCase = true), t))
        }
        val name = line(title).ifEmpty { url }.take(300)
        // The page's own title usually stands at its top too; once is enough.
        if (parts.firstOrNull()?.let { it.heading && it.text == name } == true) parts.removeAt(0)
        // A heading without anything below it is left from something that was taken out.
        val clean = parts.filterIndexed { i, p -> !p.heading || parts.getOrNull(i + 1)?.heading == false }
        if (clean.sumOf { if (it.heading) 0 else it.text.length } < MIN_CHARS) return null
        return Article(Head(url, name, now, false), clean)
    }

    /** Why it cannot be kept, or null. Nothing is ever cut or thrown out silently. */
    fun refusal(a: Article, kept: List<Head>): String? = when {
        a.parts.sumOf { it.text.length } > MAX_CHARS -> "This page is too long to keep."
        kept.none { it.url == a.head.url } && kept.size >= MAX_KEPT -> "You have $MAX_KEPT saved articles. Remove some first."
        else -> null
    }

    fun minutes(a: Article): Int = (a.parts.sumOf { p -> p.text.split(' ').size } / 200).coerceAtLeast(1)

    /** Unread ones first, then the newest. */
    fun order(all: List<Head>) = all.sortedWith(compareBy<Head> { it.read }.thenByDescending { it.at })
    fun search(all: List<Head>, typed: String): List<Head> {
        val words = typed.trim().lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
        return all.filter { h -> val t = (h.title + " " + h.url).lowercase(); words.all { it in t } }
    }

    fun headLine(h: Head) = listOf(MARK, h.at.toString(), if (h.read) "1" else "0", line(h.url), line(h.title)).joinToString("\t")
    fun readHead(first: String?): Head? {
        val p = first?.split("\t") ?: return null
        if (p.size != 5 || p[0] != MARK || p[3].isEmpty()) return null
        return Head(p[3], p[4].ifEmpty { p[3] }, p[1].toLongOrNull() ?: return null, p[2] == "1")
    }

    fun write(a: Article): String = (listOf(headLine(a.head)) + a.parts.map { (if (it.heading) "h " else "p ") + it.text }).joinToString("\n")
    fun read(text: String): Article? {
        val lines = text.split("\n")
        val head = readHead(lines.first()) ?: return null
        val parts = lines.drop(1).mapNotNull { l -> if (l.length < 3) null else Part(l.startsWith("h "), l.substring(2)) }
        return if (parts.isEmpty()) null else Article(head, parts)
    }
}
