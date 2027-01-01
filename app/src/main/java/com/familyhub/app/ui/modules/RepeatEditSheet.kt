package com.familyhub.app.ui.modules

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.work.RecurrenceEdit
import com.familyhub.app.work.RecurrenceEdit.Scope
import com.familyhub.app.work.ReminderRules
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private const val AHEAD_MS = 400L * 24 * 60 * 60 * 1000

/** The next days of a repeating reminder: change or skip one of them, change or stop it from a day on, or edit all days. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RepeatEditSheet(
    rec: Rec,
    onDismiss: () -> Unit,
    onEditAll: () -> Unit,
    /** True = saved; false = kept on this phone until it is online again. */
    onSave: suspend (List<RecurrenceEdit.Write>) -> Boolean
) {
    val now = remember { System.currentTimeMillis() }
    val fmt = remember { SimpleDateFormat("EEE d MMM", Locale.getDefault()) }
    val id = rec.str("id")
    val doneDay = rec.str("lastDoneSlot").take(8)
    val days = RecurrenceEdit.days(rec, now, now + AHEAD_MS, 11).filter { it.key > doneDay }.take(10)
    var openKey by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf("") }
    val work = rememberCoroutineScope()

    fun save(said: String, plan: () -> List<RecurrenceEdit.Write>) {
        if (busy) return
        busy = true; note = ""
        work.launch {
            note = try {
                val sent = onSave(plan())
                openKey = null
                if (sent) said else "$said Kept on this phone; the family sees it when you are online."
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { "Not saved: " + (e.message ?: "please try again.") }
            finally { busy = false }
        }
    }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(rec.str("title").ifBlank { "Reminder" }, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text("Repeats: " + rec.str("repeat") + ". Tap a day to change or skip it.", style = MaterialTheme.typography.bodyMedium)
            OutlinedButton(onClick = onEditAll, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("Edit all days") }
            if (note.isNotEmpty()) Text(note, color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodyMedium)
            if (days.isEmpty()) Text("No more days. It has ended.")
            days.forEach { day ->
                val state = when {
                    day.deleted -> "Skipped"
                    RecurrenceEdit.changed(rec, day.key) -> "Changed"
                    else -> ""
                }
                val name = fmt.format(Date(day.dayMillis))
                val time = ReminderRules.timeText(day.fields.str("time"))
                Column(Modifier.fillMaxWidth().clickable(enabled = !busy) { note = ""; openKey = if (openKey == day.key) null else day.key }.padding(vertical = 10.dp)) {
                    Text(listOf(name, if (day.deleted) "" else time, state).filter { it.isNotEmpty() }.joinToString(" • "), fontWeight = FontWeight.SemiBold)
                    if (!day.deleted && day.fields.str("title") != rec.str("title")) Text(day.fields.str("title"), style = MaterialTheme.typography.bodySmall)
                }
                if (openKey == day.key) DayActions(day, name, state, busy,
                    onOnly = { changes -> save("Changed for $name only.") { RecurrenceEdit.plan(rec, id, day.dayMillis, Scope.THIS, changes, false, now) } },
                    onFrom = { changes -> save("Changed from $name on.") { RecurrenceEdit.plan(rec, id, day.dayMillis, Scope.THIS_AND_FOLLOWING, changes, false, now) } },
                    onSkip = { save("$name is skipped.") { RecurrenceEdit.plan(rec, id, day.dayMillis, Scope.THIS, emptyMap(), true, now) } },
                    onStop = { save("It stops before $name.") { RecurrenceEdit.plan(rec, id, day.dayMillis, Scope.THIS_AND_FOLLOWING, emptyMap(), true, now) } },
                    onRestore = { save("$name is back to normal.") { listOf(RecurrenceEdit.restore(id, day.key, now)) } })
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            }
            Text("Phones with an older version of the app still ring on a skipped day.", style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f))
        }
    }
}

@Composable
private fun DayActions(
    day: RecurrenceEdit.Day, name: String, state: String, busy: Boolean,
    onOnly: (Map<String, Any?>) -> Unit, onFrom: (Map<String, Any?>) -> Unit,
    onSkip: () -> Unit, onStop: () -> Unit, onRestore: () -> Unit
) {
    var title by remember(day.key) { mutableStateOf(day.fields.str("title")) }
    var time by remember(day.key) { mutableStateOf(day.fields.str("time")) }
    var stopping by remember(day.key) { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (day.deleted) {
            Button(onClick = onRestore, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("Bring $name back") }
            return@Column
        }
        val changes = mapOf("title" to title.trim(), "time" to time)
        val ready = !busy && title.isNotBlank() && (title.trim() != day.fields.str("title") || time != day.fields.str("time"))
        OutlinedTextField(title, { title = it.take(200) }, Modifier.fillMaxWidth(), label = { Text("Title") }, singleLine = true)
        TimeField(label = "Time", value = time, onChange = { time = it })
        Button(onClick = { onOnly(changes) }, enabled = ready, modifier = Modifier.fillMaxWidth()) { Text("Change this day only") }
        OutlinedButton(onClick = { onFrom(changes) }, enabled = ready, modifier = Modifier.fillMaxWidth()) { Text("Change from this day on") }
        OutlinedButton(onClick = onSkip, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("Skip this day") }
        if (state == "Changed") TextButton(onClick = onRestore, enabled = !busy) { Text("Undo this day's change") }
        // Ending it cannot be taken back day by day, so it asks once more.
        TextButton(onClick = { if (stopping) onStop() else stopping = true }, enabled = !busy) {
            Text(if (stopping) "Tap again: stop from $name on" else "Stop from this day on", color = MaterialTheme.colorScheme.error)
        }
    }
}
