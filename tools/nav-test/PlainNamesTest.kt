import java.io.File

/** One plain name for one thing, on every screen. Old names may stay only where search still has to find them. */
fun main() {
    var n = 0; var fails = 0
    val old = Regex("Super Admin|Family Admin|[Ff]amily admins?\\b|\\b(an|as an) admin\\b|Accuracy check|Review transactions|\\bAI providers\\b|\\bAI memory\\b|App health|\"Vitals\"|\"Plugins\"|turned off in Plugins|\\ba plugin\\b|\"The plugin|plugins and design")
    val searchOnly = setOf("SettingsSearch.kt", "RouteScopeRegistry.kt")
    val roots = listOf(File("app/src/main/java"), File("web"))
    var files = 0
    for (f in roots.flatMap { it.walkTopDown().filter { f -> f.extension in setOf("kt", "js", "mjs", "html") }.toList() }) {
        if (f.name in searchOnly || f.name == "Lang.kt") continue
        files++; n++
        f.readLines().forEachIndexed { i, line ->
            val t = line.trimStart()
            if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return@forEachIndexed
            old.find(line.substringBefore(" // "))?.let { fails++; println("FAIL ${f.path}:${i + 1} still says ${it.value}") }
        }
    }
    fun check(name: String, ok: Boolean) { n++; if (!ok) { fails++; println("FAIL $name") } }
    check("the files were found", files > 200)
    val family = File("app/src/main/java/com/familyhub/app/ui/modules/FamilyScreens.kt").readText()
    val web = File("web/app.js").readText() + File("web/family-panel.mjs").readText()
    for (role in listOf("Family owner", "Family manager")) check("$role is on Android and web", "\"$role\"" in family && "\"$role\"" in web)
    println("PlainNames: $n checks, $fails failures")
    if (fails == 0) println("ALL PASSED") else kotlin.system.exitProcess(1)
}
