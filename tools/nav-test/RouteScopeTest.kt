import com.familyhub.app.ui.navigation.RouteScopeRegistry

/** Opening the registry runs its own checks. On the phone a wrong count closes the app at start, so it is found here first. */
fun main() {
    val all = try { RouteScopeRegistry.directRoutes } catch (e: Throwable) {
        println("FAIL the app would close at start: ${(e.cause ?: e).message}"); kotlin.system.exitProcess(1)
    }
    if (all.any { RouteScopeRegistry.space(it) == null }) { println("FAIL a route without a space"); kotlin.system.exitProcess(1) }
    println("ALL PASSED (${all.size} routes)")
}
