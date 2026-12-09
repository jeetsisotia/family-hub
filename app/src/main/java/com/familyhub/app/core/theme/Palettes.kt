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
    val edge: Color,
    /** Where it's listed: Luxury, iPhone style, Android style, Nature, Bold or My themes. */
    val group: String = "Luxury"
)

object Palettes {
    private fun c(v: Long) = Color(v)
    private val BUILT_IN = listOf(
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
    /**
     * A full theme from two colours: the light-mode accent and the dark-mode accent. Backgrounds, glows and edges
     * are worked out from them, so every theme looks finished in both modes.
     */
    fun make(id: String, name: String, tagline: String, group: String, accent: Color, accentDark: Color,
             second: Color = accent, edge: Color? = null, darkBase: Color? = null, lightBase: Color? = null): Palette {
        val lb = lightBase ?: lerp(Color.White, accent, 0.035f)
        val db = darkBase ?: lerp(Color(0xFF050505), accentDark, 0.08f)
        return Palette(id, name, tagline, accent, accentDark,
            listOf(lb, lerp(lb, accent, 0.07f)), listOf(db, lerp(db, Color.Black, 0.7f)),
            listOf(accent.copy(alpha = 0.26f), second.copy(alpha = 0.20f), lerp(accent, Color.White, 0.6f).copy(alpha = 0.22f)),
            listOf(accentDark.copy(alpha = 0.28f), second.copy(alpha = 0.18f), accentDark.copy(alpha = 0.12f)),
            edge ?: lerp(accentDark, Color.White, 0.25f), group)
    }

    private val MORE = listOf(
        // iPhone style: system colours and the finishes of recent iPhones, with Liquid-Glass-like clear cards.
        make("liquidglass", "Liquid Glass", "Clear glass over a soft sky, iOS style", "iPhone style", c(0xFF2A6FDB), c(0xFF64A8FF), c(0xFFB9D7FF), c(0xFFFFFFFF)),
        make("glassclear", "Clear Glass", "See-through glass, silver light", "iPhone style", c(0xFF5E6B7A), c(0xFFDDE6F0), c(0xFFE9EEF5), c(0xFFFFFFFF)),
        make("glasstint", "Tinted Glass", "Smoky tinted glass with amber", "iPhone style", c(0xFF8A5A1F), c(0xFFF0B45A), c(0xFF6B7A8A)),
        make("spaceblack", "Space Black", "Deep black with steel", "iPhone style", c(0xFF2C2C2E), c(0xFFAEAEB2), c(0xFF636366), c(0xFF8E8E93)),
        make("naturaltitanium", "Natural Titanium", "Brushed natural metal", "iPhone style", c(0xFF6E6658), c(0xFFCFC6B4), c(0xFFB8AE9C)),
        make("deserttitanium", "Desert Titanium", "Warm sand-gold metal", "iPhone style", c(0xFF8C6A4A), c(0xFFE0BE96), c(0xFFD7B48C)),
        make("cosmicorange", "Cosmic Orange", "Bold orange on graphite", "iPhone style", c(0xFFD9541E), c(0xFFFF8A4C), c(0xFFFFB37A)),
        make("deepblue", "Deep Blue", "Inky navy, soft silver", "iPhone style", c(0xFF1F3B63), c(0xFF7FA6D9), c(0xFF9FB4CF)),
        make("sierrablue", "Sierra Blue", "Pale mountain blue", "iPhone style", c(0xFF3E6A8F), c(0xFF9CC3E6), c(0xFFCFE2F3)),
        make("alpinegreen", "Alpine Green", "Forest green, frosted", "iPhone style", c(0xFF2F4F3E), c(0xFF8FBF9F), c(0xFFB9D3C1)),
        make("deeppurple", "Deep Purple", "Dusky purple, lilac light", "iPhone style", c(0xFF4B3B60), c(0xFFB7A3D6), c(0xFFD8CCE8)),
        make("starlight", "Starlight", "Warm white and soft gold", "iPhone style", c(0xFF8A7356), c(0xFFEADCC3), c(0xFFF3E9D8)),
        make("midnight", "Midnight", "Blue-black night", "iPhone style", c(0xFF1C2333), c(0xFF8E9BB5), c(0xFF3A4660)),
        make("iospink", "Blush", "Soft pink like the pink iPhone", "iPhone style", c(0xFFC2577A), c(0xFFF4A9C0), c(0xFFFBD9E3)),
        make("iosteal", "Teal", "Fresh teal with mint", "iPhone style", c(0xFF0F7C80), c(0xFF5FD4D4), c(0xFFA7E8E4)),
        make("ultramarine", "Ultramarine", "Vivid blue-violet", "iPhone style", c(0xFF3A3FCF), c(0xFF8E92FF), c(0xFFC5C7FF)),
        // Android style: Material You-like tonal colours and the looks of popular Android phones.
        make("materiallilac", "Material Lilac", "Android's tonal purple", "Android style", c(0xFF6750A4), c(0xFFD0BCFF), c(0xFFE8DEF8)),
        make("materialmint", "Material Mint", "Tonal green, calm and soft", "Android style", c(0xFF386A20), c(0xFF9DD67F), c(0xFFD8E7CB)),
        make("materialcoral", "Material Coral", "Warm tonal coral", "Android style", c(0xFF9C4146), c(0xFFFFB3B0), c(0xFFFFDAD8)),
        make("pixelsky", "Pixel Sky", "Clear sky tones", "Android style", c(0xFF00639B), c(0xFF94CCFF), c(0xFFCDE5FF)),
        make("pixelsage", "Pixel Sage", "Muted sage and stone", "Android style", c(0xFF4C6356), c(0xFFB3CCBD), c(0xFFCFE9D8)),
        make("pixelpeach", "Pixel Peach", "Peach and cream", "Android style", c(0xFF8E4D2F), c(0xFFFFB693), c(0xFFFFDBCC)),
        make("oxygenred", "Oxygen Red", "Signature red on black, like OnePlus", "Android style", c(0xFFD7002A), c(0xFFFF5A6E), c(0xFF2B2B2B), darkBase = c(0xFF0B0B0B)),
        make("nordice", "Nord Ice", "Icy blue-grey, Nordic calm", "Android style", c(0xFF4C6A86), c(0xFFA8C4DD), c(0xFFDDE8F1)),
        make("sandstone", "Sandstone", "Matte sandstone black", "Android style", c(0xFF5A544C), c(0xFFC9BFB0), c(0xFF8C8377), darkBase = c(0xFF0D0C0B)),
        make("galaxylavender", "Lavender Phone", "Soft lavender, rounded and friendly", "Android style", c(0xFF6B5BA8), c(0xFFC7BBF2), c(0xFFE6E0FA)),
        make("nothingmono", "Mono Dot", "Black and white with a red dot", "Android style", c(0xFF111111), c(0xFFF2F2F2), c(0xFFD71921), c(0xFFD71921), darkBase = c(0xFF000000), lightBase = c(0xFFF7F7F7)),
        make("pixelobsidian", "Obsidian", "Pure dark, Android's deepest black", "Android style", c(0xFF2B2D31), c(0xFFC4C7CE), c(0xFF5C6068), darkBase = c(0xFF000000)),
        // More luxury.
        make("champagne", "Champagne", "Sparkling champagne and pearl", "Luxury", c(0xFF9C7A3C), c(0xFFF1D79A), c(0xFFF7E8C6)),
        make("imperialgold", "Imperial Gold", "Rich gold on onyx", "Luxury", c(0xFF8C6A12), c(0xFFFFCF4A), c(0xFFB8860B), darkBase = c(0xFF070605)),
        make("blackdiamond", "Black Diamond", "Black with diamond-white light", "Luxury", c(0xFF1A1A1F), c(0xFFF4F6FF), c(0xFFB9C3D6), c(0xFFFFFFFF), darkBase = c(0xFF020203)),
        make("bordeaux", "Bordeaux", "Deep wine and brass", "Luxury", c(0xFF6E1E2B), c(0xFFE0919C), c(0xFFC9A35B), c(0xFFC9A35B)),
        make("ivorymarble", "Ivory Marble", "White marble with grey veins", "Luxury", c(0xFF5F5A52), c(0xFFE8E2D6), c(0xFFBDB6A8), lightBase = c(0xFFFCFBF8)),
        make("jade", "Imperial Jade", "Jade green and gold", "Luxury", c(0xFF1C6E5A), c(0xFF6FD1B0), c(0xFFC9A35B), c(0xFFC9A35B)),
        make("copper", "Copper", "Polished copper on charcoal", "Luxury", c(0xFF9A4F2A), c(0xFFF0A06A), c(0xFF5A3A2A)),
        make("monaco", "Monaco Blue", "Riviera blue with white gold", "Luxury", c(0xFF143C7A), c(0xFF8FB5F0), c(0xFFE8DCC0), c(0xFFE8DCC0)),
        make("onyxplatinum", "Onyx Platinum", "Onyx black and platinum", "Luxury", c(0xFF2A2A2E), c(0xFFE5E4E2), c(0xFF9A9AA0), c(0xFFE5E4E2), darkBase = c(0xFF040404)),
        make("emeraldnight", "Emerald Night", "Emerald velvet at night", "Luxury", c(0xFF0E5A43), c(0xFF4FD1A1), c(0xFF0B3D2E), darkBase = c(0xFF020906)),
        make("rosequartz", "Rose Quartz", "Pale pink crystal", "Luxury", c(0xFF9A5A6E), c(0xFFF2B8C6), c(0xFFF8DDE5)),
        // Nature and bold.
        make("aurora", "Aurora", "Northern lights green and violet", "Nature", c(0xFF1E7F6A), c(0xFF5EF2C2), c(0xFF7A5CFF)),
        make("sunset", "Sunset", "Orange to magenta dusk", "Nature", c(0xFFC2410C), c(0xFFFF8C5A), c(0xFFDB2777)),
        make("matcha", "Matcha", "Matcha green and cream", "Nature", c(0xFF5B7A2E), c(0xFFB8D98A), c(0xFFEFE6C8)),
        make("lavenderhaze", "Lavender Haze", "Dreamy lavender mist", "Nature", c(0xFF6D5BA8), c(0xFFC8B8FF), c(0xFFF3D9F2)),
        make("coffee", "Coffee", "Espresso, latte and cream", "Nature", c(0xFF6B4226), c(0xFFD6A77A), c(0xFFEADBC8)),
        make("arctic", "Arctic", "White ice and glacier blue", "Nature", c(0xFF2E6F8E), c(0xFFA9DDF3), c(0xFFE6F6FD), lightBase = c(0xFFF7FCFF)),
        make("forest", "Forest", "Pine and moss", "Nature", c(0xFF2D5A27), c(0xFF8BC47A), c(0xFF6B8F4E)),
        make("ocean2", "Deep Sea", "Abyss blue with bioluminescent cyan", "Nature", c(0xFF0B4F6C), c(0xFF3FE0D0), c(0xFF0A2540), darkBase = c(0xFF01070C)),
        make("neon", "Neon Night", "Electric pink and cyan on black", "Bold", c(0xFFC0127A), c(0xFFFF4FD8), c(0xFF00E5FF), darkBase = c(0xFF030008)),
        make("cyber", "Cyber Lime", "Lime on carbon", "Bold", c(0xFF4D7C0F), c(0xFFC6FF3D), c(0xFF1F2A10), darkBase = c(0xFF040602)),
        make("crimson", "Crimson", "Bold racing red", "Bold", c(0xFFB3122E), c(0xFFFF5C6C), c(0xFF5A0A16)),
        make("graphite", "Graphite", "Neutral graphite, nothing else", "Bold", c(0xFF3C3F44), c(0xFFB9BDC4), c(0xFF6B7078))
    )

    private fun groupOf(id: String) = when (id) {
        "titanium", "classic", "platinum", "pearl" -> "iPhone style"
        "emerald", "ocean", "peacock", "sakura", "desert" -> "Nature"
        else -> "Luxury"
    }

    /** Themes you made (by describing them, with or without AI). */
    val custom = mutableStateOf<List<Palette>>(emptyList())
    /** Every theme: built-in first, then yours. */
    private val BASE: List<Palette> by lazy { BUILT_IN.map { it.copy(group = groupOf(it.id)) } + MORE }
    val ALL: List<Palette> get() = BASE + custom.value
    val GROUPS = listOf("My themes", "Luxury", "iPhone style", "Android style", "Nature", "Bold")

    fun byId(id: String) = ALL.firstOrNull { it.id == id } ?: ALL[0]

    /** The theme for light mode and the theme for dark mode are chosen separately. */
    val light = mutableStateOf(ALL[0])
    val dark = mutableStateOf(ALL[0])
    /** The theme for the mode on screen now (set by FamilyHubTheme). */
    val current = mutableStateOf(ALL[0])
    /** Whether the screen is in dark mode now (set with [current]). */
    val currentDark = mutableStateOf(false)
    /** The accent of the theme on screen now. */
    fun accentNow(): Color = if (currentDark.value) current.value.accentDark else current.value.accent
    /**
     * A fixed colour (a category, an icon tile) moved towards the chosen theme, so every page and icon follows the
     * theme while categories stay told apart.
     */
    fun themed(c: Color, amount: Float = 0.5f): Color = blendHue(c, accentNow(), DesignPrefs.tint(amount))

    /**
     * Moves [from] towards [to] around the colour wheel (the short way) instead of straight through grey, so a green
     * tile in a ruby theme turns rose rather than muddy brown. Grey accents (Platinum, Graphite) just desaturate.
     */
    fun blendHue(from: Color, to: Color, t: Float): Color {
        fun hsv(c: Color): FloatArray { val a = FloatArray(3); android.graphics.Color.RGBToHSV((c.red * 255).toInt(), (c.green * 255).toInt(), (c.blue * 255).toInt(), a); return a }
        val f = hsv(from); val g = hsv(to)
        val tt = t.coerceIn(0f, 1f)
        val hue = if (g[1] < 0.12f) f[0] else {
            var d = g[0] - f[0]
            if (d > 180f) d -= 360f
            if (d < -180f) d += 360f
            ((f[0] + d * tt) % 360f + 360f) % 360f
        }
        val sat = f[1] + (g[1] - f[1]) * tt
        val v = f[2] + (g[2] - f[2]) * tt * 0.6f
        return Color.hsv(hue, sat.coerceIn(0f, 1f), v.coerceIn(0.18f, 1f), from.alpha)
    }
    /** Text size for easier reading: 1.0 standard, 1.15 large, 1.3 extra large (on top of the phone's own setting). */
    val textScale = mutableStateOf(1f)
    private fun p(c: Context) = c.applicationContext.getSharedPreferences("family_hub_ui", Context.MODE_PRIVATE)
    fun load(c: Context) {
        custom.value = ThemeGen.loadCustom(p(c).getString("custom_palettes", "") ?: "")
        val old = p(c).getString("palette", "titanium") ?: "titanium"
        light.value = byId(p(c).getString("palette_light", old) ?: old)
        dark.value = byId(p(c).getString("palette_dark", old) ?: old)
        textScale.value = p(c).getFloat("text_scale", 1f)
    }
    fun setFor(c: Context, darkMode: Boolean, id: String) {
        p(c).edit().putString(if (darkMode) "palette_dark" else "palette_light", id).apply()
        if (darkMode) dark.value = byId(id) else light.value = byId(id)
    }
    /** Saves a theme you made and uses it for light or dark mode. */
    fun addCustom(c: Context, pal: Palette, forDark: Boolean) {
        custom.value = custom.value.filter { it.id != pal.id } + pal
        p(c).edit().putString("custom_palettes", ThemeGen.saveCustom(custom.value)).apply()
        setFor(c, forDark, pal.id)
    }
    fun removeCustom(c: Context, id: String) {
        custom.value = custom.value.filter { it.id != id }
        p(c).edit().putString("custom_palettes", ThemeGen.saveCustom(custom.value)).apply()
        if (light.value.id == id) setFor(c, false, "titanium")
        if (dark.value.id == id) setFor(c, true, "titanium")
    }
    fun setTextScale(c: Context, s: Float) { p(c).edit().putFloat("text_scale", s).apply(); textScale.value = s }
    fun set(c: Context, id: String) { setFor(c, false, id); setFor(c, true, id) }

    /** The scheme for this theme, built on the app's base light or dark scheme. */
    fun apply(base: ColorScheme, pal: Palette, dark: Boolean): ColorScheme {
        val a = if (dark) pal.accentDark else pal.accent
        val onA = if (a.luminance() > 0.45f) Color(0xFF16130C) else Color.White
        return base.copy(
            background = if (dark) pal.baseDark.first() else pal.baseLight.first(),
            primary = a, onPrimary = onA,
            primaryContainer = if (dark) lerp(a, Color.Black, 0.68f) else lerp(a, Color.White, 0.84f),
            onPrimaryContainer = if (dark) lerp(a, Color.White, 0.72f) else lerp(a, Color.Black, 0.62f),
            secondaryContainer = (if (dark) lerp(a, Color.Black, 0.55f) else lerp(a, Color.White, 0.80f)).copy(alpha = if (dark) 0.5f else 0.75f),
            onSecondaryContainer = if (dark) lerp(a, Color.White, 0.72f) else lerp(a, Color.Black, 0.62f),
            tertiary = pal.edge
        )
    }
}
