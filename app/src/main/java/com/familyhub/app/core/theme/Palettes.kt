package com.familyhub.app.core.theme

import android.content.Context
import androidx.compose.material3.ColorScheme
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance

/**
 * Ten ALZÉRA themes. Each has a light and a dark look; light or dark still follows Appearance (phone, light, dark).
 * [accent]/[accentDark]: buttons, links, the selected tab. [glows]: the soft light behind every screen.
 */
data class Palette(
    val id: String, val name: String, val tagline: String,
    val accent: Color, val accentDark: Color,
    val baseLight: List<Color>, val baseDark: List<Color>,
    val glowsLight: List<Color>, val glowsDark: List<Color>,
    /** Fine edge on cards in dark mode (and the luxury themes in light). */
    val edge: Color
)

object Palettes {
    private fun c(v: Long) = Color(v)
    val ALL = listOf(
        Palette("titanium", "Titanium", "Graphite and gold, like a Pro iPhone", c(0xFF1C1C1E), c(0xFFD9B871),
            listOf(c(0xFFF6F6F9), c(0xFFE8E8EE)), listOf(c(0xFF0E0D0B), c(0xFF040404)),
            listOf(c(0x5CEAD9B5), c(0x47E1E1E8), c(0x38F0E4CC)), listOf(c(0x4DB08A3E), c(0x2E6B5226), c(0x26D9B871)), c(0xFFC9A35B)),
        Palette("noir", "Noir Gold", "Black, champagne and ivory", c(0xFF8A6A2A), c(0xFFE6C987),
            listOf(c(0xFFFBF8F2), c(0xFFEFE8DB)), listOf(c(0xFF0A0908), c(0xFF000000)),
            listOf(c(0x66EAD3A2), c(0x4DF2D5C6), c(0x38E9DFC9)), listOf(c(0x59B08A3E), c(0x338A6A2A), c(0x2BE6C987)), c(0xFFD9B871)),
        Palette("classic", "iPhone Classic", "Clean system gray and blue", c(0xFF007AFF), c(0xFF0A84FF),
            listOf(c(0xFFF6F6F9), c(0xFFE8E8EE)), listOf(c(0xFF141418), c(0xFF0B0B0D)),
            listOf(c(0x70A8C8FF), c(0x5CD2C6FF), c(0x52B5EADF)), listOf(c(0x661A3A8A), c(0x523A1E6B), c(0x45104A48)), c(0xFFFFFFFF)),
        Palette("rosegold", "Rose Gold", "Blush, rose gold and plum", c(0xFFA85C68), c(0xFFE8A9A0),
            listOf(c(0xFFFCF6F4), c(0xFFF3E4E1)), listOf(c(0xFF140D10), c(0xFF070405)),
            listOf(c(0x66F2C4BC), c(0x4DE9CFD9), c(0x38F6E2D3)), listOf(c(0x47A85C68), c(0x3D5A2A44), c(0x26E8A9A0)), c(0xFFE0A59A)),
        Palette("emerald", "Emerald", "Deep green with gold, like a private bank", c(0xFF1F6B50), c(0xFF5CC49A),
            listOf(c(0xFFF7F9F6), c(0xFFE6EEE8)), listOf(c(0xFF07110D), c(0xFF020504)),
            listOf(c(0x52BFE0CC), c(0x40E9DDB8), c(0x33D4E8DD)), listOf(c(0x4D1F6B50), c(0x33B08A3E), c(0x2633A07A)), c(0xFFC9A35B)),
        Palette("sapphire", "Sapphire", "Midnight navy and silver", c(0xFF1E3A8A), c(0xFF8FB2FF),
            listOf(c(0xFFF6F8FC), c(0xFFE4E9F3)), listOf(c(0xFF080C18), c(0xFF020308)),
            listOf(c(0x5CB9C8EE), c(0x47DADFEA), c(0x38C7D6F0)), listOf(c(0x521E3A8A), c(0x3D2A2F6B), c(0x26A9B4C8)), c(0xFFB9C2D6)),
        Palette("platinum", "Platinum", "Pure monochrome, quiet and precise", c(0xFF3A3A3F), c(0xFFD6D6DC),
            listOf(c(0xFFF7F7F8), c(0xFFE9E9EC)), listOf(c(0xFF111113), c(0xFF050505)),
            listOf(c(0x47DCDCE2), c(0x3DCFCFD6), c(0x33E6E6EA)), listOf(c(0x33A0A0A8), c(0x26606068), c(0x1FD6D6DC)), c(0xFFBFBFC6)),
        Palette("royal", "Royal Amethyst", "Aubergine, lavender and gold", c(0xFF5B2A86), c(0xFFC9A7F0),
            listOf(c(0xFFF9F6FC), c(0xFFEEE6F5)), listOf(c(0xFF110A18), c(0xFF050307)),
            listOf(c(0x5CD8C3F0), c(0x40F0E1C0), c(0x38E3D6F2)), listOf(c(0x4D5B2A86), c(0x33B08A3E), c(0x26C9A7F0)), c(0xFFD9B871)),
        Palette("desert", "Desert Sand", "Warm sand, bronze and terracotta", c(0xFF9A5B2E), c(0xFFE2A66B),
            listOf(c(0xFFFBF6EF), c(0xFFF1E5D3)), listOf(c(0xFF140E09), c(0xFF060403)),
            listOf(c(0x66F0D2AE), c(0x4DEBC3A6), c(0x38F4E6CF)), listOf(c(0x4D9A5B2E), c(0x335A3A22), c(0x26E2A66B)), c(0xFFD9A56B)),
        Palette("ocean", "Ocean Pearl", "Deep teal and pearl", c(0xFF0E6E78), c(0xFF6FD3D8),
            listOf(c(0xFFF5FAFA), c(0xFFE2EFEF)), listOf(c(0xFF061012), c(0xFF010405)),
            listOf(c(0x52B5E0E2), c(0x40DDEBE6), c(0x38CFE8EC)), listOf(c(0x4D0E6E78), c(0x33204A5A), c(0x266FD3D8)), c(0xFFA9D8DA))
    )
    fun byId(id: String) = ALL.firstOrNull { it.id == id } ?: ALL[0]

    val current = mutableStateOf(ALL[0])
    /** Text size for easier reading: 1.0 standard, 1.15 large, 1.3 extra large (on top of the phone's own setting). */
    val textScale = mutableStateOf(1f)
    private fun p(c: Context) = c.applicationContext.getSharedPreferences("family_hub_ui", Context.MODE_PRIVATE)
    fun load(c: Context) { current.value = byId(p(c).getString("palette", "titanium") ?: "titanium"); textScale.value = p(c).getFloat("text_scale", 1f) }
    fun setTextScale(c: Context, s: Float) { p(c).edit().putFloat("text_scale", s).apply(); textScale.value = s }
    fun set(c: Context, id: String) { p(c).edit().putString("palette", id).apply(); current.value = byId(id) }

    /** The scheme for this theme, built on the app's base light or dark scheme. */
    fun apply(base: ColorScheme, pal: Palette, dark: Boolean): ColorScheme {
        val a = if (dark) pal.accentDark else pal.accent
        val onA = if (a.luminance() > 0.45f) Color(0xFF16130C) else Color.White
        return base.copy(
            primary = a, onPrimary = onA,
            primaryContainer = if (dark) lerp(a, Color.Black, 0.68f) else lerp(a, Color.White, 0.84f),
            onPrimaryContainer = if (dark) lerp(a, Color.White, 0.72f) else lerp(a, Color.Black, 0.62f),
            secondaryContainer = (if (dark) lerp(a, Color.Black, 0.55f) else lerp(a, Color.White, 0.80f)).copy(alpha = if (dark) 0.5f else 0.75f),
            onSecondaryContainer = if (dark) lerp(a, Color.White, 0.72f) else lerp(a, Color.Black, 0.62f),
            tertiary = pal.edge
        )
    }
}
