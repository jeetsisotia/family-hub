package com.familyhub.app.ui.health

import android.widget.Toast
import androidx.compose.foundation.layout.*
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
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.MedicineDoses
import com.familyhub.app.health.MedicineLedger
import com.familyhub.app.health.MedicineModel
import com.familyhub.app.health.MedicinePacks
import com.familyhub.app.health.inventory.Qty
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.asciiDigits
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.math.BigDecimal

/** Each active medicine's count and unopened packs, with a way to add a bought pack without retyping the total. */
@Composable
internal fun MedicinePacksCard(env: AppEnv, meds: List<Rec>) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val access by com.familyhub.app.family.AccessState.flow.collectAsState()
    var adding by remember(env.uid) { mutableStateOf<Rec?>(null) }
    var removing by remember(env.uid) { mutableStateOf<Pair<Rec, MedicinePacks.Pack>?>(null) }
    // The person's own "Only me" records can always be changed; shared ones need Edit access to Health.
    fun mayChange(m: Rec) = com.familyhub.app.health.DoseRights.mayChange(m[PRIVATE_FLAG] == true, access.canEdit("health"))

    fun write(med: Rec, change: (Map<String, Any?>) -> Map<String, Any?>?) {
        scope.launch {
            try {
                val ref = env.repo.docRef(env.familyId, env.uid, "items", med) ?: error("This medicine has no saved record.")
                if (MedicineDoses.update(ref, change) == MedicineDoses.Outcome.QUEUED_OFFLINE)
                    Toast.makeText(context, "Saved on this phone; it syncs when you are online.", Toast.LENGTH_SHORT).show()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Toast.makeText(context, "Could not save: " + (e.message ?: "check the internet"), Toast.LENGTH_SHORT).show()
            }
        }
    }

    adding?.let { med ->
        BoughtDialog(med, onDismiss = { adding = null }) { qty, expiry, unit, id ->
            adding = null
            write(med) { doc -> MedicinePacks.bought(doc, qty, expiry, unit, System.currentTimeMillis(), id) }
        }
    }
    removing?.let { (med, pack) ->
        GlassDialog(
            onDismissRequest = { removing = null },
            title = { Text("Remove this pack?") },
            text = { Text("The pack is taken off the list. Your count stays the same: if you threw medicine away, correct the count in the medicine.") },
            confirmButton = { TextButton(onClick = { removing = null; write(med) { MedicinePacks.gone(it, pack.id) } }) { Text("Remove") } },
            dismissButton = { TextButton(onClick = { removing = null }) { Text("Cancel") } }
        )
    }

    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Stock and packs", fontWeight = FontWeight.SemiBold)
            meds.forEach { m ->
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(m.str("title"), style = MaterialTheme.typography.bodyMedium)
                            Text(
                                MedicineLedger.stockOf(m)?.let { "${amount(it)} ${MedicineModel.unit(m)} left" } ?: "Stock not counted",
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                        if (mayChange(m)) TextButton(onClick = { adding = m }) { Text("Bought more") }
                    }
                    MedicinePacks.spare(m).forEach { p ->
                        Text(
                            "Spare pack" + (if (p.quantity.isNotBlank()) " of ${p.quantity} ${p.unit}" else "") +
                                (if (p.expiry.isNotBlank()) " • expiry ${p.expiry}" else " • no expiry date"),
                            style = MaterialTheme.typography.bodySmall
                        )
                        if (mayChange(m)) Row {
                            TextButton(onClick = { write(m) { MedicinePacks.open(it, p.id) } }) { Text("Using this now") }
                            TextButton(onClick = { removing = m to p }) { Text("Remove") }
                        }
                    }
                }
            }
        }
    }
}

private fun amount(v: Double) = Qty.text(BigDecimal(v.toString()))

@Composable
private fun BoughtDialog(med: Rec, onDismiss: () -> Unit, onSave: (qty: String, expiry: String, unit: String, id: String) -> Unit) {
    // One id for this purchase, so a repeated tap or retry can never add it twice.
    val id = remember { "pk-" + java.util.UUID.randomUUID().toString().take(12) }
    var qty by remember { mutableStateOf("") }
    var expiry by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    val counted = MedicinePacks.counted(med)
    val unit = MedicineModel.unit(med)
    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text("Bought more ${med.str("title")}") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (counted) {
                    GlassInputField(
                        value = qty, onValueChange = { qty = it.asciiDigits().filter { c -> c.isDigit() || c == '.' }.take(12); problem = null },
                        label = { Text("How much you bought ($unit)") }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                        keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Decimal)
                    )
                    val now = MedicineLedger.stockOf(med)
                    val add = Qty.parse(qty)
                    if (now != null && add != null)
                        Text("${amount(now)} now + ${Qty.text(add)} = ${Qty.text(BigDecimal(now.toString()) + add)} $unit", style = MaterialTheme.typography.bodySmall)
                } else Text("This medicine has no stock count, so only the pack's date is saved. To count it, enter what is left in the medicine.", style = MaterialTheme.typography.bodySmall)
                GlassInputField(
                    value = expiry, onValueChange = { expiry = it.asciiDigits().take(10); problem = null },
                    label = { Text("Expiry on the pack, month/year" + if (counted) " (optional)" else "") }, singleLine = true, modifier = Modifier.fillMaxWidth()
                )
                problem?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
            }
        },
        confirmButton = {
            TextButton(onClick = { val p = MedicinePacks.problem(med, qty, expiry, unit); if (p != null) problem = p else onSave(qty, expiry, unit, id) }) { Text("Add") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
