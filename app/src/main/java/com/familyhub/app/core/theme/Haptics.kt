package com.familyhub.app.core.theme

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.compose.foundation.IndicationNodeFactory
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.ui.node.CompositionLocalConsumerModifierNode
import androidx.compose.ui.node.DelegatableNode
import androidx.compose.ui.node.DelegatingNode
import androidx.compose.ui.node.currentValueOf
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.launch

/**
 * Haptics you can feel on every phone: a short tick on every tap, a double tap when something finished, and a
 * firmer buzz when the app needs you (an approval, an SOS step, an agent waiting). Can be turned off in Themes.
 * Uses plain timed vibrations (not the phone's "predefined" effects, which many phones play too weakly to notice).
 */
object Haptics {
    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences("family_hub_ui", Context.MODE_PRIVATE)
    @Volatile private var cached: Boolean? = null
    fun enabled(c: Context): Boolean = cached ?: prefs(c).getBoolean("haptics", true).also { cached = it }
    fun setEnabled(c: Context, on: Boolean) { cached = on; prefs(c).edit().putBoolean("haptics", on).apply() }

    private fun vib(c: Context): Vibrator? = runCatching {
        if (Build.VERSION.SDK_INT >= 31) (c.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        else @Suppress("DEPRECATION") (c.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator)
    }.getOrNull()

    private var lastTick = 0L

    private fun play(c: Context, timings: LongArray, amplitudes: IntArray) {
        if (!enabled(c)) return
        val v = vib(c) ?: return
        if (!v.hasVibrator()) return
        runCatching {
            if (Build.VERSION.SDK_INT >= 26) {
                val amps = if (v.hasAmplitudeControl()) amplitudes else IntArray(amplitudes.size) { i -> if (amplitudes[i] == 0) 0 else VibrationEffect.DEFAULT_AMPLITUDE }
                v.vibrate(VibrationEffect.createWaveform(timings, amps, -1))
            } else @Suppress("DEPRECATION") v.vibrate(timings, -1)
        }
    }

    /** Light tick: a tap on a button, tile, tab or row. */
    fun tick(c: Context) {
        val now = android.os.SystemClock.uptimeMillis()
        if (now - lastTick < 60) return
        lastTick = now
        play(c, longArrayOf(0, 18), intArrayOf(0, 140))
    }
    /** Done: something you asked for finished (saved, sent, the agent finished). */
    fun success(c: Context) = play(c, longArrayOf(0, 22, 70, 22), intArrayOf(0, 170, 0, 170))
    /** Needs you: an approval, a question or a problem. */
    fun attention(c: Context) = play(c, longArrayOf(0, 45, 80, 45, 80, 45), intArrayOf(0, 255, 0, 255, 0, 255))

    // ---------- welcome animation (Sarah AI opening) ----------
    // A separate switch (App design → Haptic feedback), on by default. Off when taps are off too, and the phone's own
    // "vibration and haptics" setting still applies (touch usage), so a silenced phone stays silent.
    fun welcomeEnabled(c: Context): Boolean = enabled(c) && prefs(c).getBoolean("welcome_haptics", true)
    fun setWelcomeEnabled(c: Context, on: Boolean) { prefs(c).edit().putBoolean("welcome_haptics", on).apply() }

    private fun playWelcome(c: Context, timings: LongArray, amplitudes: IntArray, fallbackMs: Long) {
        if (!welcomeEnabled(c)) return
        val v = vib(c) ?: return
        if (!v.hasVibrator()) return
        runCatching {
            // Phones without strength control get one plain pulse of about the same length instead of a ramp.
            val effect = if (v.hasAmplitudeControl()) VibrationEffect.createWaveform(timings, amplitudes, -1)
            else VibrationEffect.createOneShot(fallbackMs, VibrationEffect.DEFAULT_AMPLITUDE)
            if (Build.VERSION.SDK_INT >= 33) v.vibrate(effect, android.os.VibrationAttributes.createForUsage(android.os.VibrationAttributes.USAGE_TOUCH))
            else v.vibrate(effect)
        }
    }
    /** The circuit starts to light: a long, rising pulse (about 0.36 s), clearly longer than a tap. */
    fun welcomeActivation(c: Context) =
        playWelcome(c, longArrayOf(0, 60, 60, 60, 60, 60, 60), intArrayOf(0, 40, 70, 100, 130, 160, 120), 220)
    /** The "S" is complete: one strong, satisfying pulse with a soft tail. */
    fun welcomeReveal(c: Context) =
        playWelcome(c, longArrayOf(0, 120, 50, 70), intArrayOf(0, 255, 0, 120), 140)
    /** The name appears: a light tick. */
    fun welcomeWordmark(c: Context) = playWelcome(c, longArrayOf(0, 18), intArrayOf(0, 90), 18)
}

/**
 * The press effect used by every tappable card, tile and row: the normal ripple plus a haptic tick when the tap
 * completes (not while scrolling past).
 */
class HapticIndication(private val base: IndicationNodeFactory) : IndicationNodeFactory {
    override fun create(interactionSource: InteractionSource): DelegatableNode = HapticNode(interactionSource, base.create(interactionSource))
    override fun equals(other: Any?) = other is HapticIndication && other.base == base
    override fun hashCode() = base.hashCode() * 31 + 7
}

private class HapticNode(private val source: InteractionSource, inner: DelegatableNode) : DelegatingNode(), CompositionLocalConsumerModifierNode {
    init { delegate(inner) }
    override fun onAttach() {
        coroutineScope.launch {
            source.interactions.collect { if (it is PressInteraction.Release) Haptics.tick(currentValueOf(LocalContext)) }
        }
    }
}
