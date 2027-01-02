package com.familyhub.app.ui.modules

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.text.format.DateFormat
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.data.remote.RecordRepository
import com.familyhub.app.family.Journal
import com.familyhub.app.ui.common.ChoiceChips
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

private fun at(t: Long, zone: ZoneId): String = Instant.ofEpochMilli(t).atZone(zone).format(DateTimeFormatter.ofPattern("EEE d MMM yyyy, HH:mm", Locale.getDefault()))

/** What is being written survives turning the phone and the app being put away. An empty list stands for nothing. */
private val DRAFT = listSaver<Journal.Entry?, Any>(save = { e -> if (e == null) emptyList() else listOf(e.id, e.at, e.mood, e.text) },
    restore = { l -> if (l.size < 4) null else Journal.Entry(l[0] as String, l[1] as Long, l[2] as String, l[3] as String) })

/** The person's own journal at the top of Notes. Always "Only me"; there is no way to share an entry here. */
@Composable
internal fun JournalCard(repo: RecordRepository, familyId: String, uid: String, records: List<Rec>) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val zone = remember { ZoneId.systemDefault() }
    val entries = remember(records) { Journal.entries(records) }
    val past = remember(entries, zone) { Journal.onThisDay(entries, LocalDate.now(zone), zone) }
    var draft by rememberSaveable(uid, stateSaver = DRAFT) { mutableStateOf<Journal.Entry?>(null) }
    var showAll by rememberSaveable(uid) { mutableStateOf(false) }
    var deleting by remember(uid) { mutableStateOf(false) }
    var saving by remember(uid) { mutableStateOf(false) }
    fun record(id: String) = records.firstOrNull { it.str("id") == id && Journal.isJournal(it) }
    fun write(done: String, block: suspend () -> Unit) {
        if (saving) return
        saving = true
        scope.launch {
            try {
                // Without a connection the change waits on the phone and is sent later, so the page does not wait for an answer.
                val sent = withTimeoutOrNull(4_000) { block(); true } == true
                draft = null; deleting = false
                Toast.makeText(context, if (sent) done else "$done on this phone. It is sent when you are online.", Toast.LENGTH_SHORT).show()
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { Toast.makeText(context, "Not saved: " + (e.message ?: "check the internet"), Toast.LENGTH_LONG).show() }
            finally { saving = false }
        }
    }

    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("My journal", fontWeight = FontWeight.SemiBold)
            Text("Only you can see this. It is not shown to your family or the assistant.", style = MaterialTheme.typography.bodySmall)
            past.firstOrNull()?.let { (years, e) ->
                Column(Modifier.fillMaxWidth().clickable { draft = e }) {
                    Text(if (years == 1) "A year ago today" else "$years years ago today", style = MaterialTheme.typography.labelMedium)
                    Text(Journal.start(e), maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = { draft = Journal.Entry("journal_" + UUID.randomUUID(), System.currentTimeMillis(), "", "") }) { Text("Write in my journal") }
                if (entries.isNotEmpty()) TextButton(onClick = { showAll = true }) { Text("Read (${entries.size})") }
            }
        }
    }

    if (showAll) GlassDialog(onDismissRequest = { showAll = false }, title = { Text("My journal") }, text = {
        var typed by remember { mutableStateOf("") }
        val found = remember(entries, typed) { Journal.search(entries, typed) }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            GlassInputField(typed, { typed = it.take(60) }, label = { Text("Search your journal") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            if (found.isEmpty()) Text("Nothing found.")
            LazyColumn(Modifier.heightIn(max = 400.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(found, key = { it.id }) { e ->
                    Column(Modifier.fillMaxWidth().clickable { draft = e }) {
                        Text(listOf(at(e.at, zone), e.mood).filter { it.isNotEmpty() }.joinToString(" · "), style = MaterialTheme.typography.labelMedium)
                        if (e.text.isNotBlank()) Text(e.text, maxLines = 4, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }, confirmButton = { TextButton(onClick = { showAll = false }) { Text("Close") } })

    draft?.let { e ->
        val old = record(e.id)
        val problem = Journal.problem(e, System.currentTimeMillis())
        GlassDialog(
            // A tap beside the window must not lose what was written; Cancel does.
            onDismissRequest = { if ((old == null && e.text.isBlank() && e.mood.isEmpty()) || entries.any { it == e }) draft = null },
            title = { Text(if (old == null) "My journal" else "Change this entry") },
            text = {
                Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(onClick = {
                        val t = Instant.ofEpochMilli(e.at).atZone(zone)
                        DatePickerDialog(context, { _, y, m, d ->
                            TimePickerDialog(context, { _, h, min -> draft = draft?.copy(at = LocalDate.of(y, m + 1, d).atTime(h, min).atZone(zone).toInstant().toEpochMilli()) }, t.hour, t.minute, DateFormat.is24HourFormat(context)).show()
                        }, t.year, t.monthValue - 1, t.dayOfMonth).also { it.datePicker.maxDate = System.currentTimeMillis() }.show()
                    }, contentPadding = PaddingValues(0.dp)) { Text("${at(e.at, zone)} · Change") }
                    Text("Mood", fontWeight = FontWeight.SemiBold)
                    // A second tap takes the choice back.
                    ChoiceChips((Journal.MOODS + e.mood).filter { it.isNotEmpty() }.distinct(), e.mood, { v -> draft = e.copy(mood = if (v == e.mood) "" else v) })
                    GlassInputField(e.text, { draft = e.copy(text = it) }, label = { Text("What happened today?") }, minLines = 5, modifier = Modifier.fillMaxWidth())
                    problem?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                    if (old != null) TextButton(onClick = { deleting = true }, enabled = !saving) { Text("Delete this entry") }
                }
            },
            confirmButton = { TextButton(enabled = !saving && problem == null, onClick = {
                val now = System.currentTimeMillis()
                val data = Journal.fields(e, zone) + mapOf("updatedAt" to now) + if (old == null) mapOf("createdAt" to now, "createdByUid" to uid, "isDeleted" to false) else emptyMap()
                // The id is made when the entry is started, so saving twice writes one entry.
                write("Saved, only for you") { repo.saveScoped(familyId, uid, "items", old, data, private = true, newId = e.id) }
            }) { Text("Save") } },
            dismissButton = { TextButton(onClick = { draft = null }) { Text("Cancel") } }
        )
        if (deleting && old != null) GlassDialog(onDismissRequest = { deleting = false }, title = { Text("Delete this entry?") },
            text = { Text("${at(e.at, zone)}. It stays in Recently deleted for 30 days.") },
            confirmButton = { TextButton(enabled = !saving, onClick = { write("Deleted") { repo.deleteScoped(familyId, uid, "items", old) } }) { Text("Delete") } },
            dismissButton = { TextButton(onClick = { deleting = false }) { Text("Keep") } })
    }
}
