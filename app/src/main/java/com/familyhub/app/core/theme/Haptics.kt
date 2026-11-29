package com.familyhub.app.core.theme

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/**
 * Gentle haptics so you notice what matters: a tick when the app opens, a double tap when something finished,
 * and a firmer buzz when the app needs you (an approval, an SOS step, an agent waiting). Can be turned off in Themes.
 */
object Haptics {
    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences("family_hub_ui", Context.MODE_PRIVATE)
    fun enabled(c: Context) = prefs(c).getBoolean("haptics", true)
    fun setEnabled(c: Context, on: Boolean) = prefs(c).edit().putBoolean("haptics", on).apply()

    private fun vib(c: Context): Vibrator? = runCatching {
        if (Build.VERSION.SDK_INT >= 31) (c.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        else @Suppress("DEPRECATION") (c.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator)
    }.getOrNull()

    private fun play(c: Context, predefined: Int, fallbackMs: LongArray) {
        if (!enabled(c)) return
        val v = vib(c) ?: return
        if (!v.hasVibrator()) return
        runCatching {
            if (Build.VERSION.SDK_INT >= 29) v.vibrate(VibrationEffect.createPredefined(predefined))
            else if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(fallbackMs, -1))
            else @Suppress("DEPRECATION") v.vibrate(fallbackMs, -1)
        }
    }

    /** Light tick: app opened, a tab or quick action tapped. */
    fun tick(c: Context) = play(c, if (Build.VERSION.SDK_INT >= 29) VibrationEffect.EFFECT_TICK else 0, longArrayOf(0, 12))
    /** Done: something you asked for finished (saved, sent, the agent finished). */
    fun success(c: Context) = play(c, if (Build.VERSION.SDK_INT >= 29) VibrationEffect.EFFECT_DOUBLE_CLICK else 0, longArrayOf(0, 20, 60, 20))
    /** Needs you: an approval, a question or a problem. */
    fun attention(c: Context) = play(c, if (Build.VERSION.SDK_INT >= 29) VibrationEffect.EFFECT_HEAVY_CLICK else 0, longArrayOf(0, 45, 80, 45, 80, 45))
}
