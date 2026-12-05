// UAT of build 244: You stayed highlighted on Money, Travel and AI tasks.
import com.familyhub.app.ui.navigation.ActiveTab

var failures = 0
fun check(name: String, ok: Boolean) { if (ok) println("ok   $name") else { failures++; println("FAIL $name") } }

fun main() {
    check("tabs themselves are highlighted", ActiveTab.of("HOME", null) == "HOME" && ActiveTab.of("YOU", null) == "YOU" && ActiveTab.of("AI", null) == "AI")
    check("Money opened from You does not light You", ActiveTab.of("YOU", "transactions") == null && ActiveTab.of("YOU", "loan:kia") == null)
    check("Travel opened from App Hub lights no tab", ActiveTab.of("YOU", "travel") == null && ActiveTab.of("YOU", "apps_hub") == null)
    check("AI tasks and trip planning light AI", ActiveTab.of("YOU", "agent_tasks") == "AI" && ActiveTab.of("YOU", "agent_trip") == "AI" && ActiveTab.of("HOME", "agent_jobs") == "AI")
    check("the browser lights Browse wherever it was opened", ActiveTab.of("YOU", "browser:https://x") == "BROWSE" && ActiveTab.of("AI", "browser") == "BROWSE")
    check("a conversation lights Chats", ActiveTab.of("HOME", "chat:family") == "CHATS")
    check("Settings, families and safety light You", ActiveTab.of("HOME", "settings") == "YOU" && ActiveTab.of("HOME", "families") == "YOU" && ActiveTab.of("HOME", "safety") == "YOU")
    check("the library pages (Finance, Health) on their own light no tab", ActiveTab.of("FINANCE", null) == null && ActiveTab.of("HEALTH", null) == null)
    check("index is -1 for none", ActiveTab.index("YOU", "transactions") == -1 && ActiveTab.index("YOU", null) == 4 && ActiveTab.index("HOME", "agent_tasks") == 2)
    println(if (failures == 0) "ALL PASSED" else "$failures FAILED")
}
