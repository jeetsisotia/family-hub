package com.familyhub.app.ui.health

import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.AsNeeded
import com.familyhub.app.health.MedicineDoses
import com.familyhub.app.health.MedicineModel
import com.familyhub.app.health.inventory.Qty
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.asciiDigits
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.math.BigDecimal
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private fun whenTaken(at: Long, now: Long, zone: ZoneId): String {
    val t = Instant.ofEpochMilli(at).atZone(zone); val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
    val day = when (t.toLocalDate()) { today -> "today"; today.minusDays(1) -> "yesterday"; else -> t.format(DateTimeFormatter.ofPattern("d MMM yyyy", Locale.getDefault())) }
    return "$day %02d:%02d".format(t.hour, t.minute)
}

/** Medicines without fixed times: when one was last marked taken, and a way to mark one now or a little earlier. */
@Composable
internal fun AsNeededCard(env: AppEnv, meds: List<Rec>, zone: ZoneId) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val access by com.familyhub.app.family.AccessState.flow.collectAsState()
    // Its own clock, so "20 min ago" keeps moving while the screen stays open.
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) { while (true) { delay(30_000L); now = System.currentTimeMillis() } }
    var taking by remember(env.uid) { mutableStateOf<String?>(null) }
    var undoing by remember(env.uid) { mutableStateOf<Pair<Rec, AsNeeded.Dose>?>(null) }
    fun mayChange(m: Rec) = com.familyhub.app.health.DoseRights.mayChange(m[PRIVATE_FLAG] == true, access.canEdit("health"))
    fun key(m: Rec) = m.str("id") + "|" + (m[PRIVATE_FLAG] == true)

    fun write(med: Rec, already: String, change: suspend (com.google.firebase.firestore.DocumentReference) -> MedicineDoses.Outcome) {
        scope.launch {
            try {
                val ref = env.repo.docRef(env.familyId, env.uid, "items", med) ?: error("This medicine has no saved record.")
                val text = when (change(ref)) {
                    MedicineDoses.Outcome.CHANGED -> "Saved"
                    MedicineDoses.Outcome.ALREADY -> already
                    MedicineDoses.Outcome.QUEUED_OFFLINE -> "Saved on this phone; it syncs when you are online."
                }
                now = System.currentTimeMillis()
                Toast.makeText(context, text, Toast.LENGTH_SHORT).show()
            } catch (e: CancellationException) {
                throw e      // the screen closed; the dose is still being saved
            } catch (e: Exception) {
                Toast.makeText(context, "Could not save: " + (e.message ?: "check the internet"), Toast.LENGTH_LONG).show()
            }
        }
    }

    // The newest copy of the record, so a dose marked on another phone shows while the dialog is open.
    meds.firstOrNull { key(it) == taking }?.let { med ->
        TookDialog(med, now, zone, onDismiss = { taking = null }) { at, amount, unit ->
            taking = null
            write(med, "A dose is already marked at that minute. Nothing was added.") { ref -> MedicineDoses.takeAsNeeded(ref, at, zone, amount, unit) }
        }
    }
    undoing?.let { (med, dose) ->
        GlassDialog(
            onDismissRequest = { undoing = null },
            title = { Text("Remove this dose?") },
            text = { Text("${med.str("title")}, ${whenTaken(dose.at, now, zone)}. A stock count goes back up by what this dose used.") },
            confirmButton = { TextButton(onClick = { undoing = null; write(med, "This dose was already removed.") { ref -> MedicineDoses.set(ref, dose.slot, false) } }) { Text("Remove") } },
            dismissButton = { TextButton(onClick = { undoing = null }) { Text("Keep") } }
        )
    }

    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("When needed", fontWeight = FontWeight.SemiBold)
            meds.forEach { med ->
                val doses = AsNeeded.doses(med, zone); val recent = AsNeeded.lastDay(doses, now)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(listOf(med.str("title"), med.str("memberName")).filter { it.isNotBlank() }.joinToString(" • "), fontWeight = FontWeight.Medium)
                        Text(lastText(doses, now, zone), style = MaterialTheme.typography.bodySmall)
                        MedicineModel.supply(med, zone, now).label?.let { Text(it, style = MaterialTheme.typography.labelSmall) }
                    }
                    if (mayChange(med)) TextButton(onClick = { now = System.currentTimeMillis(); taking = key(med) }) { Text("Took one") }
                }
                recent.forEach { d ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(listOfNotNull(whenTaken(d.at, now, zone), d.amount).joinToString(", "), style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                        if (mayChange(med)) TextButton(onClick = { undoing = med to d }) { Text("Remove", style = MaterialTheme.typography.labelSmall) }
                    }
                }
            }
            Text("Shows only doses marked here. The app does not know how much is safe: follow the label or your doctor.", style = MaterialTheme.typography.bodySmall)
        }
    }
}

private fun lastText(doses: List<AsNeeded.Dose>, now: Long, zone: ZoneId): String {
    val last = doses.firstOrNull() ?: return "No dose marked yet"
    val recent = AsNeeded.lastDay(doses, now).size
    return listOf("Last marked " + whenTaken(last.at, now, zone), last.amount.orEmpty(), AsNeeded.ago(last.at, now)).filter { it.isNotEmpty() }.joinToString(", ") +
        (if (recent > 0) ". $recent marked in the last 24 hours" else "")
}

@Composable
private fun TookDialog(med: Rec, now: Long, zone: ZoneId, onDismiss: () -> Unit, onSave: (at: Long, amount: BigDecimal, unit: String) -> Unit) {
    val context = LocalContext.current
    val unit = remember { MedicineModel.unit(med) }
    var amount by remember { mutableStateOf(AsNeeded.suggested(med, zone)) }
    // Null = the moment Save is tapped.
    var earlier by remember { mutableStateOf<Long?>(null) }
    var saved by remember { mutableStateOf(false) }
    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text(med.str("title")) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(lastText(AsNeeded.doses(med, zone), now, zone), fontWeight = FontWeight.SemiBold)
                GlassInputField(
                    value = amount, onValueChange = { amount = it.asciiDigits().filter { c -> c.isDigit() || c == '.' }.take(12) },
                    label = { Text("How much was taken ($unit)") }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal)
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Taken: " + (earlier?.let { whenTaken(it, now, zone) } ?: "now"), modifier = Modifier.weight(1f))
                    if (earlier != null) TextButton(onClick = { earlier = null }) { Text("Now") }
                    TextButton(onClick = {
                        val start = Instant.ofEpochMilli(earlier ?: System.currentTimeMillis()).atZone(zone)
                        android.app.TimePickerDialog(context, { _, h, m ->
                            // A time later than now can only have been yesterday; the text beside the button says so.
                            val moment = Instant.now().atZone(zone); val picked = moment.toLocalDate().atTime(h, m).atZone(zone)
                            earlier = (if (picked.isAfter(moment)) moment.toLocalDate().minusDays(1).atTime(h, m).atZone(zone) else picked).toInstant().toEpochMilli()
                        }, start.hour, start.minute, android.text.format.DateFormat.is24HourFormat(context)).show()
                    }) { Text("Earlier") }
                }
            }
        },
        confirmButton = {
            val value = Qty.parse(amount)
            TextButton(enabled = value != null && !saved, onClick = { saved = true; onSave(earlier ?: System.currentTimeMillis(), value!!, unit) }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
