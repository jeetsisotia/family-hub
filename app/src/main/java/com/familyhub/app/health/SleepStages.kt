package com.familyhub.app.health

/**
 * The stages of one sleep in minutes, as a watch or sleep app recorded them (pure Kotlin, tested by SleepStagesTest). [other] is sleep without
 * a stage. Nothing is estimated here, and no amount is called good or bad.
 */
data class SleepStages(val deep: Int, val light: Int, val rem: Int, val awake: Int, val other: Int = 0) {
    fun text(): String = listOf("Deep" to deep, "Light" to light, "REM" to rem, "No stage" to other, "Awake" to awake).filter { it.second > 0 }
        .joinToString(", ") { "${it.first} ${SleepTimes.length(it.second)}" }
    fun kept(): String = "$deep;$light;$rem;$awake;$other"

    enum class Kind { DEEP, LIGHT, REM, AWAKE, OTHER }
    data class Part(val kind: Kind, val start: Long, val end: Long)

    companion object {
        /**
         * The stages within [night]. [records] are the parts of each record; two devices may have recorded the same night, and their stages are
         * never mixed: the record that covers the most of it is taken. Null when no record names a stage of sleep.
         */
        fun of(night: HealthMath.HealthInterval, records: List<List<Part>>): SleepStages? = records
            .map { parts -> parts.map { it.copy(start = maxOf(it.start, night.start), end = minOf(it.end, night.end)) }.filter { it.end > it.start } }
            .filter { parts -> parts.any { it.kind != Kind.AWAKE && it.kind != Kind.OTHER } }
            .maxByOrNull { parts -> parts.sumOf { it.end - it.start } }
            ?.let { parts ->
                fun min(k: Kind) = Math.round(parts.filter { it.kind == k }.sumOf { it.end - it.start } / 60_000.0).toInt()
                SleepStages(min(Kind.DEEP), min(Kind.LIGHT), min(Kind.REM), min(Kind.AWAKE), min(Kind.OTHER))
            }

        fun read(kept: String?): SleepStages? = kept?.split(";")?.map { it.toIntOrNull()?.takeIf { m -> m in 0..1440 } ?: return null }
            ?.takeIf { it.size == 5 && it[0] + it[1] + it[2] > 0 }?.let { SleepStages(it[0], it[1], it[2], it[3], it[4]) }

        /** The average of the nights that have stages; null for fewer than [SleepTimes.ENOUGH]. */
        fun average(nights: List<SleepStages>): SleepStages? = if (nights.size < SleepTimes.ENOUGH) null else {
            fun avg(f: (SleepStages) -> Int) = Math.round(nights.sumOf(f).toDouble() / nights.size).toInt()
            SleepStages(avg { it.deep }, avg { it.light }, avg { it.rem }, avg { it.awake }, avg { it.other })
        }

        /** All recorded sleep beside the person's own goal. A day without a record is not a short night and is left out. Null for too few days. */
        fun besideGoal(goalMinutes: Int, days: List<Long?>): String? {
            val d = days.filterNotNull(); if (goalMinutes <= 0 || d.size < SleepTimes.ENOUGH) return null
            val diff = (d.sum() - goalMinutes.toLong() * d.size).toInt()
            return "Sleep on the ${d.size} recorded days together: " + if (diff == 0) "exactly your goal." else "${SleepTimes.length(Math.abs(diff))} ${if (diff < 0) "less" else "more"} than your goal."
        }
    }
}
