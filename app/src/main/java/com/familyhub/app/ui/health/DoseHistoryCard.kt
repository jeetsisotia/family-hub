package com.familyhub.app.ui.health

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.health.DoseHistory
import java.time.format.DateTimeFormatter
import java.util.Locale

/** The marked and unmarked doses of the last days. It only repeats what was marked. */
@Composable
internal fun DoseHistoryCard(history: List<DoseHistory.Medicine>) {
    var open by remember { mutableStateOf<String?>(null) }
    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Dose history, last ${DoseHistory.DAYS} days", fontWeight = FontWeight.SemiBold)
            history.forEach { m ->
                Column(Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "Show the days") { open = m.key }.heightIn(min = 48.dp).padding(vertical = 4.dp)) {
                    Text(listOf(m.title, m.person).filter { it.isNotEmpty() }.joinToString(" • "), style = MaterialTheme.typography.bodyMedium)
                    Text(m.text, style = MaterialTheme.typography.bodySmall)
                }
            }
            Text("Up to yesterday. Not marked means nobody ticked it here; it may still have been taken.", style = MaterialTheme.typography.bodySmall)
        }
    }
    history.firstOrNull { it.key == open }?.let { m ->
        val day = remember { DateTimeFormatter.ofPattern("EEE d MMM", Locale.getDefault()) }
        GlassDialog(onDismissRequest = { open = null }, title = { Text(m.title) },
            text = {
                Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(m.text, fontWeight = FontWeight.SemiBold)
                    m.days.forEach { d -> Text("${d.date.format(day)}: ${d.text}", style = MaterialTheme.typography.bodyMedium) }
                    Text("Days before this medicine was added, or with no known times, are not listed.", style = MaterialTheme.typography.bodySmall)
                }
            },
            confirmButton = { TextButton(onClick = { open = null }) { Text("Close") } })
    }
}
