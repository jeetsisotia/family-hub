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
        // Retire saved visual overrides: the approved page styles now own these.
        corner.floatValue = 1f
        iconStyle.value = ICONS_THEME
        motion.value = true
    }
    fun setCorner(c: Context, v: Float) { /* Fixed, page-specific corners. */ }
    fun setIconStyle(c: Context, v: String) { /* Fixed, page-specific icons. */ }
    fun setMotion(c: Context, v: Boolean) { /* Fixed background treatment; reduced-motion accessibility still applies. */ }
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
