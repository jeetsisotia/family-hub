import com.familyhub.app.core.emoji.EmojiCatalog
import com.familyhub.app.core.emoji.EmojiCatalog.Group
import java.io.File

fun main(args: Array<String>) {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val lines = File(args[0]).readLines()
    val c = EmojiCatalog.read(lines.asSequence())
    check("every line is read", c.all.size == lines.count { !it.startsWith("#") && it.isNotEmpty() } && c.all.size > 1900)
    check("no emoji twice", c.all.map { it.text }.distinct().size == c.all.size); check("every group has some", Group.entries.all { c.group(it).size > 50 })
    check("the licence stays with the names", lines.first().contains("MIT License"))
    check("five tones or none", c.all.all { it.tones.size == 0 || it.tones.size == 5 })
    fun first(q: String) = c.search(q).firstOrNull()?.text
    check("by name", first("pizza") == "🍕" && first("fire") == "🔥"); check("by other words", c.search("lol").any { it.text == "😂" })
    check("in Hindi", c.search("खुश").any { it.text == "😀" } && c.search("हाथ").isNotEmpty())
    check("two words", c.search("red heart").first().text.startsWith("❤")); check("capitals", c.search("PIZZA").first().text == "🍕")
    check("only the beginning of a word", c.search("izza").isEmpty()); check("nothing", c.search("  ").isEmpty() && c.search("qqqq").isEmpty())
    check("an emoji finds itself", c.search("👍🏽").single().text == "👍"); check("limit", c.search("a", 5).size == 5)
    for ((what, e) in listOf("simple" to "😀", "heart" to "❤️", "tone" to "👍🏽", "family" to "👨‍👩‍👧‍👦", "flag" to "🇮🇳", "keycap" to "1️⃣", "England" to "🏴󠁧󠁢󠁥󠁮󠁧󠁿"))
        check("one tap deletes: $what", c.deleteLast("ab$e") == "ab" && c.deleteLast(e) == "")
    check("only the last of two", c.deleteLast("🇮🇳🇮🇳") == "🇮🇳" && c.deleteLast("😀😀") == "😀")
    check("letters", c.deleteLast("abc") == "ab" && c.deleteLast("") == "" && c.deleteLast("नमस्ते").length < "नमस्ते".length)
    val few = c.only { it == "👍" || it == "😀" }
    check("what the phone cannot draw is left out", few.all.map { it.text } == listOf("😀", "👍") && few.find("👍")!!.tones.isEmpty())
    println("EmojiCatalog: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
