package com.familyhub.app.core.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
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

// ALZÉRA "Noir & Champagne": warm ivory or onyx backgrounds, midnight ink and champagne-gold accents.
// (The old names are kept so every screen picks up the new palette.)
val IosBlue = Color(0xFF1F2A48)      // midnight ink
val IosBlueDark = Color(0xFFD9B871)  // champagne gold
val IosGrayBg = Color(0xFFF6F2EA)    // ivory
val Champagne = Color(0xFFC9A35B)
val IosBlack = Color(0xFF000000)

/** True when the dark glass palette is active. Read by the glass helpers. */
val LocalGlassDark = staticCompositionLocalOf { false }

// Surfaces are see-through so the soft background shows behind cards (the "glass" look).
// Dialogs and menus stay almost solid so their text is always easy to read.
private val LightColors = lightColorScheme(
    primary = IosBlue,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFEFE5CF),
    onPrimaryContainer = Color(0xFF3A2C10),
    secondary = Color(0xFF8C8272),
    onSecondary = Color.White,
    secondaryContainer = Color(0xB3EFE5CF),
    onSecondaryContainer = Color(0xFF3A2C10),
    tertiary = Color(0xFFA9802F),
    background = Color.Transparent,
    onBackground = Color(0xFF17140F),
    surface = Color(0xB3FFFDF8),
    onSurface = Color(0xFF17140F),
    surfaceVariant = Color(0x8CFFFBF2),
    onSurfaceVariant = Color(0xFF6F6657),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFFBF8F2), // bottom sheets: opaque, so the screen behind never shows through
    surfaceContainer = Color(0xFFFBF8F2),
    surfaceContainerHigh = Color(0xFFFDFBF7),
    surfaceContainerHighest = Color(0xB3FFFDF8),
    outline = Color(0xFFCDBFA6),
    outlineVariant = Color(0x245A4524),
    error = Color(0xFFC4372C)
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
    // Black and gold by default; Light or the phone's setting can be chosen in Settings → Appearance.
    val mode = androidx.compose.runtime.mutableStateOf(DARK)
    private var loaded = false

    fun load(ctx: android.content.Context) {
        if (loaded) return
        loaded = true
        mode.value = ctx.applicationContext.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE).getString(KEY, DARK) ?: DARK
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
    return when (ThemeChoice.mode.value) {
        ThemeChoice.LIGHT -> false
        ThemeChoice.DARK -> true
        else -> isSystemInDarkTheme()
    }
}

// Reduce transparency: the same colours with solid surfaces.
private val LightSolidColors = LightColors.copy(
    surface = Color(0xFFFFFDF8),
    surfaceVariant = Color(0xFFF6F2EA),
    surfaceContainerHighest = Color(0xFFFFFDF8),
    secondaryContainer = Color(0xFFEFE5CF)
)

private val DarkSolidColors = DarkColors.copy(
    surface = Color(0xFF171511),
    surfaceVariant = Color(0xFF221F19),
    surfaceContainerHighest = Color(0xFF221F19),
    secondaryContainer = Color(0xFF3A2F17)
)

@Composable
fun FamilyHubTheme(darkTheme: Boolean = themeIsDark(), content: @Composable () -> Unit) {
    val solid = solidGlassChosen()
    CompositionLocalProvider(LocalGlassDark provides darkTheme, LocalSolidGlass provides solid) {
        MaterialTheme(
            colorScheme = when {
                darkTheme && solid -> DarkSolidColors
                darkTheme -> DarkColors
                solid -> LightSolidColors
                else -> LightColors
            },
            typography = GlassTypography,
            shapes = GlassShapes
        ) {
            // Text and icons without their own colour follow the theme (white in dark mode). Without this they
            // default to black, which is unreadable on the dark background.
            CompositionLocalProvider(androidx.compose.material3.LocalContentColor provides MaterialTheme.colorScheme.onBackground) {
                // The softly moving background sits behind every screen.
                Box(modifier = Modifier.fillMaxSize()) {
                    AuroraBackground()
                    content()
                }
            }
        }
    }
}
