package com.familyhub.app.health

/** The BMI of the noted weights over time (pure Kotlin, tested by BmiHistoryTest). Only arithmetic: no bands, no labels, no advice. */
object BmiHistory {
    data class Point(val dayKey: Int, val atMillis: Long, val kg: Double, val bmi: Double)
    private const val POUND = 0.45359237

    /** Oldest first, one a day. Weights in an unknown unit and impossible ones are left out. */
    fun points(weights: List<VitalsTrend.Point>, heightCm: Double?): List<Point> = weights.mapNotNull { p ->
        val kg = when (p.unit?.lowercase()) { null, "", "kg", "kgs" -> p.value; "lb", "lbs" -> p.value * POUND; else -> return@mapNotNull null }
        HealthMath.bmi(heightCm, kg)?.let { Point(p.dayKey, p.atMillis, kg, it) }
    }.sortedBy { it.atMillis }

    /** The last weight of each month, the newest month first. */
    fun months(all: List<Point>): List<Point> = all.groupBy { it.dayKey / 100 }.values.map { m -> m.maxByOrNull { it.atMillis }!! }.sortedByDescending { it.atMillis }

    /** At most [max] points for a drawing, always with the first and the last one. */
    fun drawn(all: List<Point>, max: Int = 30): List<Point> = if (all.size <= max) all else (0 until max).map { all[Math.round(it * (all.size - 1.0) / (max - 1)).toInt()] }
}
