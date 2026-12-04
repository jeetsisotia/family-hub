package com.familyhub.app.core.chat

/**
 * GIFs shared from Tenor or GIPHY as a link, or pasted as Tenor's "Embed" HTML snippet.
 * Chat text is never rendered as HTML: an embed snippet is recognised here, shown as a clean GIF card and
 * listed as "GIF" in the chat list and notifications, and saved as the plain page link when sent.
 * Nothing is downloaded from Tenor or GIPHY unless the person opens the link.
 */
object SharedGifs {
    data class Gif(val title: String, val pageUrl: String)

    private val EMBED = Regex("""class\s*=\s*["']tenor-gif-embed["']""", RegexOption.IGNORE_CASE)
    private val POST_ID = Regex("""data-postid\s*=\s*["'](\d{1,25})["']""", RegexOption.IGNORE_CASE)
    private val TENOR_VIEW = Regex("""https://(?:www\.)?tenor\.com/view/[A-Za-z0-9_-]{1,200}""")
    private val FIRST_LINK_TEXT = Regex("""<a\b[^>]*>([^<]{1,200})</a>""", RegexOption.IGNORE_CASE)
    private val SINGLE_URL = Regex("""^https://\S{1,1500}$""")
    private val GIF_PAGE = Regex("""^https://(?:www\.)?(?:tenor\.com/view/[A-Za-z0-9_-]+|giphy\.com/gifs/[A-Za-z0-9_-]+)/?$""")
    private val GIF_FILE = Regex("""^https://(?:media\d*\.giphy\.com|i\.giphy\.com|c\.tenor\.com|media\.tenor\.com)/[A-Za-z0-9_./-]+\.(?:gif|webp)$""", RegexOption.IGNORE_CASE)

    /** The GIF a message carries, or null for an ordinary message. */
    fun parse(text: String): Gif? {
        val t = text.trim()
        if (EMBED.containsMatchIn(t)) {
            val page = TENOR_VIEW.find(t)?.value
                ?: POST_ID.find(t)?.groupValues?.get(1)?.let { "https://tenor.com/view/gif-$it" }
                ?: return null
            val title = FIRST_LINK_TEXT.find(t)?.groupValues?.get(1)?.let(::plain).orEmpty()
                .removeSuffix(" GIF").removeSuffix(" Gif").trim().take(80)
            return Gif(title, page)
        }
        if (SINGLE_URL.matches(t) && (GIF_PAGE.matches(t) || GIF_FILE.matches(t))) return Gif("", t)
        return null
    }

    /** What the chat list, replies and notifications show for a GIF message, or null for other messages. */
    fun preview(text: String): String? = parse(text)?.let { if (it.title.isBlank()) "🎞️ GIF" else "🎞️ GIF: ${it.title}" }

    /** Message text to save: a pasted embed snippet becomes its plain page link; everything else is unchanged. */
    fun normalize(text: String): String = if (EMBED.containsMatchIn(text)) parse(text)?.pageUrl ?: text else text

    private val ENTITY = Regex("""&(?:amp|quot|#39|lt|gt);""")
    private val ENTITIES = mapOf("&amp;" to "&", "&quot;" to "\"", "&#39;" to "'", "&lt;" to "<", "&gt;" to ">")

    /** One pass, so "&amp;lt;" becomes "&lt;" and is never decoded twice. */
    private fun plain(s: String): String = ENTITY.replace(s) { ENTITIES.getValue(it.value) }
        .replace(Regex("""\s+"""), " ").trim()
}
