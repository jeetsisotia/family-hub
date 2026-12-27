import com.familyhub.app.storage.AppHealth
import com.familyhub.app.storage.AppHealth.Level
import com.familyhub.app.storage.AppHealth.ServerCheck
import com.familyhub.app.storage.StorageHealth
import java.nio.file.Files

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean) { n++; if (ok) println("PASS $name") else { fails++; println("FAIL $name") } }

fun main() {
    val mb = 1024L * 1024L
    check("sizes read naturally", listOf(0L, 1536L, 5 * mb, 3 * 1024 * mb).map(AppHealth::size) == listOf("0 B", "2 KB", "5 MB", "3.0 GB"))
    check("a negative size is unknown, not zero", AppHealth.size(-1) == "Unknown")

    val dir = Files.createTempDirectory("app-health")
    val missing = dir.resolve("missing")
    check("unreadable storage is unknown", AppHealth.space(StorageHealth.readVolume(missing)).level == Level.UNKNOWN)
    check("unreadable cache is unknown", AppHealth.cache(StorageHealth.readCache(missing)).level == Level.UNKNOWN)
    check("an empty cache is fine", AppHealth.cache(StorageHealth.readCache(dir)).level == Level.OK)

    check("offline with waiting changes says how many", AppHealth.sync(false, 2, ServerCheck.NOT_RUN).let { it.level == Level.CHECK && it.note.startsWith("2 changes are") })
    check("one change reads correctly", AppHealth.sync(true, 1, ServerCheck.NOT_RUN).note.startsWith("1 change is"))
    check("waiting changes warn against clearing data", "Do not clear" in AppHealth.sync(true, 3, ServerCheck.NOT_RUN).note)
    check("without a server check nothing claims every change is saved", "every change" !in AppHealth.sync(true, 0, ServerCheck.NOT_RUN).note)
    check("a finished server check describes the prior result and current open lists, not acceptance of every write", AppHealth.sync(true, 0, ServerCheck.ALL_SENT).let { it.level == Level.OK && "At the last server check" in it.note && "lists open now" in it.note && "does not confirm" in it.note && "waiting to be sent" in it.note })
    check("current disconnection overrides every earlier or running check result", ServerCheck.values().all { result ->
        AppHealth.sync(false, 0, result).let { it.title == "Offline" && it.level == Level.CHECK } &&
            AppHealth.sync(false, 2, result).let { it.title == "Offline" && it.level == Level.CHECK && it.note.startsWith("2 changes are") }
    })
    check("reconnection after an offline attempt asks for a fresh server check", AppHealth.sync(true, 0, ServerCheck.OFFLINE).let { it.title == "Sync with server" && it.level == Level.UNKNOWN && "connection is back" in it.note && "Tap to check" in it.note })
    check("known pending changes after reconnection are not hidden by the stale offline attempt", AppHealth.sync(true, 1, ServerCheck.OFFLINE).let { it.title == "Changes waiting" && it.level == Level.CHECK && it.note.startsWith("1 change is") })
    check("a switched-off medicine category is named", AppHealth.alerts(emptyList(), listOf("Medicines and timed reminders")).let { it.level == Level.CHECK && "Medicines and timed reminders" in it.note })
    check("with the whole app off no single category is blamed", AppHealth.switchedOff(false, listOf("Medicines", "Chat")) { true }.isEmpty() && AppHealth.switchedOff(true, listOf("Medicines", "Chat")) { it == "Chat" } == listOf("Chat"))
    check("a refused change is not called saved", "Saved" !in AppHealth.sync(true, 0, ServerCheck.ALL_SENT).title)
    check("a category and a notice are both shown", AppHealth.alerts(listOf("Do Not Disturb is on."), listOf("Chat")).note.let { "Chat" in it && "Do Not Disturb" in it })
    check("alerts are fine only when nothing is off", AppHealth.alerts(emptyList(), emptyList()).level == Level.OK && AppHealth.alerts(null, emptyList()).level == Level.UNKNOWN)
    check("impossible space values are unknown", AppHealth.space(StorageHealth.volume(0, 0)).level == Level.UNKNOWN && AppHealth.space(StorageHealth.volume(10, 11)).level == Level.UNKNOWN)
    check("a change made after the check is not hidden by it", AppHealth.sync(true, 1, ServerCheck.ALL_SENT).level == Level.CHECK)
    check("a timed-out check is never shown as saved", AppHealth.sync(true, 0, ServerCheck.STILL_WAITING).level == Level.CHECK)
    check("a failed check is never shown as saved", AppHealth.sync(true, 0, ServerCheck.FAILED).level == Level.CHECK)
    check("a running check is not a result", AppHealth.sync(true, 0, ServerCheck.RUNNING).level == Level.UNKNOWN)
    val attempt = AppHealth.CheckAttempt().start(true)
    val reset = attempt.reset()
    check("reset invalidates the running check",
        reset.status == ServerCheck.NOT_RUN && reset.finish(attempt.generation, ServerCheck.ALL_SENT) == reset)
    val next = reset.start(true)
    check("a late response from an older check cannot overwrite a newer one",
        next.finish(attempt.generation, ServerCheck.FAILED) == next && next.status == ServerCheck.RUNNING)
    check("a duplicate tap while checking does not begin a second attempt", next.start(true) == next)
    val finished = next.finish(next.generation, ServerCheck.STILL_WAITING)
    check("only the matching running generation can finish",
        finished.status == ServerCheck.STILL_WAITING && finished.finish(next.generation, ServerCheck.ALL_SENT) == finished)
    val offline = finished.start(false)
    check("an offline attempt never accepts a stale completion",
        offline.status == ServerCheck.OFFLINE && offline.finish(next.generation, ServerCheck.ALL_SENT) == offline)
    check("a failed check does not claim local retention or server acceptance",
        AppHealth.sync(true, 2, ServerCheck.FAILED).let { "could not confirm" in it.note && "2 changes are reported waiting" in it.note && "Do not clear" in it.note && "stay on this phone" !in it.note })
    check("a prior timeout is distinct from a current pending count",
        AppHealth.sync(true, 0, ServerCheck.STILL_WAITING).let { it.title == "Last sync check timed out" && "At the last check" in it.note && "lists open now report no pending changes" in it.note })
    check("offline pending wording does not guarantee delivery",
        AppHealth.sync(false, 2, ServerCheck.ALL_SENT).let { "try to send" in it.note && "They are sent" !in it.note })


    check("no crash", AppHealth.crash(null).level == Level.OK && AppHealth.crash(" ").level == Level.OK)
    val crash = "Time: Fri Dec 25 02:00:00 IST 2026\nPhone: X\n\njava.lang.Error: asha@example.com"
    check("crash shows its time only", AppHealth.crash(crash).note == "Saved Fri Dec 25 02:00:00 IST 2026")

    val lines = listOf(AppHealth.sync(true, 0, ServerCheck.ALL_SENT), AppHealth.crash(crash))
    check("the headline counts what needs checking", AppHealth.headline(lines) == "1 thing to check")
    check("unknown results are not called a clean bill", "could not finish" in AppHealth.headline(listOf(AppHealth.space(StorageHealth.readVolume(missing)))))
    check("the shared report never carries the crash text", "asha@example.com" !in AppHealth.report("2.1", "Phone", lines) && "java.lang" !in AppHealth.report("2.1", "Phone", lines))

    // The screen must not delete anything or send the crash text by itself.
    val screen = listOf("app/src/main/java", "../../app/src/main/java").map { java.io.File(it, "com/familyhub/app/ui/settings/AppHealthScreen.kt") }.first { it.isFile }.readText()
    check("the screen has no delete or clear call", listOf(".delete(", "deleteRecursively", "clearApplicationUserData", "clearPersistence", "terminate(").none { it in screen })
    dir.toFile().deleteRecursively()
    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
