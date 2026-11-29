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
import androidx.compose.material.icons.outlined.Delete
import kotlinx.coroutines.launch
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

/**
 * Colour themes only (App design has the rest): pick a theme for dark mode and one for light mode, browse by style,
 * or describe one and let the app (or a free AI) make it.
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun ThemesScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val chosenLight = Palettes.light.value
    val chosenDark = Palettes.dark.value
    val nowDark = com.familyhub.app.core.theme.LocalGlassDark.current
    var forDark by remember { mutableStateOf(nowDark) }
    var group by remember { mutableStateOf("All") }
    var describe by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val all = Palettes.ALL
    val shown = if (group == "All") all else all.filter { it.group == group }
    fun make(useAi: Boolean) {
        val text = describe.trim()
        if (text.isBlank()) { note = "Describe the look first, for example: warm midnight with gold."; return }
        busy = true; note = ""
        scope.launch {
            var pal: com.familyhub.app.core.theme.Palette? = null
            if (useAi) {
                pal = runCatching {
                    val req = com.familyhub.app.core.ai.GeminiClient.ChatRequest(
                        system = "You design colour themes for a luxury phone app. Reply with JSON only.",
                        messages = listOf(com.familyhub.app.core.ai.GeminiClient.Msg(true, listOf(com.familyhub.app.core.ai.GeminiClient.Part(text = com.familyhub.app.core.theme.ThemeGen.aiPrompt(text, forDark))))),
                        json = true, temperature = 0.7)
                    com.familyhub.app.core.theme.ThemeGen.fromAi(com.familyhub.app.core.ai.AiRouter.chatStream(ctx, req) {}.text, text)
                }.getOrNull()
                if (pal == null) note = "The AI didn't answer, so the theme was made from your colour words instead."
            }
            val made = pal ?: com.familyhub.app.core.theme.ThemeGen.local(text, forDark)
            Palettes.addCustom(ctx, made, forDark)
            com.familyhub.app.core.theme.Haptics.success(ctx)
            if (note.isBlank()) note = "\"${made.name}\" is now your ${if (forDark) "dark" else "light"} mode theme. It's saved under My themes."
            group = "My themes"; busy = false
        }
    }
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
                    Spacer(Modifier.height(14.dp))
                    Text("Choose the theme for", style = MaterialTheme.typography.labelLarge)
                    Spacer(Modifier.height(6.dp))
                    com.familyhub.app.core.theme.SegmentedControl(options = listOf("Dark mode", "Light mode"),
                        selected = if (forDark) "Dark mode" else "Light mode", onSelect = { forDark = it == "Dark mode" })
                    Text("Now: ${chosenDark.name} in dark mode · ${chosenLight.name} in light mode", style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp))
                    Text("App design: glass, icons, corners, text size ›", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp).clip(RoundedCornerShape(8.dp)).clickable { env.navigate("app_design") }.padding(vertical = 6.dp))
                }
            }
            item(span = { GridItemSpan(2) }) {
                com.familyhub.app.core.theme.GlassCard {
                    Column(Modifier.padding(14.dp)) {
                        Text("Make your own ${if (forDark) "dark" else "light"} mode theme", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                        Text("Describe it, like \"midnight blue with rose gold\" or \"calm sage and cream\".", style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                        OutlinedTextField(describe, { describe = it }, Modifier.fillMaxWidth().padding(top = 8.dp), singleLine = true,
                            placeholder = { Text("Describe a look") }, shape = RoundedCornerShape(14.dp))
                        Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Button(onClick = { make(true) }, enabled = !busy, modifier = Modifier.weight(1f)) { Text(if (busy) "Making…" else "Make with AI", maxLines = 1) }
                            OutlinedButton(onClick = { make(false) }, enabled = !busy, modifier = Modifier.weight(1f)) { Text("Without AI", maxLines = 1) }
                        }
                        Text("With AI uses your free AI provider, if one is connected. Without AI works from the colour words, offline.", style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp))
                        if (note.isNotBlank()) Text(note, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp))
                    }
                }
            }
            item(span = { GridItemSpan(2) }) {
                androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    val groups = listOf("All") + Palettes.GROUPS.filter { g -> all.any { it.group == g } }
                    items(groups.size) { i ->
                        val g = groups[i]
                        com.familyhub.app.core.theme.GlassFilterChip(selected = group == g, onClick = { group = g },
                            label = { Text(if (g == "All") "All (${all.size})" else g) })
                    }
                }
            }
            items(shown, key = { (if (forDark) "d_" else "l_") + it.id }) { p ->
                val chosen = if (forDark) chosenDark else chosenLight
                Box {
                    ThemeTile(p, forDark, p.id == chosen.id) { Palettes.setFor(ctx, forDark, p.id) }
                    if (p.group == "My themes") IconButton(onClick = { Palettes.removeCustom(ctx, p.id) }, modifier = Modifier.align(Alignment.TopEnd)) {
                        Icon(Icons.Outlined.Delete, "Delete ${p.name}", tint = Color.White)
                    }
                }
            }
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
