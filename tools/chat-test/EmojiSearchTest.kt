import com.familyhub.app.ui.chat.ChatEmojiLookup

fun main() {
    check(ChatEmojiLookup.search("diwali light").contains("🪔"))
    check(ChatEmojiLookup.search("birthday").contains("🎂"))
    check(ChatEmojiLookup.search("LOVE").contains("❤️"))
    check(ChatEmojiLookup.search("video").contains("🎥"))
    check(ChatEmojiLookup.search("no-such-emoji").isEmpty())
    check(ChatEmojiLookup.search("   ").isEmpty())
    check(ChatEmojiLookup.search("heart", 2).size <= 2)
    println("ALL PASSED: native offline searchable emojis")
}
