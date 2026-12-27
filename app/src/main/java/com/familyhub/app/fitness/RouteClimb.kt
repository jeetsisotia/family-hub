package com.familyhub.app.fitness

import kotlin.math.exp
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * Metres up and down from the phone's air pressure sensor (pure Kotlin). The GPS height is not used: it is often wrong by ten metres and more,
 * so a flat walk would show a climb nobody made. Without the sensor nothing is shown. Weather changes the pressure too, slowly: "about".
 */
data class RouteClimb(val up: Double = 0.0, val down: Double = 0.0, private val level: Double? = null, private val smooth: Double? = null) {
    /** [seconds] since the reading before. */
    fun add(hpa: Double, seconds: Double): RouteClimb {
        if (!hpa.isFinite() || hpa < 300 || hpa > 1100) return this
        val h = height(hpa)
        if (smooth == null || level == null) return copy(level = h, smooth = h)
        val s = smooth + (h - smooth) * (1 - exp(-seconds.coerceAtLeast(0.0) / SMOOTH_S))
        // Wind, a door or a pocket move the reading by a metre; only a clear change counts.
        val step = s - level
        return if (step >= STEP_M) copy(up = up + step, level = s, smooth = s) else if (step <= -STEP_M) copy(down = down - step, level = s, smooth = s) else copy(smooth = s)
    }

    /** After a pause or a gap: a lift or a bus in between is not climbed. */
    fun cut() = copy(level = null, smooth = null)

    val text: String get() = "About ${up.roundToInt()} m up, ${down.roundToInt()} m down"

    companion object {
        const val STEP_M = 3.0
        private const val SMOOTH_S = 5.0
        fun height(hpa: Double) = 44_330.0 * (1 - (hpa / 1013.25).pow(1 / 5.255))
    }
}
