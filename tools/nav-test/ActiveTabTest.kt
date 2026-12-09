import com.familyhub.app.ui.navigation.ActiveTab

fun main() {
    check(ActiveTab.BAR == listOf("HOME", "EXPLORE", "AI", "YOU"))
    for ((index, tab) in ActiveTab.BAR.withIndex()) check(ActiveTab.index(tab, null) == index)
    for (route in listOf("apps_hub", "transactions", "loan:kia", "travel", "browser:https://example.org")) {
        check(ActiveTab.of("HOME", route) == "EXPLORE") { route }
    }
    for (route in listOf("agent_tasks", "agent_trip", "omni")) check(ActiveTab.of("YOU", route) == "AI")
    for (route in listOf("chat:family", "chats", "calls")) check(ActiveTab.index("HOME", route) == -1)
    for (route in listOf("settings", "families", "safety")) check(ActiveTab.of("HOME", route) == "YOU")
    check(ActiveTab.of("FINANCE", null) == "EXPLORE")
    check(ActiveTab.of("HEALTH", null) == "EXPLORE")
    println("ALL PASSED: four primary destinations and direct chat routes")
}
