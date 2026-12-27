import com.familyhub.app.ui.navigation.ActiveTab
import com.familyhub.app.ui.navigation.NavigationScope
import com.familyhub.app.ui.navigation.NavigationTrail
import com.familyhub.app.ui.navigation.PendingNavigationRequest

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
    val initial = NavigationTrail("HOME")
    check(!initial.canGoBack)
    val explore = initial.select("EXPLORE")
    val finance = explore.open("FINANCE")
    val edit = finance.open("FINANCE", "edit:finance:shared:example")
    check(edit.open("FINANCE", "edit:finance:shared:example") == edit)
    check(edit.back() == finance)
    check(edit.back().back() == explore)
    check(edit.open("EXPLORE") == explore)
    check(edit.select("AI").history.isEmpty())
    check(edit.select("AI").back() == initial)
    check(initial.open("HOME", "notifications").back() == initial)
    check(NavigationScope("a", "family-1") != NavigationScope("a", "family-2"))
    check(NavigationScope("a", "family-1") != NavigationScope("b", "family-1"))
    check(NavigationScope("a", "") != NavigationScope("a", "family-1"))
    check(NavigationScope("a", "family-1") == NavigationScope("a", "family-1"))
    val scopeA = NavigationScope("a", "family-1")
    val scopeB = NavigationScope("a", "family-2")
    val cold = PendingNavigationRequest("chats", null, 1L)
    check(!cold.canOpen(scopeA))
    val bound = cold.bind(scopeA)
    check(bound.canOpen(scopeA))
    check(!bound.canOpen(scopeB))
    check(bound.bind(scopeB) == bound)
    check(!bound.canOpen(NavigationScope("b", "family-1")))
    check(bound != PendingNavigationRequest("chats", scopeA, 2L))

    // Cold and warm taps carry the original producer scope, not the account on screen.
    val coldScoped = checkNotNull(PendingNavigationRequest.fromExternal("chats", "a", "family-1", true, null, 3L))
    val warmScoped = checkNotNull(PendingNavigationRequest.fromExternal("chats", "a", "family-1", true, scopeB, 4L))
    for (request in listOf(coldScoped, warmScoped)) {
        check(request.canOpen(scopeA))
        check(!request.canOpen(scopeB))
        check(!request.canOpen(NavigationScope("b", "family-1")))
        check(request.bind(scopeB) == request)
    }
    check(PendingNavigationRequest.fromExternal("chats", "a", null, true, scopeA, 5L) == null)
    check(PendingNavigationRequest.fromExternal("chats", "", "family-1", true, scopeA, 5L) == null)
    check(PendingNavigationRequest.fromExternal("chats", null, "family-1", true, scopeA, 5L) == null)
    check(PendingNavigationRequest.fromExternal("home", "a", "", true, null, 6L)?.canOpen(NavigationScope("a", "")) == true)
    check(PendingNavigationRequest.fromExternal("chats", null, null, false, scopeA, 7L)?.canOpen(scopeA) == true)
    check(PendingNavigationRequest.fromExternal("chats", null, null, false, null, 8L)?.scope == null)

    println("ALL PASSED: four primary destinations, direct chat routes, Back trail and distinct navigation scopes")
}
