package com.familyhub.app.ui.health

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.text.format.DateFormat
import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.HealthDiary
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ChoiceChips
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

private fun whenText(at: Long, zone: ZoneId): String = Instant.ofEpochMilli(at).atZone(zone).format(DateTimeFormatter.ofPattern("EEE d MMM yyyy, HH:mm", Locale.getDefault()))

/** The person's own diary of symptoms and mood. Always "Only me"; there is no way to share an entry here. */
@Composable
internal fun HealthDiaryCard(env: AppEnv, records: List<Rec>, zone: ZoneId) {
    val context = LocalContext.current
    val entries = remember(records) { HealthDiary.entries(records) }
    var editing by remember(env.uid) { mutableStateOf<HealthDiary.Entry?>(null) }
    var showAll by remember(env.uid) { mutableStateOf(false) }
    var removing by remember(env.uid) { mutableStateOf<HealthDiary.Entry?>(null) }
    var saving by remember(env.uid) { mutableStateOf(false) }
    fun record(e: HealthDiary.Entry) = records.firstOrNull { it.str("id") == e.id && it["_private"] == true && HealthDiary.isDiary(it) }

    // In the app's own scope: leaving the page does not stop a save.
    fun write(done: String, block: suspend () -> Unit) {
        if (saving) return
        saving = true
        env.scope.launch {
            try { block(); editing = null; removing = null; Toast.makeText(context, done, Toast.LENGTH_SHORT).show() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { Toast.makeText(context, "Not saved: " + (e.message ?: "check the internet"), Toast.LENGTH_LONG).show() }
            finally { saving = false }
        }
    }
    fun save(e: HealthDiary.Entry) {
        val old = record(e); val now = System.currentTimeMillis()
        val data = HealthDiary.fields(e, env.uid) + mapOf("updatedAt" to now) + if (old == null) mapOf("createdAt" to now, "createdByUid" to env.uid) else emptyMap()
        // The id is made when the entry is started, so saving twice writes one entry.
        write("Saved, only for you") { env.repo.saveScoped(env.familyId, env.uid, "items", old, data, private = true, newId = e.id) }
    }

    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Symptoms and mood", fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                TextButton(onClick = { editing = HealthDiary.Entry("diary_" + UUID.randomUUID(), System.currentTimeMillis(), "", emptyList(), "") }) { Text("Write today") }
            }
            if (entries.isEmpty()) Text("Note how you feel, in your own words.", style = MaterialTheme.typography.bodyMedium)
            entries.take(3).forEach { e -> EntryRow(e, zone) { editing = e } }
            if (entries.isNotEmpty()) TextButton(onClick = { showAll = true }) { Text("All entries (${entries.size})") }
            Text("Only you can see this. It is not shown to your family, the assistant or in the summary for a doctor.", style = MaterialTheme.typography.bodySmall)
        }
    }

    if (showAll) GlassDialog(
        onDismissRequest = { showAll = false },
        title = { Text("Symptoms and mood") },
        text = {
            var shown by remember { mutableIntStateOf(50) }
            Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val c = remember(entries, zone) { HealthDiary.counts(entries, java.time.LocalDate.now(zone), zone) }
                if (c.daysWithEntry > 0) {
                    Text("Last 30 days: written on ${days(c.daysWithEntry)}", fontWeight = FontWeight.SemiBold)
                    c.symptoms.forEach { (name, n) -> Text("$name: ${days(n)}", style = MaterialTheme.typography.bodySmall) }
                    c.moods.forEach { (name, n) -> Text("Mood $name: ${days(n)}", style = MaterialTheme.typography.bodySmall) }
                    HorizontalDivider()
                }
                entries.take(shown).forEach { e -> EntryRow(e, zone) { editing = e } }
                if (entries.size > shown) TextButton(onClick = { shown += 50 }) { Text("Show older") }
            }
        },
        confirmButton = { TextButton(onClick = { showAll = false }) { Text("Close") } }
    )
    editing?.let { e -> key(e.id) { EntryDialog(e, record(e) != null, saving, zone, { editing = null }, { removing = e }, ::save) } }
    removing?.let { e ->
        GlassDialog(
            onDismissRequest = { removing = null },
            title = { Text("Delete this entry?") },
            text = { Text("${whenText(e.at, zone)}: ${e.text}. It cannot be brought back.") },
            confirmButton = {
                TextButton(enabled = !saving, onClick = { record(e)?.let { r -> write("Deleted") { env.repo.deleteScoped(env.familyId, env.uid, "items", r, keep = false) } } ?: run { removing = null; editing = null } }) { Text("Delete") }
            },
            dismissButton = { TextButton(onClick = { removing = null }) { Text("Keep") } }
        )
    }
}

private fun days(n: Int) = if (n == 1) "1 day" else "$n days"

@Composable
private fun EntryRow(e: HealthDiary.Entry, zone: ZoneId, onOpen: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(e.text, style = MaterialTheme.typography.bodyMedium)
            if (e.notes.isNotEmpty()) Text(e.notes, style = MaterialTheme.typography.bodySmall, maxLines = 3, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
            Text(whenText(e.at, zone), style = MaterialTheme.typography.labelSmall)
        }
        TextButton(onClick = onOpen) { Text("Open") }
    }
}

@Composable
private fun EntryDialog(start: HealthDiary.Entry, saved: Boolean, saving: Boolean, zone: ZoneId, onDismiss: () -> Unit, onDelete: () -> Unit, onSave: (HealthDiary.Entry) -> Unit) {
    val context = LocalContext.current
    var e by remember { mutableStateOf(start) }
    var own by remember { mutableStateOf("") }
    // A symptom that is typed but not added yet belongs to the entry too.
    fun complete() = e.copy(symptoms = HealthDiary.add(e.symptoms, own))
    GlassDialog(
        // A tap beside the window must not lose what was written.
        onDismissRequest = { if (e == start && own.isBlank()) onDismiss() },
        title = { Text(if (saved) "Change this entry" else "How do you feel?") },
        text = {
            Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(whenText(e.at, zone), modifier = Modifier.weight(1f))
                    TextButton(onClick = {
                        val t = Instant.ofEpochMilli(e.at).atZone(zone)
                        DatePickerDialog(context, { _, y, m, d ->
                            TimePickerDialog(context, { _, h, min -> e = e.copy(at = java.time.LocalDate.of(y, m + 1, d).atTime(h, min).atZone(zone).toInstant().toEpochMilli()) }, t.hour, t.minute, DateFormat.is24HourFormat(context)).show()
                        }, t.year, t.monthValue - 1, t.dayOfMonth).also { it.datePicker.maxDate = System.currentTimeMillis() }.show()
                    }) { Text("Change time") }
                }
                Text("Mood", fontWeight = FontWeight.SemiBold)
                // A second tap takes the choice back.
                ChoiceChips((HealthDiary.MOODS + e.mood).filter { it.isNotEmpty() }.distinct(), e.mood, { v -> e = e.copy(mood = if (v == e.mood) "" else v) })
                Text("Symptoms", fontWeight = FontWeight.SemiBold)
                @OptIn(ExperimentalLayoutApi::class)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    (HealthDiary.COMMON + e.symptoms.map { it.name }).distinctBy { it.lowercase() }.forEach { name ->
                        val on = e.symptoms.any { it.name.equals(name, true) }
                        FilterChip(selected = on, label = { Text(name) }, onClick = { e = e.copy(symptoms = if (on) e.symptoms.filterNot { it.name.equals(name, true) } else HealthDiary.add(e.symptoms, name)) })
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    GlassInputField(value = own, onValueChange = { own = it.take(40) }, label = { Text("Another symptom") }, singleLine = true, modifier = Modifier.weight(1f))
                    TextButton(enabled = HealthDiary.clean(own).isNotEmpty(), onClick = { e = complete(); own = "" }) { Text("Add") }
                }
                e.symptoms.forEach { s ->
                    Text("How strong: ${s.name}", style = MaterialTheme.typography.bodySmall)
                    ChoiceChips(HealthDiary.STRENGTHS, s.strength, { v -> e = e.copy(symptoms = e.symptoms.map { if (it.name == s.name) it.copy(strength = if (v == s.strength) "" else v) else it }) })
                }
                if (e.symptoms.size >= HealthDiary.MAX_SYMPTOMS) Text("At most ${HealthDiary.MAX_SYMPTOMS} symptoms in one entry.", style = MaterialTheme.typography.bodySmall)
                GlassInputField(value = e.notes, onValueChange = { e = e.copy(notes = it) }, label = { Text("Note") }, modifier = Modifier.fillMaxWidth())
                HealthDiary.problem(complete(), System.currentTimeMillis())?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                if (saved) TextButton(onClick = onDelete) { Text("Delete this entry") }
            }
        },
        confirmButton = { TextButton(enabled = !saving && HealthDiary.problem(complete(), System.currentTimeMillis()) == null, onClick = { onSave(complete()) }) { Text("Save") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
