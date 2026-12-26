package com.familyhub.app.fitness

/**
 * Work and rest intervals (HIIT, Tabata). Pure Kotlin: no Android, storage or network. Same presets and limits as the browser's timer
 * (web/interval-timer.mjs). What to show follows only from the time that has passed, so a slow or sleeping phone can never make a round
 * longer or lose one.
 */
data class IntervalPlan(val work: Int, val rest: Int, val rounds: Int) {
    /** All rounds, without a rest after the last one. */
    val seconds: Int get() = work * rounds + rest * (rounds - 1)
}

/** Time that has run, without the pauses. [since] is null while paused. Times are from a clock that keeps counting while the phone sleeps. */
data class RunClock(val since: Long? = null, val banked: Long = 0L) {
    val running: Boolean get() = since != null
    fun elapsed(now: Long): Long = banked + (since?.let { (now - it).coerceAtLeast(0L) } ?: 0L)
    fun start(now: Long) = if (running) this else copy(since = now)
    fun pause(now: Long) = RunClock(null, elapsed(now))
}

object IntervalTimer {
    data class Preset(val name: String, val plan: IntervalPlan)
    val PRESETS = listOf(
        Preset("Gentle intervals", IntervalPlan(30, 30, 6)),
        Preset("Tabata", IntervalPlan(20, 10, 8)),
        Preset("Steady intervals", IntervalPlan(45, 15, 8)),
    )

    /** Seconds to put the phone down before the first round. */
    const val READY_SECONDS = 5

    enum class Phase { READY, WORK, REST, DONE }
    /** [left] = whole seconds still to go in this phase, never 0 before it ends. [finished] = work intervals completed. */
    data class State(val phase: Phase, val round: Int, val left: Int, val finished: Int)

    private fun whole(text: String, max: Int): Int? = text.trim().takeIf { it.length in 1..4 && it.all { c -> c in '0'..'9' } }?.toInt()?.takeIf { it in 1..max }

    /** What to correct, or null. */
    fun problem(work: String, rest: String, rounds: String): String? = when {
        whole(work, 600) == null -> "Work: a whole number of seconds from 1 to 600"
        whole(rest, 600) == null -> "Rest: a whole number of seconds from 1 to 600"
        whole(rounds, 30) == null -> "Rounds: a whole number from 1 to 30"
        else -> null
    }

    fun plan(work: String, rest: String, rounds: String): IntervalPlan? =
        if (problem(work, rest, rounds) == null) IntervalPlan(whole(work, 600)!!, whole(rest, 600)!!, whole(rounds, 30)!!) else null

    fun at(plan: IntervalPlan, elapsedMs: Long): State {
        fun left(endMs: Long) = ((endMs - elapsedMs + 999) / 1000).toInt()
        val ready = READY_SECONDS * 1000L
        if (elapsedMs < ready) return State(Phase.READY, 1, left(ready), 0)
        val t = elapsedMs - ready
        if (t >= plan.seconds * 1000L) return State(Phase.DONE, plan.rounds, 0, plan.rounds)
        val cycle = (plan.work + plan.rest) * 1000L
        val i = (t / cycle).toInt()
        val workEnd = ready + i * cycle + plan.work * 1000L
        return if (elapsedMs < workEnd) State(Phase.WORK, i + 1, left(workEnd), i) else State(Phase.REST, i + 1, left(workEnd + plan.rest * 1000L), i + 1)
    }

    enum class Cue { COUNT, WORK, REST, DONE }

    /** The one sound to make when the screen moves from [before] to [now]; null = none. After a gap only the newest one sounds. */
    fun cue(before: State, now: State): Cue? = when {
        before == now -> null
        before.phase != now.phase || before.round != now.round -> when (now.phase) { Phase.WORK -> Cue.WORK; Phase.REST -> Cue.REST; Phase.DONE -> Cue.DONE; Phase.READY -> null }
        before.left != now.left && now.left in 1..3 -> Cue.COUNT
        else -> null
    }

    /** Whole minutes to record for a session, rests included and the get-ready time not; null when no work interval was completed. */
    fun minutes(plan: IntervalPlan, elapsedMs: Long): Int? {
        if (at(plan, elapsedMs).finished == 0) return null
        val ms = (elapsedMs - READY_SECONDS * 1000L).coerceAtMost(plan.seconds * 1000L)
        return ((ms + 30_000L) / 60_000L).toInt().coerceAtLeast(1)
    }

    /** What was really done, for the workout's notes. */
    fun note(plan: IntervalPlan, elapsedMs: Long): String =
        "Intervals: ${at(plan, elapsedMs).finished} of ${plan.rounds} rounds, ${plan.work} s work and ${plan.rest} s rest"
}
