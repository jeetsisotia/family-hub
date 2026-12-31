import com.familyhub.app.ui.navigation.RouteScopeRegistry
import com.familyhub.app.ui.navigation.ExploreSearch

/** Opening the registry runs its own checks. On the phone a wrong count closes the app at start, so it is found here first. */
fun main() {
    val all = try { RouteScopeRegistry.directRoutes } catch (e: Throwable) {
        println("FAIL the app would close at start: ${(e.cause ?: e).message}"); kotlin.system.exitProcess(1)
    }
    if (all.any { RouteScopeRegistry.space(it) == null }) { println("FAIL a route without a space"); kotlin.system.exitProcess(1) }
    check(ExploreSearch.aliases.keys.all { it in all })
    fun finds(route: String, label: String, category: String, query: String) =
        ExploreSearch.matches(route, label, category, ExploreSearch.words(query))
    check(finds("transactions", "Transactions", "Money", "UPI-payment"))
    check(finds("transactions", "Transactions", "Money", "expense"))
    check(finds("health_hub", "Health overview", "Health", "body mass index"))
    check(finds("vitals", "Health readings", "Health", "BP"))
    check(finds("vitals", "Health readings", "Health", "Vitals"))   // the old names are still found
    check(finds("accuracy", "Check for mistakes", "Money", "accuracy check") && finds("accuracy", "Check for mistakes", "Money", "review transactions"))
    check(finds("statement_import", "Import statement", "Money", "bank statement"))
    check(finds("agent_cab", "Book a cab", "Travel & Vehicles", "Taxi"))
    check(finds("agent_cab", "Book a cab", "Travel & Vehicles", "travel taxi"))
    check(!finds("agent_cab", "Book a cab", "Travel & Vehicles", "taxi medication"))
    check(!finds("medicines", "Medicines", "Health", "loan EMI"))
    check(ExploreSearch.words("  UPI—Payment / UPI ") == listOf("upi", "payment"))
    check(ExploreSearch.words("   ").isEmpty())
    check(ExploreSearch.words("ＢＰ") == listOf("bp"))
    check(ExploreSearch.matches("health_hub", "Health overview", "Health", ExploreSearch.words("स्वास्थ्य"),
        localizedLabel = "स्वास्थ्य"))
    check(!RouteScopeRegistry.visibleIn("medicines", familySpace = true))
    check(RouteScopeRegistry.visibleIn("medicines", familySpace = false))
    println("ALL PASSED (${all.size} routes, canonical synonym search and discovery scopes)")
}
