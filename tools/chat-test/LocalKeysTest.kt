import com.familyhub.app.ui.chat.ChatLocalKeys

fun main() {
    val a = ChatLocalKeys.conversation("family-a", "family")
    check(a != ChatLocalKeys.conversation("family-b", "family"))
    check(a != ChatLocalKeys.conversation("family", "a-family"))
    check(a == ChatLocalKeys.conversation("family-a", "family"))
    check(ChatLocalKeys.message("family-a", "family", "msg-1") != ChatLocalKeys.message("family-b", "family", "msg-1"))
    check(ChatLocalKeys.message("family-a", "family", "msg-1") != ChatLocalKeys.message("family-a", "family", "msg-2"))
    check(runCatching { ChatLocalKeys.conversation("", "chat") }.isFailure)
    println("ALL PASSED: local chat state keys separate families, chats, and messages")
}
