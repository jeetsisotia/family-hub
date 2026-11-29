package com.familyhub.app.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.Palette
import com.familyhub.app.core.theme.Palettes
import com.familyhub.app.core.theme.ThemeChoice
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar

/** Ten themes with a live mini preview; light or dark follows Appearance. The choice applies at once. */
@Composable
fun ThemesScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val chosenLight = Palettes.light.value
    val chosenDark = Palettes.dark.value
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Themes", env.onBack)
        LazyVerticalGrid(GridCells.Fixed(2), contentPadding = PaddingValues(16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item(span = { GridItemSpan(2) }) {
                Column {
                    Text("Appearance", style = MaterialTheme.typography.labelLarge)
                    Spacer(Modifier.height(6.dp))
                    val labels = listOf(ThemeChoice.SYSTEM to "Automatic", ThemeChoice.LIGHT to "Light", ThemeChoice.DARK to "Dark")
                    com.familyhub.app.core.theme.SegmentedControl(options = labels.map { it.second },
                        selected = labels.firstOrNull { it.first == ThemeChoice.mode.value }?.second ?: "Automatic",
                        onSelect = { p -> ThemeChoice.set(ctx, labels.first { it.second == p }.first) })
                    Spacer(Modifier.height(12.dp))
                    Text("Text size", style = MaterialTheme.typography.labelLarge)
                    Spacer(Modifier.height(6.dp))
                    val sizes = listOf(1f to "Standard", 1.15f to "Large", 1.3f to "Extra large")
                    com.familyhub.app.core.theme.SegmentedControl(options = sizes.map { it.second },
                        selected = sizes.minByOrNull { kotlin.math.abs(it.first - Palettes.textScale.value) }!!.second,
                        onSelect = { p -> Palettes.setTextScale(ctx, sizes.first { it.second == p }.first) })
                    Spacer(Modifier.height(8.dp))
                    var hap by remember { mutableStateOf(com.familyhub.app.core.theme.Haptics.enabled(ctx)) }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("Haptic feedback", style = MaterialTheme.typography.labelLarge)
                            Text("A gentle buzz when the app opens, finishes something or needs you", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Switch(hap, { hap = it; com.familyhub.app.core.theme.Haptics.setEnabled(ctx, it); if (it) com.familyhub.app.core.theme.Haptics.success(ctx) })
                    }
                    var brief by remember { mutableStateOf(com.familyhub.app.work.MorningBriefWorker.enabled(ctx)) }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("Morning brief", style = MaterialTheme.typography.labelLarge)
                            Text("A 7:30 notification with the weather and your day", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Switch(brief, { brief = it; com.familyhub.app.work.MorningBriefWorker.setEnabled(ctx, it) })
                    }
                }
            }
            item(span = { GridItemSpan(2) }) { Header("Dark mode theme", "Used when your phone or the app is in dark mode") }
            items(Palettes.ALL, key = { "d_" + it.id }) { p -> ThemeTile(p, true, p.id == chosenDark.id) { Palettes.setFor(ctx, true, p.id) } }
            item(span = { GridItemSpan(2) }) { Header("Light mode theme", "Used in light mode") }
            items(Palettes.ALL, key = { "l_" + it.id }) { p -> ThemeTile(p, false, p.id == chosenLight.id) { Palettes.setFor(ctx, false, p.id) } }
        }
    }
}

@Composable
private fun Header(t: String, sub: String) = Column(Modifier.padding(top = 10.dp)) {
    Text(t, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
    Text(sub, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun ThemeTile(p: Palette, dark: Boolean, selected: Boolean, onPick: () -> Unit) {
    val accent = if (dark) p.accentDark else p.accent
    val bg = if (dark) p.baseDark else p.baseLight
    val card = if (dark) Color(0x22FFFFFF) else Color(0xE6FFFFFF)
    val text = if (dark) Color(0xFFF3EEE4) else Color(0xFF17140F)
    Column(Modifier.clip(RoundedCornerShape(22.dp))
        .border(if (selected) 2.dp else 0.5.dp, if (selected) accent else MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(22.dp))
        .clickable(onClick = onPick)) {
        // A mini phone screen in this theme.
        Box(Modifier.fillMaxWidth().height(150.dp).background(Brush.verticalGradient(bg))) {
            Box(Modifier.size(120.dp).align(Alignment.TopEnd).background(Brush.radialGradient(listOf((if (dark) p.glowsDark else p.glowsLight)[0], Color.Transparent))))
            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                Text("Good evening", color = text.copy(alpha = 0.6f), style = MaterialTheme.typography.labelSmall)
                Box(Modifier.fillMaxWidth(0.55f).height(10.dp).clip(RoundedCornerShape(5.dp)).background(text.copy(alpha = 0.85f)))
                Box(Modifier.fillMaxWidth().height(34.dp).clip(RoundedCornerShape(12.dp)).background(card)
                    .border(0.5.dp, p.edge.copy(alpha = if (dark) 0.45f else 0.25f), RoundedCornerShape(12.dp)))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    repeat(3) { Box(Modifier.size(22.dp).clip(CircleShape).background(card).border(0.5.dp, p.edge.copy(alpha = 0.4f), CircleShape)) }
                    Spacer(Modifier.weight(1f))
                    Box(Modifier.height(22.dp).width(44.dp).clip(RoundedCornerShape(11.dp)).background(accent))
                }
            }
        }
        Row(Modifier.fillMaxWidth().background(if (dark) Color(0xFF15130F) else Color(0xFFFFFFFF)).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(p.name, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium, color = text)
                Text(p.tagline, style = MaterialTheme.typography.labelSmall, color = text.copy(alpha = 0.65f), maxLines = 2)
            }
            if (selected) Icon(Icons.Outlined.CheckCircle, "Selected", tint = accent)
        }
    }
}
