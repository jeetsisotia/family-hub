import com.familyhub.app.core.chat.SharedGifs
import com.familyhub.app.core.chat.Stickers

fun sharedGifsMain() {
    var fails = 0
    var count = 0
    fun check(name: String, ok: Boolean) { count++; if (!ok) { fails++; println("FAIL $name") } }
    // Tenor's "Embed" share code, as pasted into the chat in the owner's recording (4 Dec 2026).
    val embed = """<div class="tenor-gif-embed" data-postid="25467289" data-share-method="host" data-aspect-ratio="1" data-width="100%"><a href="https://tenor.com/view/happy-dance-gif-25467289">Happy Dance GIF</a>from <a href="https://tenor.com/search/happy-gifs">Happy GIFs</a></div> <script type="text/javascript" async src="https://tenor.com/embed.js"></script>"""
    val gif = SharedGifs.parse(embed)
    check("embed recognised", gif != null)
    check("embed page link", gif?.pageUrl == "https://tenor.com/view/happy-dance-gif-25467289")
    check("embed title", gif?.title == "Happy Dance")
    check("preview has no HTML", SharedGifs.preview(embed) == "🎞️ GIF: Happy Dance")
    check("sticker preview falls through to GIF", Stickers.preview(embed) == "🎞️ GIF: Happy Dance")
    check("normalize to plain link", SharedGifs.normalize(embed) == "https://tenor.com/view/happy-dance-gif-25467289")
    val noLink = """<div class='tenor-gif-embed' data-postid='123'></div>"""
    check("embed without link uses post id", SharedGifs.parse(noLink)?.pageUrl == "https://tenor.com/view/gif-123")
    check("embed without id or link", SharedGifs.parse("""<div class="tenor-gif-embed"></div>""") == null)
    check("tenor page link", SharedGifs.preview("https://tenor.com/view/cat-gif-1") == "🎞️ GIF")
    check("giphy page link", SharedGifs.parse("https://giphy.com/gifs/cat-abc123") != null)
    check("direct gif file", SharedGifs.parse("https://media.tenor.com/abc/cat.gif") != null)
    check("plain http refused", SharedGifs.parse("http://tenor.com/view/cat-gif-1") == null)
    check("other site refused", SharedGifs.parse("https://example.com/cat.gif") == null)
    check("link inside a sentence is ordinary text", SharedGifs.parse("look https://tenor.com/view/cat-gif-1") == null)
    check("lookalike host refused", SharedGifs.parse("https://tenor.com.evil.example/view/x") == null)
    check("ordinary text", SharedGifs.preview("hello") == null && Stickers.preview("hello") == "hello")
    check("ordinary text unchanged", SharedGifs.normalize("hello <b>") == "hello <b>")
    check("decoded once", SharedGifs.parse("""<div class="tenor-gif-embed" data-postid="9"><a href="https://tenor.com/view/x-gif-9">Tom &amp;amp; Jerry &amp;lt;3</a></div>""")?.title == "Tom &amp; Jerry &lt;3")
    check("javascript link ignored", SharedGifs.parse("""<div class="tenor-gif-embed"><a href="javascript:alert(1)">x</a></div>""") == null)
    println(if (fails == 0) "Shared GIFs: all $count checks passed" else "$fails failed")
    if (fails > 0) kotlin.system.exitProcess(1)
}
