package com.familyhub.app.core.platform

/**
 * The focus timer (roadmap 2.7): one stretch of work, then a short break. Only the end time is kept, never a running count, so it stays right
 * when Android ends the app. Pure rules, tested by FocusTimerTest; FocusAlarm keeps and rings it.
 */
object FocusTimer {
    enum class Phase { NONE, FOCUS, BREAK }

    /** [endAt] = 0 while paused; then [leftMs] is what remains. [plannedMin] is the whole length. */
    data class State(val phase: Phase = Phase.NONE, val endAt: Long = 0L, val leftMs: Long = 0L, val plannedMin: Int = 0) {
        val paused: Boolean get() = phase != Phase.NONE && endAt == 0L
        fun left(now: Long): Long = if (phase == Phase.NONE) 0L else if (paused) leftMs else (endAt - now).coerceIn(0L, plannedMin * MIN)
        fun over(now: Long): Boolean = phase != Phase.NONE && !paused && now >= endAt
    }

    /** What is added to a day: whole minutes of work and, when it ran to its end, one finished stretch. */
    data class Worked(val atMillis: Long, val minutes: Int, val finished: Boolean)
    data class Step(val state: State, val worked: Worked? = null)

    const val MIN = 60_000L
    val LENGTHS = listOf(15, 25, 45, 60)
    val BREAKS = listOf(5, 10)

    fun start(phase: Phase, minutes: Int, now: Long): State =
        if (phase == Phase.NONE) State() else minutes.coerceIn(1, 180).let { State(phase, now + it * MIN, 0L, it) }

    fun pause(s: State, now: Long): State = if (s.phase == Phase.NONE || s.paused || s.over(now)) s else s.copy(endAt = 0L, leftMs = s.left(now))
    fun resume(s: State, now: Long): State = if (!s.paused) s else s.copy(endAt = now + s.leftMs, leftMs = 0L)

    /** Ended by the person. The work done so far counts from one minute on; a break never counts. */
    fun stop(s: State, now: Long): Step {
        if (s.over(now)) return finish(s, now)
        val minutes = ((s.plannedMin * MIN - s.left(now)) / MIN).toInt()
        return Step(State(), if (s.phase == Phase.FOCUS && minutes >= 1) Worked(now, minutes, false) else null)
    }

    /** Ends what is over. Everything else stays as it is, so calling it twice counts nothing twice. */
    fun finish(s: State, now: Long): Step =
        if (!s.over(now)) Step(s) else Step(State(), if (s.phase == Phase.FOCUS) Worked(s.endAt, s.plannedMin, true) else null)

    fun clock(ms: Long): String { val s = (ms + 999) / 1000; return "%d:%02d".format(java.util.Locale.US, s / 60, s % 60) }

    fun encode(s: State): String = listOf(s.phase.name, s.endAt, s.leftMs, s.plannedMin).joinToString("|")
    fun decode(text: String?): State = runCatching {
        val p = text.orEmpty().split("|"); val phase = Phase.valueOf(p[0]); val s = State(phase, p[1].toLong(), p[2].toLong(), p[3].toInt())
        if (phase == Phase.NONE || s.plannedMin !in 1..180 || s.endAt < 0 || s.leftMs !in 0..s.plannedMin * MIN) State() else s
    }.getOrDefault(State())

    /** Minutes and finished stretches by day ("20270101=75/3"), the newest [keep] days. */
    fun add(log: Map<String, Pair<Int, Int>>, day: String, w: Worked, keep: Int = 60): Map<String, Pair<Int, Int>> {
        val (m, n) = log[day] ?: (0 to 0)
        return (log + (day to ((m + w.minutes) to (n + if (w.finished) 1 else 0)))).toSortedMap().entries.toList().takeLast(keep).associate { it.key to it.value }
    }
    fun encodeLog(log: Map<String, Pair<Int, Int>>): String = log.entries.joinToString(";") { "${it.key}=${it.value.first}/${it.value.second}" }
    fun decodeLog(text: String?): Map<String, Pair<Int, Int>> = text.orEmpty().split(";").mapNotNull { e ->
        Regex("(\\d{8})=(\\d+)/(\\d+)").matchEntire(e)?.destructured?.let { (d, m, n) -> d to ((m.toIntOrNull() ?: return@mapNotNull null) to (n.toIntOrNull() ?: return@mapNotNull null)) }
    }.toMap()
}
