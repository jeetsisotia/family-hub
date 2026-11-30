package com.familyhub.app.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.DesignPrefs
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassPrefs
import com.familyhub.app.core.theme.Haptics
import com.familyhub.app.core.theme.Palettes
import com.familyhub.app.core.theme.SegmentedControl
import com.familyhub.app.core.theme.tileBrush
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar

/**
 * How the app looks and feels, apart from colours (those are in Themes): glass or solid, icon style, corners,
 * the moving background, text size and haptics. Every change shows at once in the preview.
 */
@Composable
fun AppDesignScreen(env: AppEnv) {
    val ctx = LocalContext.current
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("App design", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            item {
                // Live preview: a card, a row of app icons and a button in the current design.
                GlassCard {
                    Column(Modifier.padding(16.dp)) {
                        Text("Preview", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            listOf(Icons.Outlined.AccountBalanceWallet, Icons.Outlined.FavoriteBorder, Icons.Outlined.CalendarMonth, Icons.Outlined.Groups, Icons.Outlined.AutoAwesome)
                                .forEachIndexed { i, ic ->
                                    Box(Modifier.size(46.dp).clip(RoundedCornerShape((14f * DesignPrefs.corner.floatValue).dp)).background(tileBrush(i)),
                                        contentAlignment = Alignment.Center) { Icon(ic, null, tint = Color.White) }
                                }
                        }
                        Button(onClick = { Haptics.success(ctx) }, modifier = Modifier.padding(top = 12.dp)) { Text("Tap to feel it") }
                    }
                }
            }
            item {
                Section("Look", "Glass lets the softly coloured background show through. Solid is plainer and easier to read.") {
                    SegmentedControl(listOf("Glass", "Solid"), if (GlassPrefs.reduceTransparency.value) "Solid" else "Glass",
                        { GlassPrefs.setReduceTransparency(ctx, it == "Solid") })
                    SwitchLine("Moving background", "The soft light behind every screen drifts slowly", DesignPrefs.motion.value) { DesignPrefs.setMotion(ctx, it) }
                }
            }
            item {
                val styles = listOf(DesignPrefs.ICONS_THEME to "Theme colours", DesignPrefs.ICONS_COLOUR to "Colourful", DesignPrefs.ICONS_MONO to "One colour")
                Section("App icons", "Theme colours blend each icon with your theme. Colourful keeps them bright, like iPhone. One colour uses only the theme colour.") {
                    SegmentedControl(styles.map { it.second }, styles.firstOrNull { it.first == DesignPrefs.iconStyle.value }?.second ?: styles[0].second,
                        { p -> DesignPrefs.setIconStyle(ctx, styles.first { it.second == p }.first) })
                }
            }
            item {
                val corners = listOf(0.55f to "Sharp", 1f to "Rounded", 1.35f to "Extra round")
                Section("Corners", "How round cards, buttons and icons are.") {
                    SegmentedControl(corners.map { it.second }, corners.minByOrNull { kotlin.math.abs(it.first - DesignPrefs.corner.floatValue) }!!.second,
                        { p -> DesignPrefs.setCorner(ctx, corners.first { it.second == p }.first) })
                }
            }
            item {
                val sizes = listOf(1f to "Standard", 1.15f to "Large", 1.3f to "Extra large")
                Section("Text size", "On top of your phone's own text size.") {
                    SegmentedControl(sizes.map { it.second }, sizes.minByOrNull { kotlin.math.abs(it.first - Palettes.textScale.value) }!!.second,
                        { p -> Palettes.setTextScale(ctx, sizes.first { it.second == p }.first) })
                }
            }
            item {
                var hap by remember { mutableStateOf(Haptics.enabled(ctx)) }
                Section("Haptic feedback", null) {
                    SwitchLine("Vibrate on taps", "A short tick on every tap, a double tap when something finishes, a firmer buzz when the app needs you", hap) {
                        hap = it; Haptics.setEnabled(ctx, it); if (it) Haptics.success(ctx)
                    }
                    var welcome by remember { mutableStateOf(ctx.getSharedPreferences("family_hub_ui", android.content.Context.MODE_PRIVATE).getBoolean("welcome_haptics", true)) }
                    SwitchLine("Vibrate with the opening animation", "A long pulse as the circuit lights and a strong one when the S appears, once when the app starts", welcome && hap) {
                        welcome = it; Haptics.setWelcomeEnabled(ctx, it); if (it && hap) Haptics.welcomeReveal(ctx)
                    }
                    var sound by remember { mutableStateOf(com.familyhub.app.core.theme.WelcomeSound.enabled(ctx)) }
                    SwitchLine("Welcome voice and music", "Soft music and \"Welcome to Sarah AI\" in a female voice when the app opens (silent when the phone is on silent)", sound) {
                        sound = it; com.familyhub.app.core.theme.WelcomeSound.setEnabled(ctx, it)
                        if (it) { com.familyhub.app.core.theme.WelcomeSound.start(ctx, force = true); com.familyhub.app.core.theme.WelcomeSound.speak() }
                    }
                }
            }
            item {
                TextButton(onClick = { env.navigate("themes") }) { Text("Colours and themes: Themes ›") }
                TextButton(onClick = { DesignPrefs.reset(ctx); GlassPrefs.setReduceTransparency(ctx, false); Palettes.setTextScale(ctx, 1f) }) { Text("Reset app design") }
            }
        }
    }
}

@Composable
private fun Section(title: String, note: String?, content: @Composable ColumnScope.() -> Unit) {
    Column {
        Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
        if (note != null) Text(note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(8.dp))
        content()
    }
}

@Composable
private fun SwitchLine(title: String, note: String, on: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            Text(note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(on, onChange)
    }
}
