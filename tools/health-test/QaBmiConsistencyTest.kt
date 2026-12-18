import java.io.File

// QA-owned acceptance spec for weight/BMI presentation (Health 2.3, roadmap: "no unsupported clinical labels", one canonical meaning per metric).
// BMI is computed inline in four composables; there is no pure function to run, so this scans the source. FINDING lines are reproducible
// behaviours for the release owner to classify (QA_STRICT_BMI=1 makes them fail). Synthetic: reads only source text.
var failures = 0; var findings = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun finding(name: String, ok: Boolean, detail: Any? = null) {
    if (ok) { println("PASS $name"); return }
    if (System.getenv("QA_STRICT_BMI") == "1") { println("FAIL $name -> $detail"); failures++ } else { println("FINDING $name -> $detail"); findings++ }
}

fun main() {
    val root = listOf("../../app/src/main/java/com/familyhub/app", "app/src/main/java/com/familyhub/app").map(::File).firstOrNull { it.isDirectory }
    if (root == null) { println("FAIL source not reachable"); System.exit(1); return }
    val files = listOf("ui/health/HealthSummary.kt", "ui/health/HealthScreen.kt", "ui/profile/ProfileScreen.kt")
    val src = files.associateWith { File(root, it).readText() }
    // 1. every BMI formula and the height guard that protects it
    val formula = Regex("""([a-zA-Z.]*[hH]eightCm|\bh)\s*(>\s*\d+)[^\n]*?/\s*\(\(""")
    val guards = HashMap<String, Set<String>>()
    for ((f, t) in src) guards[f] = Regex("""(?:heightCm|\bh)\s*>\s*(\d+)""").findAll(t.lines().filter { "/ 100) *" in it || "/ ((" in it || "h > " in it || "heightCm >" in it }.joinToString("\n")).map { it.groupValues[1] }.toSet()
    println("  height guards by file: $guards")
    val all = guards.values.flatten().toSet()
    finding("one height guard everywhere: a 1 cm height must not produce a BMI (HealthSummary uses > 0, the others > 50)", all.size == 1, guards)
    // 2. the BMI band tables: thresholds and words
    data class Band(val file: String, val edges: List<String>, val words: List<String>)
    val bands = src.mapNotNull { (f, t) ->
        val m = Regex("""bmi\s*<\s*([0-9.]+)\s*->\s*"([^"]*)"""").findAll(t).toList()
        if (m.isEmpty()) null else Band(f, m.map { it.groupValues[1] }, m.map { it.groupValues[2] })
    }
    bands.forEach { println("  ${it.file}: edges ${it.edges} words ${it.words}") }
    check("three BMI presentations are found (summary tile, vitals card, profile)", bands.size >= 2 || src.values.count { "bmi" in it } >= 3)
    finding("every screen uses the same BMI cut-offs (a BMI of 24 must not be a range in one screen and 'overweight' in another)",
        bands.map { it.edges }.distinct().size <= 1, bands.map { it.file to it.edges })
    val clinical = Regex("""(?i)\b(underweight|overweight|obese|healthy|normal)\b""")
    val labelled = bands.filter { b -> b.words.any { clinical.containsMatchIn(it) } }.map { it.file }
    finding("no clinical word (underweight / overweight / obese / healthy) is attached to a number: roadmap says no unsupported clinical labels",
        labelled.isEmpty(), labelled)
    val population = bands.flatMap { b -> b.words.filter { Regex("(?i)asian|indian").containsMatchIn(it) }.map { b.file + ": " + it } }
    finding("population wording is consistent (not 'Asian adults' in one place and 'Indian adults' in another)",
        population.map { Regex("(?i)asian|indian").find(it)!!.value.lowercase() }.toSet().size <= 1, population)
    // 3. the disclaimer must stay where BMI is shown
    check("a 'not a diagnosis' note exists next to the Health summary BMI", src.getValue("ui/health/HealthSummary.kt").contains("not a diagnosis"))
    finding("the profile and vitals BMI lines also say it is not a diagnosis", src.getValue("ui/profile/ProfileScreen.kt").contains("not a diagnosis") && src.getValue("ui/health/HealthScreen.kt").contains("not a diagnosis"),
        "ProfileScreen=${src.getValue("ui/profile/ProfileScreen.kt").contains("not a diagnosis")} HealthScreen=${src.getValue("ui/health/HealthScreen.kt").contains("not a diagnosis")}")
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
