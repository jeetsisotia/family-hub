package com.familyhub.app.fitness

/**
 * A pace to breathe along with (pure Kotlin). It only counts seconds: it measures nothing, stores nothing and promises no effect.
 * Holds are at most 4 seconds; patterns with long holds are left out on purpose.
 */
object Breathing {
    enum class Step(val label: String) { IN("Breathe in"), HOLD_FULL("Hold"), OUT("Breathe out"), HOLD_EMPTY("Hold") }

    data class Pattern(val name: String, val breatheIn: Int, val holdFull: Int, val breatheOut: Int, val holdEmpty: Int) {
        val steps: List<Pair<Step, Int>> get() =
            listOf(Step.IN to breatheIn, Step.HOLD_FULL to holdFull, Step.OUT to breatheOut, Step.HOLD_EMPTY to holdEmpty).filter { it.second > 0 }
        val seconds: Int get() = breatheIn + holdFull + breatheOut + holdEmpty
        val about: String get() = steps.joinToString(", ") { (s, n) -> "${s.label.lowercase()} $n s" }
    }

    val PATTERNS = listOf(Pattern("Even", 4, 0, 4, 0), Pattern("Longer out", 4, 0, 6, 0), Pattern("Square", 4, 4, 4, 4))
    val MINUTES = listOf(1, 3, 5)

    /** Whole breaths in about [minutes], so it never stops in the middle of one. */
    fun breaths(p: Pattern, minutes: Int): Int = ((minutes * 60 + p.seconds / 2) / p.seconds).coerceAtLeast(1)

    /** [fill] = how full the circle is, from 0 to 1. [step] is null when all breaths are done. */
    data class State(val step: Step?, val left: Int, val breath: Int, val fill: Float)

    fun at(p: Pattern, breaths: Int, elapsedMs: Long): State {
        val cycle = p.seconds * 1000L
        if (elapsedMs >= breaths * cycle) return State(null, 0, breaths, 0f)
        val ms = elapsedMs.coerceAtLeast(0L)
        var t = ms % cycle
        for ((step, seconds) in p.steps) {
            val length = seconds * 1000L
            if (t < length) {
                val part = t.toFloat() / length
                val fill = when (step) { Step.IN -> part; Step.HOLD_FULL -> 1f; Step.OUT -> 1f - part; Step.HOLD_EMPTY -> 0f }
                return State(step, ((length - t + 999) / 1000).toInt(), (ms / cycle).toInt() + 1, fill)
            }
            t -= length
        }
        error("unreachable: the steps add up to one breath")
    }
}
