package com.familyhub.app.health

/**
 * Rough distance and energy of a day's steps, only from the person's own height and weight. Without them there is no number: a guess
 * for an average person would look like theirs. Pure Kotlin: tested by StepEstimatesTest.
 */
object StepEstimates {
    /** The same limits as [HealthMath.bmi]: anything outside is a typing mistake. */
    private fun height(cm: Double?) = cm?.takeIf { it in 50.0..275.0 }
    private fun weight(kg: Double?) = kg?.takeIf { it in 2.0..700.0 }

    /** A step is taken as 41.5% of the height. */
    fun km(steps: Long?, heightCm: Double?): Double? = height(heightCm)?.let { h -> steps?.takeIf { it >= 0 }?.let { it * h * 0.415 / 100_000.0 } }

    /** 0.04 kcal a step at 65 kg, in proportion to the weight. */
    fun kcal(steps: Long?, weightKg: Double?): Double? = weight(weightKg)?.let { w -> steps?.takeIf { it >= 0 }?.let { it * 0.04 * w / 65.0 } }

    /** What to add for the numbers that are missing, or null. */
    fun missing(steps: Long?, heightCm: Double?, weightKg: Double?): String? = when {
        steps == null -> null
        height(heightCm) == null && weight(weightKg) == null -> "Add your height and weight in your profile to see distance and calories."
        height(heightCm) == null -> "Add your height in your profile to see the distance."
        weight(weightKg) == null -> "Add your weight in your profile or in Health readings to see the calories."
        else -> null
    }
}
