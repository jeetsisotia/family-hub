import com.familyhub.app.ui.chat.ChatCacheNamespace

fun main() {
    val one = ChatCacheNamespace.folder("alice", "family1", "chat1")
    check(one.length == 64 && one.all { it in '0'..'9' || it in 'a'..'f' })
    check(one == ChatCacheNamespace.folder("alice", "family1", "chat1"))
    check(one != ChatCacheNamespace.folder("bob", "family1", "chat1"))
    check(one != ChatCacheNamespace.folder("alice", "family2", "chat1"))
    check(one != ChatCacheNamespace.folder("alice", "family1", "chat2"))
    check(runCatching { ChatCacheNamespace.folder("", "family", "chat") }.isFailure)
    check(!one.contains("alice") && !one.contains("family"))
    println("ALL PASSED: cached chat attachments stay separated by account, family and conversation")
}
