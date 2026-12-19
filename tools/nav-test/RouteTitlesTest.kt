import java.io.File

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean, detail: String = "") { n++; if (ok) println("PASS $name") else { fails++; println("FAIL $name $detail") } }

/** U-NAV-1 (QA_FINANCE_UX_AND_ACCEPTANCE section E): one route, one name, wherever it is offered. Source scan of every hub and library entry. */
fun main() {
    val root = listOf("app/src/main/java", "../../app/src/main/java").map { File(it) }.first { it.isDirectory }
    val entry = Regex("""(?:HubItem|LibItem)\("([a-z_0-9]+)", "([^"]+)"""")
    val byRoute = HashMap<String, MutableSet<String>>(); val offers = HashMap<String, Int>()
    root.walkTopDown().filter { it.isFile && it.extension == "kt" }.forEach { f ->
        entry.findAll(f.readText()).forEach { m -> byRoute.getOrPut(m.groupValues[1]) { LinkedHashSet() }.add(m.groupValues[2]); offers[m.groupValues[1]] = (offers[m.groupValues[1]] ?: 0) + 1 }
    }
    check("the scan finds the hub and library entries", byRoute.size > 40, "found ${byRoute.size}")
    val conflicts = byRoute.filter { it.value.size > 1 }
    check("U-NAV-1: every route has exactly one title wherever it is offered", conflicts.isEmpty(), conflicts.toString())
    val money = byRoute["cards"].orEmpty()
    check("the cards route is named Credit cards everywhere", money == setOf("Credit cards"), money.toString())
    check("the import route is named Import bank alerts everywhere", byRoute["import"] == setOf("Import bank alerts"), byRoute["import"].toString())
    println("info: ${offers.count { it.value > 1 }} routes are offered from more than one place (kept as shortcuts, same name)")
    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
