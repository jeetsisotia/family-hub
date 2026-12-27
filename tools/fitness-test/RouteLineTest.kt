import com.familyhub.app.fitness.RouteKind
import com.familyhub.app.fitness.RouteLine
import com.familyhub.app.fitness.RoutePoint
import java.io.File
import kotlin.math.abs

// Routes kept on the phone: file, shape, replay, and that nothing else in the app can reach them. Made-up places. Runs in the repository's folder.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; println("FAIL $what") } }
private fun near(a: Double, b: Double) = abs(a - b) < 0.002

fun main() {
    val pts = listOf(RoutePoint(20.0, 70.0, 0, false), RoutePoint(20.001, 70.0, 10_000, true), RoutePoint(20.001, 70.002, 30_000, true), RoutePoint(20.003, 70.002, 40_000, false), RoutePoint(20.004, 70.002, 50_000, true))
    val text = RouteLine.head(RouteKind.RUN) + pts.joinToString("") { RouteLine.line(it) }
    check(RouteLine.read(text) == RouteLine(RouteKind.RUN, pts), "read back")
    check(RouteLine.read(text + RouteLine.total(512.5, 60_000)) == RouteLine(RouteKind.RUN, pts, 512.5, 60_000), "with totals")
    // The phone goes out while writing: at every possible place
    for (n in RouteLine.head(RouteKind.RUN).length..text.length) {
        val r = RouteLine.read(text.take(n))
        check(r != null && r.points == pts.take(r.points.size) && text.take(n).count { it == '\n' } == r.points.size + 1, "cut after $n characters: $r")
    }
    for (bad in listOf("", "x", "route1;FLY\n", "route2;RUN\n", "route1;RUN")) check(RouteLine.read(bad) == null, "not a route: $bad")
    val torn = RouteLine.read("route1;WALK\n20.0;70.0;0;0\n20.0;70.\u0000\n20.1;70.0;500;1\n95.0;70.0;600;1\n20.1;70.1;400;1\nNaN;70.0;700;1\n20.2;70.0;800;1\n")!!
    check(torn.points.map { it.joined } == listOf(false, false, false) && torn.points.map { it.at } == listOf(0L, 500L, 800L), "no line across unreadable places: $torn")

    // True shape: 1 km north and 1 km east look equally long, also far from the equator
    for (lat in listOf(0.0, 20.0, 60.0)) {
        val km = 1 / 111.19493; val e = km / Math.cos(Math.toRadians(lat))
        val s = RouteLine(RouteKind.WALK, listOf(RoutePoint(lat, 10.0, 0, false), RoutePoint(lat + km, 10.0, 1, true), RoutePoint(lat + km, 10.0 + e, 2, true))).shape()
        check(near(s[0].first, 0.0) && near(s[0].second, 1.0) && near(s[1].second, 0.0) && near(s[2].first, 1.0), "north up, east right, equal scale at $lat: $s")
    }
    val over = RouteLine(RouteKind.WALK, listOf(RoutePoint(0.0, 179.999, 0, false), RoutePoint(0.0, -179.999, 1, true))).shape()
    check(near(over[0].first, 0.0) && near(over[1].first, 1.0), "over the date line: $over")
    check(RouteLine(RouteKind.WALK, emptyList()).shape().isEmpty() && RouteLine(RouteKind.WALK, pts.take(1)).shape() == listOf(0.5 to 0.5), "no place, one place")

    // Replay
    val r = RouteLine(RouteKind.RUN, pts)
    check(r.reached(-5) == (0 to 0.0) && r.reached(5_000) == (0 to 0.5) && r.reached(10_000) == (1 to 0.0) && r.reached(25_000) == (1 to 0.75), "on the way")
    check(r.reached(35_000) == (2 to 0.0) && r.reached(45_000) == (3 to 0.5) && r.reached(99_000) == (4 to 0.0) && r.end == 50_000L, "waits at a gap, stops at the end")
    check(RouteLine(RouteKind.RUN, emptyList()).reached(0) == null, "nothing to replay")

    // Only on the phone: who may use the kept routes, and what these files can do
    val root = File("app/src/main/java/com/familyhub/app"); val files = root.walkTopDown().filter { it.extension == "kt" }.toList()
    val users = files.filter { Regex("RouteStore|RouteLine|RoutePoint").containsMatchIn(it.readText()) }.map { it.relativeTo(root).invariantSeparatorsPath }.sorted()
    check(files.size > 100 && users.isNotEmpty() && users.all { it.startsWith("fitness/Route") || it.startsWith("ui/fitness/Route") }, "used elsewhere: $users")
    val store = File(root, "fitness/RouteStore.kt").readText()
    check("noBackupFilesDir" in store && """getBoolean("keep_${'$'}uid", false)""" in store, "outside backups, off by default")
    // A late answer to a save must not wipe a recording that went on, or a new one.
    val service = File(root, "fitness/RouteService.kt").readText(); val late = service.substringAfter("fun saved(").substringBefore("fun delete(")
    check("r.id == saved.id && r.clock == saved.clock" in late && late.indexOf("if (!same) return false") in 1 until late.indexOf("forget("), "a late save checks which recording it was")
    // Deleting takes a started save out of the log too, and the stored marks go with the recording.
    val page = File(root, "ui/fitness/RouteScreen.kt").readText(); val del = page.substringAfter("fun delete() {").substringBefore("if (deleting)")
    check(del.indexOf("RouteRecorder.inLog(") in 0 until del.indexOf("RouteRecorder.delete(") && "deleteScoped" in del, "asked before the marks go, then taken out of the log")
    check(page.indexOf("RouteRecorder.saving(ctx, r)") in 1 until page.indexOf("env.repo.saveScoped("), "marked before the save is sent")
    check(listOf("t_", "i_", "ms_", "run_", "s_").all { "remove(\"$it${'$'}uid\")" in service.substringAfter("private fun forget(") }, "every stored mark is removed")
    check("pause(this, byPhone = true)" in service.substringAfter("override fun onDestroy()") && service.split("byPhone = true").size == 2, "only the phone's own stop is called that")
    // Until the owner decides: no switch, and every write goes through one gate that is shut.
    val writes = Regex("writeText|appendText|mkdirs").findAll(store).count()
    check("const val ALLOWED = false" in store && "= ALLOWED && prefs" in store && "Boolean = if (!ALLOWED) false else try" in store, "routes are not kept yet")
    check(writes == 4 && store.lines().filter { "writeText" in it || "appendText" in it }.all { "write(" in it || "f.parentFile" in it }, "a write beside the gate: $writes")
    check("if (RouteStore.ALLOWED) KeptRoutes" in File(root, "ui/fitness/RouteScreen.kt").readText(), "no switch while it is off")
    for (f in users) {
        val code = File(root, f).readText()
        check(!Regex("http|FirebaseFirestore|FirebaseStorage|FileProvider|ACTION_SEND|LocationShares|clipboard", RegexOption.IGNORE_CASE).containsMatchIn(code), "$f must not send or share")
        check(!Regex("Log\\.\\w\\([^\\n]*(lat|lng|fix\\b)").containsMatchIn(code), "$f must not log a place")
    }
    val saved = File(root, "ui/fitness/RouteScreen.kt").readText().substringAfter("val data = mapOf(").substringBefore("saveScoped")
    check(!Regex("lat|lng|points|shape|line", RegexOption.IGNORE_CASE).containsMatchIn(saved.replace("toLocalDate", "").replace("translat", "")), "the saved workout holds no place")

    println("RouteLine: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
