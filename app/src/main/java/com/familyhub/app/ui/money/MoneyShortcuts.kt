package com.familyhub.app.ui.money

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.familyhub.app.ui.hub.Hubs
import com.familyhub.app.ui.hub.routeVisible

/**
 * The few Money destinations a person uses most, kept on the Money overview instead of the full directory.
 * The full list of money features lives once, in the Money hub (Explore); every route and deep link is unchanged.
 */
object MoneyShortcutPrefs {
    val DEFAULT = listOf("accounts_home", "cards", "loans_home", "due_calendar", "insights", "budget_planner")
    const val MAX = 8
    private const val FILE = "money_shortcuts"
    private const val KEY = "ids"

    /** Saved choice (comma separated route ids), cleaned against the real list: unknown or repeated ids are dropped. */
    fun clean(saved: String?, known: Set<String>): List<String> {
        if (saved == null) return DEFAULT.filter { it in known }
        return saved.split(',').map { it.trim() }.filter { it in known }.distinct().take(MAX)
    }

    fun load(c: Context, known: Set<String>): List<String> = clean(c.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY, null), known)
    fun save(c: Context, ids: List<String>) { c.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(KEY, ids.take(MAX).joinToString(",")).apply() }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MoneyShortcuts(onOpen: (String) -> Unit) {
    val context = LocalContext.current
    val access by com.familyhub.app.family.AccessState.flow.collectAsState()
    val all = remember(access) { Hubs.money.items.filter { routeVisible(it.route, access) } }
    val known = remember(all) { all.map { it.route }.toSet() }
    var chosen by remember(known) { mutableStateOf(MoneyShortcutPrefs.load(context, known)) }
    var editing by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Shortcuts", style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
            TextButton(onClick = { editing = true }) { Text("Edit") }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            chosen.mapNotNull { id -> all.firstOrNull { it.route == id } }.forEach { item ->
                AssistChip(onClick = { onOpen(item.route) }, label = { Text(item.title) }, leadingIcon = { Icon(item.icon, contentDescription = null) })
            }
        }
        TextButton(onClick = { onOpen("money_features") }, modifier = Modifier.fillMaxWidth()) { Text("All money features") }
    }
    if (editing) {
        var draft by remember { mutableStateOf(chosen) }
        AlertDialog(
            onDismissRequest = { editing = false },
            title = { Text("Choose your shortcuts") },
            text = {
                Column(Modifier.heightIn(max = 360.dp).verticalScroll(rememberScrollState())) {
                    Text("Up to ${MoneyShortcutPrefs.MAX}. The full list stays under All money features.", style = MaterialTheme.typography.bodySmall)
                    all.forEach { item ->
                        val on = item.route in draft
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                            Checkbox(
                                checked = on,
                                onCheckedChange = { c -> draft = if (c) { if (draft.size < MoneyShortcutPrefs.MAX) draft + item.route else draft } else draft - item.route },
                                enabled = on || draft.size < MoneyShortcutPrefs.MAX
                            )
                            Text(item.title, modifier = Modifier.padding(start = 4.dp))
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { MoneyShortcutPrefs.save(context, draft); chosen = draft; editing = false }) { Text("Save") } },
            dismissButton = { TextButton(onClick = { draft = MoneyShortcutPrefs.DEFAULT.filter { it in known } }) { Text("Reset") } }
        )
    }
}
