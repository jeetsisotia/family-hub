package com.familyhub.app.core.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.toArgb

/**
 * Make a theme from a description ("warm midnight with gold"). Works offline from the colour words, and with a
 * free AI provider (if one is connected) for anything more imaginative. Themes you make are kept on this phone.
 */
object ThemeGen {
    private val WORDS = linkedMapOf(
        "gold" to 0xFFC9A35B, "golden" to 0xFFC9A35B, "champagne" to 0xFFD9C08A, "black" to 0xFF1C1C1E, "onyx" to 0xFF141414,
        "white" to 0xFFE9E9EE, "pearl" to 0xFFE2E2E8, "ivory" to 0xFFE8E0CC, "cream" to 0xFFE9DCC0, "rose" to 0xFFC27A86,
        "pink" to 0xFFE0709A, "blush" to 0xFFE6A1B3, "red" to 0xFFD12C3A, "ruby" to 0xFFA3142C, "wine" to 0xFF6E1E2B,
        "maroon" to 0xFF7A1F2B, "burgundy" to 0xFF6B1A2A, "orange" to 0xFFE86A1F, "peach" to 0xFFF2A07B, "coral" to 0xFFE8735F,
        "amber" to 0xFFE0A030, "yellow" to 0xFFE8C21E, "lemon" to 0xFFE6D84A, "green" to 0xFF2F8F57, "mint" to 0xFF5FC9A0,
        "emerald" to 0xFF1F7A5A, "jade" to 0xFF2A8C6E, "olive" to 0xFF6B7A2E, "sage" to 0xFF7E9A86, "forest" to 0xFF2D5A27,
        "teal" to 0xFF0F7C80, "turquoise" to 0xFF1FB5B0, "cyan" to 0xFF1BB8D6, "aqua" to 0xFF3FC6D0, "blue" to 0xFF2E6BD8,
        "navy" to 0xFF1E2F5A, "sky" to 0xFF5AA9E6, "sapphire" to 0xFF1E3A8A, "indigo" to 0xFF3F3DB8, "purple" to 0xFF6A3FA0,
        "violet" to 0xFF7B4FD6, "lavender" to 0xFFA591D6, "lilac" to 0xFFB79BD9, "plum" to 0xFF6E3A6A, "brown" to 0xFF7A5234,
        "coffee" to 0xFF6B4226, "chocolate" to 0xFF5A3420, "sand" to 0xFFC9A882, "beige" to 0xFFCDB99A, "silver" to 0xFFA9AFB8,
        "grey" to 0xFF7C7F86, "gray" to 0xFF7C7F86, "graphite" to 0xFF4A4D52, "copper" to 0xFFB06A3E, "bronze" to 0xFF9A6B3A,
        "ocean" to 0xFF0E6E8C, "sea" to 0xFF1F86A0, "sunset" to 0xFFE0603A, "sunrise" to 0xFFF09A50, "night" to 0xFF1C2333,
        "midnight" to 0xFF1C2340, "ice" to 0xFF8CC8E6, "snow" to 0xFFDDE8F0, "neon" to 0xFFFF3FD0, "lime" to 0xFF9AD12E,
        "peacock" to 0xFF006D77, "marble" to 0xFFB8B2A6, "diamond" to 0xFFDDE6F5, "titanium" to 0xFF8A8478, "glass" to 0xFF7FA6C9
    )

    private fun hex(c: Color) = String.format("#%06X", 0xFFFFFF and c.toArgb())
    private fun parse(h: String): Color? = runCatching {
        val t = h.trim().removePrefix("#")
        if (t.length != 6) null else Color(0xFF000000 or t.toLong(16))
    }.getOrNull()

    /** A theme from the colour words in [description]; [forDark] tunes it for dark mode. Never fails. */
    fun local(description: String, forDark: Boolean): Palette {
        val d = description.lowercase()
        val found = WORDS.entries.filter { Regex("\\b" + it.key + "\\b").containsMatchIn(d) }.map { Color(it.value) }
        val hue = (d.hashCode() and 0x7fffffff) % 360
        var accent = found.firstOrNull() ?: Color.hsv(hue.toFloat(), 0.55f, 0.62f)
        val second = found.getOrNull(1) ?: lerp(accent, Color.White, 0.5f)
        if (Regex("\\b(dark|deep|rich|midnight|night)\\b").containsMatchIn(d)) accent = lerp(accent, Color.Black, 0.25f)
        if (Regex("\\b(soft|pastel|light|airy|calm)\\b").containsMatchIn(d)) accent = lerp(accent, Color.White, 0.25f)
        val accentDark = lerp(accent, Color.White, 0.35f)
        val name = description.trim().split(Regex("\\s+")).take(3).joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } }.ifBlank { "My theme" }
        val darkBase = if (found.size > 1 && second.luminanceApprox() < 0.2f) lerp(Color(0xFF050505), second, 0.25f) else null
        return Palettes.make("my_" + System.currentTimeMillis().toString(36), name, description.trim().take(60).ifBlank { "Made by you" }, "My themes",
            accent, accentDark, second, darkBase = darkBase)
    }

    private fun Color.luminanceApprox() = 0.2126f * red + 0.7152f * green + 0.0722f * blue

    /** The prompt for a free AI provider. The reply must be JSON with three hex colours and a name. */
    fun aiPrompt(description: String, forDark: Boolean) =
        "Design a luxury phone app colour theme for ${if (forDark) "dark" else "light"} mode from this description: \"${description.take(200)}\". " +
            "Reply with JSON only: {\"name\": short name, \"accent\": \"#RRGGBB\" (buttons in light mode, readable on white), " +
            "\"accentDark\": \"#RRGGBB\" (buttons in dark mode, readable on black), \"second\": \"#RRGGBB\" (a supporting glow colour)}."

    /** The theme from an AI reply, or null if it isn't usable. */
    fun fromAi(reply: String, description: String): Palette? {
        fun field(k: String) = Regex("\"$k\"\\s*:\\s*\"([^\"]+)\"").find(reply)?.groupValues?.get(1)
        val a = field("accent")?.let { parse(it) } ?: return null
        val ad = field("accentDark")?.let { parse(it) } ?: lerp(a, Color.White, 0.35f)
        val s = field("second")?.let { parse(it) } ?: a
        val name = field("name")?.take(24)?.ifBlank { null } ?: "AI theme"
        return Palettes.make("my_" + System.currentTimeMillis().toString(36), name, description.trim().take(60).ifBlank { "Made with AI" }, "My themes", a, ad, s)
    }

    /** One theme per line: id|name|tagline|accent|accentDark|second. */
    fun saveCustom(list: List<Palette>): String = list.joinToString("\n") { p ->
        listOf(p.id, p.name.replace("|", " "), p.tagline.replace("|", " ").replace("\n", " "), hex(p.accent), hex(p.accentDark), hex(p.glowsLight[1].copy(alpha = 1f))).joinToString("|")
    }

    fun loadCustom(text: String): List<Palette> = text.lines().mapNotNull { line ->
        val f = line.split("|")
        if (f.size < 6) return@mapNotNull null
        val a = parse(f[3]) ?: return@mapNotNull null
        Palettes.make(f[0], f[1], f[2], "My themes", a, parse(f[4]) ?: a, parse(f[5]) ?: a)
    }
}
