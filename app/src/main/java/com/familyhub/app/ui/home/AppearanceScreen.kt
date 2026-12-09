package com.familyhub.app.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Contrast
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material3.RadioButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GroupedRow
import com.familyhub.app.core.theme.GroupedSection
import com.familyhub.app.core.theme.ThemeChoice
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar

@Composable
fun AppearanceScreen(env: AppEnv) {
    val context = LocalContext.current
    val selected = ThemeChoice.mode.value
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Appearance", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                GroupedSection(title = "Theme", footer = "System follows your phone. Your choice is saved on this device.") {
                    val modes = listOf(
                        Triple(ThemeChoice.SYSTEM, "System", Icons.Outlined.Contrast),
                        Triple(ThemeChoice.LIGHT, "Light", Icons.Outlined.LightMode),
                        Triple(ThemeChoice.DARK, "Dark", Icons.Outlined.DarkMode)
                    )
                    modes.forEachIndexed { index, (mode, label, icon) ->
                        GroupedRow(
                            label, modifier = Modifier.semantics { this.selected = selected == mode },
                            icon = icon, tile = listOf(5, 3, 4)[index], divider = index < modes.lastIndex,
                            trailing = { RadioButton(selected = selected == mode, onClick = null) }
                        ) { ThemeChoice.set(context, mode) }
                    }
                }
            }
        }
    }
}
