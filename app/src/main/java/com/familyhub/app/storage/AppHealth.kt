package com.familyhub.app.storage

import java.util.Locale

/**
 * Plain-language app diagnostics (RQ-21-07 and the read-only part of RQ-21-04). No Android code: tested in tools/storage-test.
 * It only explains what the phone reports. A value that could not be read is said to be unknown, never shown as zero or as fine.
 */
object AppHealth {
    enum class Level { OK, CHECK, UNKNOWN }
    data class Line(val title: String, val note: String, val level: Level)

    /** What a direct check with the server said. */
    enum class ServerCheck { NOT_RUN, RUNNING, ALL_SENT, STILL_WAITING, OFFLINE, FAILED }

    /** Each tap starts a new attempt; refreshing invalidates any previous asynchronous result. */
    data class CheckAttempt(val generation: Long = 0, val status: ServerCheck = ServerCheck.NOT_RUN) {
        fun start(online: Boolean): CheckAttempt =
            if (status == ServerCheck.RUNNING) this
            else CheckAttempt(generation + 1, if (online) ServerCheck.RUNNING else ServerCheck.OFFLINE)

        fun reset(): CheckAttempt = CheckAttempt(generation + 1)

        fun finish(started: Long, result: ServerCheck): CheckAttempt =
            if (generation == started && status == ServerCheck.RUNNING) copy(status = result) else this
    }

    private const val MB = 1024L * 1024L
    /** Below this, saving photos, backups and updates can fail. */
    const val LOW_SPACE = 500L * MB
    const val LARGE_CACHE = 200L * MB

    fun size(bytes: Long): String = when {
        bytes < 0 -> "Unknown"
        bytes < 1024 -> "$bytes B"
        bytes < MB -> String.format(Locale.US, "%.0f KB", bytes / 1024.0)
        bytes < 1024 * MB -> String.format(Locale.US, "%.0f MB", bytes / MB.toDouble())
        else -> String.format(Locale.US, "%.1f GB", bytes / (1024.0 * MB))
    }

    fun space(v: StorageHealth.Volume): Line = when {
        !v.available -> Line("Phone storage", "The phone did not say how much space is free.", Level.UNKNOWN)
        v.usableBytes < LOW_SPACE -> Line("Phone storage is low", "${size(v.usableBytes)} free. Photos, backups and app updates may fail. Free some space on the phone.", Level.CHECK)
        else -> Line("Phone storage", "${size(v.usableBytes)} free of ${size(v.totalBytes)}", Level.OK)
    }

    fun cache(c: StorageHealth.Cache): Line = when (c.coverage) {
        StorageHealth.Coverage.UNAVAILABLE -> Line("Temporary files", "Could not be measured.", Level.UNKNOWN)
        // A partial walk is a lower limit and is worded as one.
        StorageHealth.Coverage.PARTIAL -> Line("Temporary files", "At least ${size(c.observedBytes)}. Not every file could be counted.", if (c.observedBytes >= LARGE_CACHE) Level.CHECK else Level.UNKNOWN)
        StorageHealth.Coverage.COMPLETE ->
            if (c.observedBytes >= LARGE_CACHE) Line("Temporary files", "${size(c.observedBytes)}. To clear them: app settings, Storage, Clear cache. Do not choose Clear data.", Level.CHECK)
            else Line("Temporary files", size(c.observedBytes), Level.OK)
        else -> Line("Temporary files", "Could not be measured.", Level.UNKNOWN)
    }

    /** [waiting] counts only the lists that are open now, so zero is worded as that and not as "everything is saved". */
    fun sync(online: Boolean, waiting: Int, check: ServerCheck): Line = when {
        // Connectivity is live, whereas ServerCheck records a prior attempt. A previous success
        // must not hide a disconnection; a previous offline attempt must not imply the phone is still offline.
        !online -> Line("Offline", if (waiting > 0) "${changes(waiting)} reported waiting on this phone. The app will try to send them when the connection returns." else "Showing what is saved on this phone. The app will try to send pending changes when the connection returns.", Level.CHECK)
        check == ServerCheck.RUNNING -> Line("Sync with server", "Checking with the server…", Level.UNKNOWN)
        check == ServerCheck.ALL_SENT && waiting <= 0 -> Line("Last sync check finished", "At the last server check, no earlier writes were still waiting to be sent. Nothing is waiting in the lists open now. This does not confirm that all changes were accepted.", Level.OK)
        check == ServerCheck.FAILED -> Line("Sync with server", "The last check failed. It could not confirm which earlier writes the server answered." +
            (if (waiting > 0) " ${changes(waiting)} reported waiting by the lists open now." else "") +
            " Try again later. Do not clear the app's data or uninstall it.", Level.CHECK)
        waiting > 0 -> Line("Changes waiting", "${changes(waiting)} reported waiting by the lists open now. Keep the app open and online. Do not clear the app's data or uninstall it.", Level.CHECK)
        check == ServerCheck.STILL_WAITING -> Line("Last sync check timed out", "At the last check, not all earlier writes had been answered. The lists open now report no pending changes. Tap to check again. Do not clear the app's data or uninstall it.", Level.CHECK)
        check == ServerCheck.OFFLINE -> Line("Sync with server", "The connection is back. Nothing is waiting in the lists open now. Tap to check with the server.", Level.UNKNOWN)
        else -> Line("Sync with server", "Nothing is waiting in the lists open now. Tap to check with the server.", Level.OK)
    }

    /** With the whole app switched off every category is silent, but the switch to change is the app's own: none is named. */
    fun <T> switchedOff(appMayPost: Boolean, rows: List<T>, off: (T) -> Boolean): List<T> = if (appMayPost) rows.filter(off) else emptyList()

    /** [notices] is null when the phone could not be asked. [turnedOff] names the alert categories switched off in the phone's settings. */
    fun alerts(notices: List<String>?, turnedOff: List<String>): Line = when {
        notices == null -> Line("Alerts", "Could not be checked.", Level.UNKNOWN)
        notices.isEmpty() && turnedOff.isEmpty() -> Line("Alerts", "Nothing on this phone is blocking alerts.", Level.OK)
        else -> Line("Alerts", ((if (turnedOff.isEmpty()) emptyList() else listOf("Turned off in phone settings: ${turnedOff.joinToString(", ")}.")) + notices).joinToString(" "), Level.CHECK)
    }

    private fun changes(n: Int) = if (n == 1) "1 change is" else "$n changes are"

    fun crash(savedText: String?): Line {
        if (savedText.isNullOrBlank()) return Line("Last crash", "No crash report is saved on this phone.", Level.OK)
        val time = savedText.lineSequence().firstOrNull { it.startsWith("Time: ") }?.removePrefix("Time: ")?.trim().orEmpty()
        return Line("Last crash", if (time.isEmpty()) "A crash report is saved on this phone." else "Saved $time", Level.CHECK)
    }

    fun headline(lines: List<Line>): String {
        val n = lines.count { it.level == Level.CHECK }
        return when {
            n == 1 -> "1 thing to check"
            n > 1 -> "$n things to check"
            lines.any { it.level == Level.UNKNOWN } -> "No problems found, but some checks could not finish"
            else -> "No problems found"
        }
    }

    /** Text the person may choose to share. It holds versions and the lines above, never the crash text, names, emails or records. */
    fun report(app: String, phone: String, lines: List<Line>): String =
        (listOf("SARAH AI health check", "App: $app", "Phone: $phone") + lines.map { "${it.title}: ${it.note}" }).joinToString("\n")
}
