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
        ,
        Palette("peacock", "Peacock", "Iridescent teal, royal blue and gold", c(0xFF006D77), c(0xFF2EC4B6),
            listOf(c(0xFFF3FAF9), c(0xFFDDEFEE)), listOf(c(0xFF04161A), c(0xFF01080A)),
            listOf(c(0x5C83C5BE), c(0x473A6EA5), c(0x40E9C46A)), listOf(c(0x59006D77), c(0x403A2F8F), c(0x33E9C46A)), c(0xFFE9C46A)),
        Palette("velvet", "Midnight Velvet", "Deep navy velvet with rose gold", c(0xFF2C3E73), c(0xFFE8B4A0),
            listOf(c(0xFFF6F6FB), c(0xFFE6E7F2)), listOf(c(0xFF0A0D1C), c(0xFF030409)),
            listOf(c(0x4DB8C0E6), c(0x40E8C5B8), c(0x33D6DAF0)), listOf(c(0x4D2C3E73), c(0x33E8B4A0), c(0x26151C3A)), c(0xFFE8B4A0)),
        Palette("ruby", "Obsidian Ruby", "Black with a deep ruby glow", c(0xFF9B1B30), c(0xFFFF6B7A),
            listOf(c(0xFFFBF6F6), c(0xFFF0E3E4)), listOf(c(0xFF120607), c(0xFF050203)),
            listOf(c(0x4DF0B8BE), c(0x38E9D7C9), c(0x2EF5DADD)), listOf(c(0x529B1B30), c(0x33601020), c(0x26D9B871)), c(0xFFD9B871)),
        Palette("pearl", "Pearl", "Soft white pearl with silver", c(0xFF4A5568), c(0xFFE2E8F0),
            listOf(c(0xFFFDFDFD), c(0xFFF1F2F5)), listOf(c(0xFF141519), c(0xFF07080A)),
            listOf(c(0x40E9EEF5), c(0x33F5EFE6), c(0x33E6ECF2)), listOf(c(0x33A0AEC0), c(0x26E2E8F0), c(0x1F708090)), c(0xFFC9CED6)),
        Palette("sakura", "Sakura", "Cherry blossom pink and soft green", c(0xFFC2185B), c(0xFFF8BBD0),
            listOf(c(0xFFFFF7FA), c(0xFFFBE7EF)), listOf(c(0xFF160A10), c(0xFF070305)),
            listOf(c(0x5CF8BBD0), c(0x38C8E6C9), c(0x33FCE4EC)), listOf(c(0x47C2185B), c(0x2E4A7856), c(0x26F8BBD0)), c(0xFFF4A6C0))
    )
    fun byId(id: String) = ALL.firstOrNull { it.id == id } ?: ALL[0]

    /** The theme for light mode and the theme for dark mode are chosen separately. */
    val light = mutableStateOf(ALL[0])
    val dark = mutableStateOf(ALL[0])
    /** The theme for the mode on screen now (set by FamilyHubTheme). */
    val current = mutableStateOf(ALL[0])
    /** Text size for easier reading: 1.0 standard, 1.15 large, 1.3 extra large (on top of the phone's own setting). */
    val textScale = mutableStateOf(1f)
    private fun p(c: Context) = c.applicationContext.getSharedPreferences("family_hub_ui", Context.MODE_PRIVATE)
    fun load(c: Context) {
        val old = p(c).getString("palette", "titanium") ?: "titanium"
        light.value = byId(p(c).getString("palette_light", old) ?: old)
        dark.value = byId(p(c).getString("palette_dark", old) ?: old)
        textScale.value = p(c).getFloat("text_scale", 1f)
    }
    fun setFor(c: Context, darkMode: Boolean, id: String) {
        p(c).edit().putString(if (darkMode) "palette_dark" else "palette_light", id).apply()
        if (darkMode) dark.value = byId(id) else light.value = byId(id)
    }
    fun setTextScale(c: Context, s: Float) { p(c).edit().putFloat("text_scale", s).apply(); textScale.value = s }
    fun set(c: Context, id: String) { setFor(c, false, id); setFor(c, true, id) }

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
