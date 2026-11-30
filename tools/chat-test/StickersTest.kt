import com.familyhub.app.core.chat.Stickers
fun stickersMain() {
    var fails = 0
    fun check(name: String, ok: Boolean) { if (!ok) { fails++; println("FAIL $name") } }
    check("count", Stickers.ALL.size == 16)
    check("ids unique", Stickers.ALL.map { it.id }.toSet().size == Stickers.ALL.size)
    for (s in Stickers.ALL) check("roundtrip ${s.id}", Stickers.parse(Stickers.code(s)) == s)
    check("plain text", Stickers.parse("hello") == null)
    check("unknown", Stickers.parse("[sticker:nope]") == null)
    check("inside text", Stickers.parse("see [sticker:love] here") == null)
    check("spaces", Stickers.parse("  [sticker:love] ")?.id == "love")
    check("preview", Stickers.preview("[sticker:ok]") == "👍 Sticker")
    check("preview text", Stickers.preview("hi") == "hi")
    println(if (fails == 0) "Stickers: all ${Stickers.ALL.size + 7} checks passed" else "$fails failed")
    if (fails > 0) kotlin.system.exitProcess(1)
}
