package com.familyhub.app.ui.family

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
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
import com.familyhub.app.family.AccessState
import com.familyhub.app.family.FuelLog
import com.familyhub.app.family.Maintenance
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ChoiceChips
import com.familyhub.app.ui.common.asciiDigits
import com.familyhub.app.ui.modules.str
import com.familyhub.app.ui.money.inr
import com.google.firebase.firestore.FieldValue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private const val YEAR_MS = 365L * 86_400_000L
private fun one(v: Double) = String.format(Locale.US, "%.1f", v)

/** Fuel, mileage and running cost of each vehicle, above the vehicle list. */
@Composable
fun FuelOverview(env: AppEnv) {
    val vehicles = remember(env.data) { env.data["items"].orEmpty().filter { it["type"] == "vehicle" && it["isDeleted"] != true } }
    if (vehicles.isEmpty()) return
    val access by AccessState.flow.collectAsState()
    val fmt = remember { SimpleDateFormat("d MMM yyyy", Locale.getDefault()) }
    val now = System.currentTimeMillis()
    var open by remember { mutableStateOf<String?>(null) }
    var edit by remember { mutableStateOf<Pair<Rec, FuelLog.Fill?>?>(null) }
    var note by remember { mutableStateOf("") }

    fun key(v: Rec) = (if (v[PRIVATE_FLAG] == true) "p:" else "f:") + v.str("id")
    GlassCard(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).animateContentSize(), shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Fuel and mileage", fontWeight = FontWeight.SemiBold)
            vehicles.forEach { v ->
                val fills = FuelLog.fills(v); val unit = FuelLog.unit(v); val may = v[PRIVATE_FLAG] == true || access.canEditItem("items", "vehicle")
                val stretches = FuelLog.stretches(fills)
                Row(Modifier.fillMaxWidth().clickable(enabled = fills.isNotEmpty()) { open = if (open == key(v)) null else key(v) }, verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(v.str("title"))
                        Text(
                            when {
                                fills.isEmpty() -> "No fuel logged"
                                stretches.isEmpty() -> "Mileage shows after two full tanks with the meter reading"
                                else -> "${one(FuelLog.average(stretches)!!)} ${unit.mileage} · last ${one(stretches.last().perUnit)}"
                            }, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (may) TextButton(onClick = { note = ""; edit = v to null }) { Text("Add fuel") }
                }
                if (open == key(v)) Column(Modifier.padding(start = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Fuel in the last 12 months: ${inr(FuelLog.spent(fills, now - YEAR_MS))}", style = MaterialTheme.typography.bodySmall)
                    FuelLog.running(fills, Maintenance.history(v), now - YEAR_MS)?.let { r ->
                        Text("Running cost: ₹${one(r.perKm)} a km over ${FuelLog.whole(r.km)} km" + (if (r.serviceInr > 0) ", with ${inr(r.serviceInr)} of services" else "") + ". Insurance and parking are not in it.",
                            style = MaterialTheme.typography.bodySmall)
                    }
                    val by = stretches.associateBy { it.fill.id }
                    fills.reversed().take(12).forEach { f ->
                        Text(listOfNotNull(fmt.format(Date(f.atMillis)), "${one(f.qty)} ${unit.id}", inr(f.inr), f.km?.let { "${FuelLog.whole(it)} km" },
                            if (f.full) null else "part fill", by[f.id]?.let { "${one(it.perUnit)} ${unit.mileage}" }).joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.fillMaxWidth().clickable(enabled = may) { note = ""; edit = v to f }.padding(vertical = 8.dp))
                    }
                }
            }
            if (note.isNotEmpty()) Text(note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
            Text("Fuel written here is not added to Money. Add the expense there as usual.", style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f))
        }
    }

    edit?.let { (v, old) ->
        FuelDialog(v, old, onDismiss = { edit = null }) { fields, said ->
            try {
                // Without a connection the change waits on this phone, so the form must not wait for an answer.
                val sent = withTimeoutOrNull(8_000L) {
                    env.repo.setFieldsScoped(env.familyId, env.uid, "items", v, fields + mapOf("updatedAt" to System.currentTimeMillis(), "updatedByUid" to env.uid, "updatedByName" to env.profile.name)); true
                } == true
                note = if (sent) said else "$said Kept on this phone until it is online."
                edit = null; null
            } catch (e: CancellationException) { throw e } catch (e: Exception) { "Not saved: " + (e.message ?: "please try again.") }
        }
    }
}

/** [onSave] gives back what went wrong, or null. */
@Composable
private fun FuelDialog(vehicle: Rec, old: FuelLog.Fill?, onDismiss: () -> Unit, onSave: suspend (Map<String, Any?>, String) -> String?) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val fmt = remember { SimpleDateFormat("d MMM yyyy", Locale.getDefault()) }
    val others = remember(vehicle, old) { FuelLog.fills(vehicle).filter { it.id != old?.id } }
    fun shown(d: Double?) = d?.let { if (it == Math.floor(it)) it.toLong().toString() else it.toString() }.orEmpty()
    fun typed(s: String) = s.asciiDigits().replace(',', '.').filter { it.isDigit() || it == '.' }.take(9)
    var at by remember { mutableStateOf(old?.atMillis ?: Calendar.getInstance().apply { set(Calendar.HOUR_OF_DAY, 12); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis) }
    var unit by remember { mutableStateOf(FuelLog.unit(vehicle)) }
    var amount by remember { mutableStateOf(shown(old?.qty)) }
    var paid by remember { mutableStateOf(shown(old?.inr)) }
    var km by remember { mutableStateOf(shown(old?.km)) }
    var full by remember { mutableStateOf(old?.full ?: true) }
    var missed by remember { mutableStateOf(old?.missed ?: false) }
    var wrong by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var removing by remember { mutableStateOf(false) }

    fun send(fields: Map<String, Any?>, said: String) {
        busy = true; wrong = ""
        scope.launch { try { onSave(fields, said)?.let { wrong = it } } finally { busy = false } }
    }
    GlassDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text((if (old == null) "Add fuel: " else "Change fuel: ") + vehicle.str("title")) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = {
                    val c = Calendar.getInstance().apply { timeInMillis = at }
                    android.app.DatePickerDialog(ctx, { _, y, m, d -> at = Calendar.getInstance().apply { clear(); set(y, m, d, 12, 0) }.timeInMillis },
                        c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH)).show()
                }, modifier = Modifier.fillMaxWidth()) { Text("Day: " + fmt.format(Date(at))) }
                // One vehicle has one kind of fuel amount; it can be chosen until something is logged.
                if (others.isEmpty()) ChoiceChips(FuelLog.Unit.values().map { it.label }, unit.label, onSelect = { l -> unit = FuelLog.Unit.values().first { it.label == l } })
                GlassInputField(amount, { amount = typed(it) }, label = { Text("How much (${unit.id})") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                GlassInputField(paid, { paid = typed(it) }, label = { Text("Paid (₹)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                GlassInputField(km, { km = typed(it) }, label = { Text("Meter reading (km)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                Tick(if (unit == FuelLog.Unit.KWH) "Charged to full" else "Filled to full", full) { full = it }
                Tick("I forgot to write down the fill before this one", missed) { missed = it }
                if (wrong.isNotEmpty()) Text(wrong, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                if (old != null) TextButton(enabled = !busy, onClick = {
                    if (removing) send(mapOf("fuel.${old.id}" to FieldValue.delete()), "Fuel entry removed.") else removing = true
                }) { Text(if (removing) "Tap again to remove it" else "Remove this entry", color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(enabled = !busy, onClick = {
                val reading = km.toDoubleOrNull()
                val f = FuelLog.Fill(old?.id ?: java.util.UUID.randomUUID().toString().replace("-", "").take(16), at, reading, amount.toDoubleOrNull() ?: 0.0, paid.toDoubleOrNull() ?: 0.0, full, missed)
                val problem = if (km.isNotBlank() && reading == null) "Check the meter reading." else FuelLog.problem(f, others, System.currentTimeMillis())
                if (problem != null) wrong = problem
                else send(mapOf("fuel.${f.id}" to FuelLog.fields(f), "fuelUnit" to unit.id) + FuelLog.tooOld(others + f).filter { it != f.id }.associate { "fuel.$it" to FieldValue.delete() }, "Fuel saved.")
            }) { Text(if (busy) "Saving…" else "Save") }
        },
        dismissButton = { TextButton(enabled = !busy, onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
private fun Tick(label: String, on: Boolean, change: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().clickable { change(!on) }, verticalAlignment = Alignment.CenterVertically) {
        Checkbox(checked = on, onCheckedChange = null, modifier = Modifier.padding(8.dp)); Text(label, Modifier.weight(1f))
    }
}
