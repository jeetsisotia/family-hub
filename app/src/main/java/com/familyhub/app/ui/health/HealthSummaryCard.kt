package com.familyhub.app.ui.health

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.export.HealthSummaryText
import com.familyhub.app.safety.SafetyStore
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ChoiceChips
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.ZoneId

/** Android refuses to hand a very long text to another app; such a summary can still be saved as a file. */
private const val MAX_SHARED_CHARS = 100_000

/** Makes a summary for a doctor. It stays on the phone until the person has seen the whole text and chosen where it goes. */
@Composable
internal fun HealthSummaryCard(env: AppEnv, records: List<Rec>, zone: ZoneId) {
    val uid = env.uid
    var open by remember(uid) { mutableStateOf(false) }
    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Summary for a doctor", fontWeight = FontWeight.SemiBold)
            Text("One person's medicines, readings and lab results as text. You see it before anything is saved or shared.", style = MaterialTheme.typography.bodySmall)
            TextButton(onClick = { open = true }) { Text("Make a summary") }
        }
    }
    if (open) SummaryDialog(env, records, zone) { open = false }
}

@Composable
private fun SummaryDialog(env: AppEnv, records: List<Rec>, zone: ZoneId, onDismiss: () -> Unit) {
    val uid = env.uid
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val people = remember(records) { HealthSummaryText.people(records) }
    val unnamed = remember(records) { HealthSummaryText.unnamed(records) }
    // With several people nobody is chosen in advance: the wrong person's records must not be one tap away.
    var person by remember(uid) { mutableStateOf(people.singleOrNull().orEmpty()) }
    var parts by remember(uid) { mutableStateOf(HealthSummaryText.Part.entries.toSet()) }
    var months by remember(uid) { mutableStateOf("6 months") }
    var withUnnamed by remember(uid) { mutableStateOf(people.isEmpty()) }
    var withNotes by remember(uid) { mutableStateOf(false) }
    // The text exactly as shown is what is saved or shared, even if a record changes meanwhile.
    var preview by remember(uid) { mutableStateOf<String?>(null) }

    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/plain")) { uri: Uri? ->
        val text = preview
        if (uri == null || text == null) return@rememberLauncherForActivityResult
        scope.launch {
            val message = try {
                withContext(Dispatchers.IO) { context.contentResolver.openOutputStream(uri, "wt")?.use { it.write(text.toByteArray(Charsets.UTF_8)) } ?: error("the file could not be opened") }
                "Summary saved. Anyone who opens the file can read it."
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                "Not saved: " + (e.message?.take(80) ?: "try again")
            }
            Toast.makeText(context, message, Toast.LENGTH_LONG).show()
        }
    }

    val shown = preview
    if (shown != null) {
        GlassDialog(
            onDismissRequest = onDismiss,
            title = { Text("Check the summary") },
            text = {
                Column(modifier = Modifier.heightIn(max = 380.dp).verticalScroll(rememberScrollState())) {
                    Text(shown, style = MaterialTheme.typography.bodySmall)
                }
            },
            confirmButton = {
                Row {
                    TextButton(onClick = { save.launch("health-summary-${LocalDate.now(zone)}.txt") }) { Text("Save file") }
                    TextButton(enabled = shown.length <= MAX_SHARED_CHARS, onClick = {
                        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, shown)
                        try { context.startActivity(Intent.createChooser(send, "Share summary")) }
                        catch (_: Exception) { Toast.makeText(context, "No app here can take the summary.", Toast.LENGTH_SHORT).show() }
                    }) { Text("Share") }
                }
            },
            dismissButton = { TextButton(onClick = { preview = null }) { Text("Back") } }
        )
        return
    }

    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text("Summary for a doctor") },
        text = {
            Column(modifier = Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (people.isNotEmpty()) {
                    Text("Whose?", fontWeight = FontWeight.SemiBold)
                    ChoiceChips(people, person, { person = it })
                }
                if (unnamed > 0 && people.isNotEmpty())
                    Tick("Add ${if (unnamed == 1) "1 record that does" else "$unnamed records that do"} not say whose", withUnnamed) { withUnnamed = it }
                Text("What?", fontWeight = FontWeight.SemiBold)
                HealthSummaryText.Part.entries.forEach { p -> Tick(p.title, p in parts) { on -> parts = if (on) parts + p else parts - p } }
                Tick("My notes on these records", withNotes) { withNotes = it }
                Text("Readings, results and visits from", fontWeight = FontWeight.SemiBold)
                ChoiceChips(listOf("1 month", "6 months", "1 year", "All"), months, { if (it.isNotEmpty()) months = it })
                Text("Health profile records are always included with their details, such as allergies and blood group. If the summary is about you, the allergies on your SOS card and in your profile are added too; other people's are not, and neither are notes on the Emergency page. " +
                    "Period records are never included. Two people with the same name cannot be told apart.", style = MaterialTheme.typography.bodySmall)
            }
        },
        confirmButton = {
            TextButton(enabled = parts.isNotEmpty() && (person.isNotEmpty() || people.isEmpty()), onClick = {
                val today = LocalDate.now(zone)
                val from = when (months) { "1 month" -> today.minusMonths(1); "6 months" -> today.minusMonths(6); "1 year" -> today.minusYears(1); else -> null }
                val own = HealthSummaryText.Own(
                    HealthSummaryText.whose(person, listOf(env.profile.name, env.userDoc["displayName"] as? String ?: ""), env.members.map { it.name }),
                    // The card on this phone counts only while it belongs to the signed-in account.
                    sosCard = if (SafetyStore.myUid(context) == uid) SafetyStore.card(context).allergies else "",
                    profile = env.userDoc["allergies"] as? String ?: ""
                )
                preview = HealthSummaryText.build(records, HealthSummaryText.Request(person, parts, from, withUnnamed, withNotes, own), zone, today)
            }) { Text("Show") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
private fun Tick(label: String, on: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(value = on, role = Role.Checkbox, onValueChange = onChange),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Checkbox(checked = on, onCheckedChange = null)
        Text(label, modifier = Modifier.padding(start = 10.dp), style = MaterialTheme.typography.bodyMedium)
    }
}
