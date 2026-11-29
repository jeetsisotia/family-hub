package com.familyhub.app.core.theme

import android.content.Context
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf

/** App design choices (separate from colour themes): corners, icon style and the moving background. Kept on this phone. */
object DesignPrefs {
    const val ICONS_THEME = "theme"
    const val ICONS_COLOUR = "colour"
    const val ICONS_MONO = "mono"

    /** 0.55 = sharp, 1 = rounded (default), 1.35 = extra round. */
    val corner = mutableFloatStateOf(1f)
    val iconStyle = mutableStateOf(ICONS_THEME)
    /** The softly moving background behind every screen. */
    val motion = mutableStateOf(true)
    private var loaded = false

    private fun p(c: Context) = c.applicationContext.getSharedPreferences("family_hub_ui", Context.MODE_PRIVATE)
    fun load(c: Context) {
        if (loaded) return
        loaded = true
        corner.floatValue = p(c).getFloat("design_corner", 1f)
        iconStyle.value = p(c).getString("design_icons", ICONS_THEME) ?: ICONS_THEME
        motion.value = p(c).getBoolean("design_motion", true)
    }
    fun setCorner(c: Context, v: Float) { corner.floatValue = v; p(c).edit().putFloat("design_corner", v).apply() }
    fun setIconStyle(c: Context, v: String) { iconStyle.value = v; p(c).edit().putString("design_icons", v).apply() }
    fun setMotion(c: Context, v: Boolean) { motion.value = v; p(c).edit().putBoolean("design_motion", v).apply() }
    fun reset(c: Context) {
        p(c).edit().remove("design_corner").remove("design_icons").remove("design_motion").apply()
        corner.floatValue = 1f; iconStyle.value = ICONS_THEME; motion.value = true
    }

    /** How far fixed colours move towards the theme, for the chosen icon style. */
    fun tint(amount: Float): Float = when (iconStyle.value) {
        ICONS_COLOUR -> amount * 0.25f
        ICONS_MONO -> 0.92f
        else -> amount
    }
}
