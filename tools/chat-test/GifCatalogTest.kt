import com.familyhub.app.ui.chat.ChatGifCatalog

fun main() {
    check(ChatGifCatalog.all.size == 12)
    check(ChatGifCatalog.all.map { it.id }.distinct().size == 12)
    check(ChatGifCatalog.search("birthday").any { it.id == "birthday" })
    check(ChatGifCatalog.search("chai tea").any { it.id == "coffee" })
    check(ChatGifCatalog.search("no-such-gif").isEmpty())
    check(ChatGifCatalog.contains("yes"))
    check(!ChatGifCatalog.contains("../password"))
    println("ALL PASSED: private bundled GIF keyword search")
}
