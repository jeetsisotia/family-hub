package com.familyhub.app.core.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Light: iPhone "titanium" style (system gray, white glass, graphite ink, gold details). Dark: black and champagne gold.
val IosBlue = Color(0xFF1C1C1E)
val IosBlueDark = Color(0xFFD9B871)  // champagne gold (dark mode accent)
val IosGrayBg = Color(0xFFF2F2F7)
val Champagne = Color(0xFFC9A35B)
val IosBlack = Color(0xFF000000)

/** True when the dark glass palette is active. Read by the glass helpers. */
val LocalGlassDark = staticCompositionLocalOf { false }

// Surfaces are see-through so the soft background shows behind cards (the "glass" look).
// Dialogs and menus stay almost solid so their text is always easy to read.
private val LightColors = lightColorScheme(
    primary = IosBlue,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFF1E8D4),
    onPrimaryContainer = Color(0xFF3A2C10),
    secondary = Color(0xFF8E8E93),
    onSecondary = Color.White,
    secondaryContainer = Color(0x99F1E8D4),
    onSecondaryContainer = Color(0xFF3A2C10),
    tertiary = Color(0xFFA9802F),
    background = Color.Transparent,
    onBackground = Color(0xFF1C1C1E),
    surface = Color(0xA6FFFFFF),
    onSurface = Color(0xFF1C1C1E),
    surfaceVariant = Color(0x80FFFFFF),
    onSurfaceVariant = Color(0xFF6C6C70),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFF7F7FA), // bottom sheets: opaque, so the screen behind never shows through
    surfaceContainer = Color(0xFFF7F7FA),
    surfaceContainerHigh = Color(0xFFF9F9FB),
    surfaceContainerHighest = Color(0xA6FFFFFF),
    outline = Color(0xFFB8B8BE),
    outlineVariant = Color(0x1F3C3C43),
    error = Color(0xFFFF3B30)
)

private val DarkColors = darkColorScheme(
    primary = IosBlueDark,
    onPrimary = Color(0xFF1B1407),
    primaryContainer = Color(0xFF3A2F17),
    onPrimaryContainer = Color(0xFFF4E4BF),
    secondary = Color(0xFFA79E8E),
    onSecondary = Color(0xFF17140F),
    secondaryContainer = Color(0x66D9B871),
    onSecondaryContainer = Color(0xFFF4E4BF),
    tertiary = Color(0xFFE6C987),
    background = Color.Transparent,
    onBackground = Color(0xFFF3EEE4),
    surface = Color(0x1FFFF6E0),
    onSurface = Color(0xFFF3EEE4),
    surfaceVariant = Color(0x14FFF6E0),
    onSurfaceVariant = Color(0xFFB5AC9B),
    surfaceContainerLowest = Color(0xFF0A0908),
    surfaceContainerLow = Color(0xFF171511), // bottom sheets: opaque
    surfaceContainer = Color(0xFF171511),
    surfaceContainerHigh = Color(0xFF221F19),
    surfaceContainerHighest = Color(0x1FFFF6E0),
    outline = Color(0xFF6B6354),
    outlineVariant = Color(0x29F4E4BF),
    error = Color(0xFFFF6B5E)
)

private val base = Typography()

// Digits of equal width in titles and figures, so amounts line up and do not jump while they change.
private const val TABULAR = "tnum"

// iPhone-like type: heavier titles with slightly tighter spacing (Roboto, the phone's own free font).
// iPhone-style type: bold large titles with tight tracking, clean sans text.
private val GlassTypography = Typography(
    displaySmall = base.displaySmall.copy(fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp, fontFeatureSettings = TABULAR),
    headlineLarge = base.headlineLarge.copy(fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp, fontFeatureSettings = TABULAR),
    headlineMedium = base.headlineMedium.copy(fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp, fontFeatureSettings = TABULAR),
    headlineSmall = base.headlineSmall.copy(fontWeight = FontWeight.Bold, letterSpacing = (-0.3).sp, fontFeatureSettings = TABULAR),
    titleLarge = base.titleLarge.copy(fontWeight = FontWeight.SemiBold, letterSpacing = (-0.2).sp, fontFeatureSettings = TABULAR),
    titleMedium = base.titleMedium.copy(fontWeight = FontWeight.SemiBold, fontFeatureSettings = TABULAR),
    titleSmall = base.titleSmall.copy(fontWeight = FontWeight.SemiBold, fontFeatureSettings = TABULAR),
    bodyLarge = base.bodyLarge,
    bodyMedium = base.bodyMedium,
    bodySmall = base.bodySmall,
    labelLarge = base.labelLarge.copy(fontWeight = FontWeight.SemiBold, letterSpacing = 0.3.sp),
    labelMedium = base.labelMedium,
    labelSmall = base.labelSmall
)

private val GlassShapes = Shapes(
    extraSmall = RoundedCornerShape(10.dp),
    small = RoundedCornerShape(14.dp),
    medium = RoundedCornerShape(20.dp),
    large = RoundedCornerShape(26.dp),
    extraLarge = RoundedCornerShape(32.dp)
)

/** Light, dark or the phone's setting, chosen in Settings → Appearance (or by asking the assistant). Kept on this phone. */
object ThemeChoice {
    private const val PREFS = "family_hub_ui"
    private const val KEY = "theme"
    const val SYSTEM = "system"
    const val LIGHT = "light"
    const val DARK = "dark"
    // Follows the phone: black and gold at night, iPhone style by day (Settings → Appearance to fix one).
    val mode = androidx.compose.runtime.mutableStateOf(SYSTEM)
    private var loaded = false

    fun load(ctx: android.content.Context) {
        if (loaded) return
        loaded = true
        val p = ctx.applicationContext.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE)
        mode.value = when (p.getString(KEY, SYSTEM)) {
            LIGHT -> LIGHT
            DARK -> DARK
            else -> SYSTEM
        }
    }

    fun set(ctx: android.content.Context, value: String) {
        val v = if (value == LIGHT || value == DARK) value else SYSTEM
        loaded = true
        mode.value = v
        ctx.applicationContext.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE).edit().putString(KEY, v).apply()
    }
}

@Composable
fun themeIsDark(): Boolean {
    ThemeChoice.load(androidx.compose.ui.platform.LocalContext.current)
    val phoneDark = isSystemInDarkTheme()
    return when (ThemeChoice.mode.value) { ThemeChoice.LIGHT -> false; ThemeChoice.DARK -> true; else -> phoneDark }
}

// Reduce transparency: the same colours with solid surfaces.
private val LightSolidColors = LightColors.copy(
    surface = Color(0xFFFFFFFF),
    surfaceVariant = Color(0xFFF2F2F7),
    surfaceContainerHighest = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFF1E8D4)
)

private val DarkSolidColors = DarkColors.copy(
    surface = Color(0xFF171511),
    surfaceVariant = Color(0xFF221F19),
    surfaceContainerHighest = Color(0xFF221F19),
    secondaryContainer = Color(0xFF3A2F17)
)

/** Density factor for compact phone layouts. Critical controls can keep a physical 48 dp target. */
const val COMPACT_PHONE_SCALE = 0.92f

/** Compensate for the compact LocalDensity without making a larger accessibility scale smaller. */
@Composable
fun physicalMinTouchTarget(): androidx.compose.ui.unit.Dp {
    val platformDensity = androidx.compose.ui.platform.LocalContext.current.resources.displayMetrics.density
    val layoutDensity = androidx.compose.ui.platform.LocalDensity.current.density
    return (48f * platformDensity / layoutDensity).coerceAtLeast(48f).dp
}

@Composable
fun FamilyHubTheme(darkTheme: Boolean = themeIsDark(), content: @Composable () -> Unit) {
    val solid = solidGlassChosen()
    val ctx = androidx.compose.ui.platform.LocalContext.current
    androidx.compose.runtime.remember { Palettes.load(ctx); DesignPrefs.load(ctx); 0 }
    val pal = PageStyles.palette(PageStyles.active.value)
    androidx.compose.runtime.SideEffect { Palettes.current.value = pal; Palettes.currentDark.value = darkTheme }
    // Status and navigation bar icons follow the app's appearance, not the phone's: dark icons on the light
    // theme, light icons on the dark theme, so signal, time and battery are always readable.
    val view = androidx.compose.ui.platform.LocalView.current
    if (!view.isInEditMode) androidx.compose.runtime.SideEffect {
        var c: android.content.Context? = view.context
        while (c is android.content.ContextWrapper && c !is android.app.Activity) c = c.baseContext
        (c as? android.app.Activity)?.window?.let { window ->
            androidx.core.view.WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = !darkTheme
                isAppearanceLightNavigationBars = !darkTheme
            }
        }
    }
    val d = androidx.compose.ui.platform.LocalDensity.current
    // Phones (narrower than 420 dp): everything one step smaller, so Home fits without feeling oversized
    // (owner, 4 Dec 2026). 48 dp touch targets stay at 44 dp or more. Text size in Settings still applies.
    val widthDp = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp
    val compact = if (widthDp in 1 until 420) COMPACT_PHONE_SCALE else 1f
    val scaled = androidx.compose.ui.unit.Density(d.density * compact, d.fontScale * Palettes.textScale.value)
    CompositionLocalProvider(LocalGlassDark provides darkTheme, LocalSolidGlass provides solid, androidx.compose.ui.platform.LocalDensity provides scaled) {
        MaterialTheme(
            colorScheme = Palettes.apply(when {
                darkTheme && solid -> DarkSolidColors
                darkTheme -> DarkColors
                solid -> LightSolidColors
                else -> LightColors
            }, pal, darkTheme),
            typography = GlassTypography,
            shapes = DesignPrefs.corner.floatValue.let { k -> Shapes(
                extraSmall = RoundedCornerShape((10f * k).dp), small = RoundedCornerShape((14f * k).dp), medium = RoundedCornerShape((20f * k).dp),
                large = RoundedCornerShape((26f * k).dp), extraLarge = RoundedCornerShape((32f * k).dp)) }
        ) {
            // Text and icons without their own colour follow the theme (white in dark mode). Without this they
            // default to black, which is unreadable on the dark background.
            // Every tappable card, tile and row ticks when tapped (Settings: Haptic feedback).
            val haptic = androidx.compose.runtime.remember { HapticIndication(androidx.compose.material3.ripple()) }
            CompositionLocalProvider(androidx.compose.material3.LocalContentColor provides MaterialTheme.colorScheme.onBackground,
                androidx.compose.foundation.LocalIndication provides haptic) {
                Box(modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
                    content()
                }
            }
        }
    }
}
