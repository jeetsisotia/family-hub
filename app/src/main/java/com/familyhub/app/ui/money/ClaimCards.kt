package com.familyhub.app.ui.money

import android.app.DatePickerDialog
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.InsuranceClaims
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.launch
import java.util.Calendar

private fun rs(paise: Long) = "₹" + String.format(java.util.Locale("en", "IN"), "%,.2f", paise / 100.0)

/** Every open claim: where it stands, what is still to come, its dated steps, and the next step. Gives no advice on the claim itself. */
@Composable
fun ClaimCards(records: List<Rec>, onFields: suspend (Rec, Map<String, Any?>) -> Unit) {
    val live = records.filter { it["isDeleted"] != true }
    if (live.isEmpty()) return
    val claims = live.map { it to InsuranceClaims.claimOf(it) }.sortedByDescending { it.second.last?.atMillis ?: Long.MAX_VALUE }
    val waiting = InsuranceClaims.needsAction(claims.map { it.second }, System.currentTimeMillis()).map { it.id }.toSet()
    var stepFor by remember { mutableStateOf<Rec?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        claims.filter { it.second.status != InsuranceClaims.Status.CLOSED }.forEach { (rec, c) ->
            GlassCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(rec.str("title").ifBlank { "Claim" }, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    Text(c.status?.label ?: "Not filed yet", style = MaterialTheme.typography.bodyMedium)
                    val pending = InsuranceClaims.pendingPaise(c)
                    if (pending > 0) Text("Still to come: ${rs(pending)}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                    InsuranceClaims.notCoveredPaise(c)?.takeIf { it > 0 && c.amounts.claimedPaise > 0 }?.let { Text("Not approved: ${rs(it)}", style = MaterialTheme.typography.bodySmall) }
                    if (c.id in waiting) Text(
                        if (c.status == InsuranceClaims.Status.DOCUMENTS_REQUESTED) "The insurer asked for documents." else "Approved more than 30 days ago and not fully received.",
                        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error
                    )
                    InsuranceClaims.amountProblems(c).forEach { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
                    c.history.forEach { e ->
                        Text("${formatDate(e.atMillis)}: ${e.status.label}" + if (e.note.isNotBlank()) " (${e.note})" else "", style = MaterialTheme.typography.bodySmall)
                    }
                    OutlinedButton(onClick = { stepFor = rec }, modifier = Modifier.fillMaxWidth()) { Text("Add the next step") }
                }
            }
        }
    }
    stepFor?.let { opened ->
        // The newest copy of the claim, so a step added on another phone counts.
        val rec = live.firstOrNull { it["id"] == opened["id"] } ?: opened
        ClaimStepDialog(rec, onDismiss = { stepFor = null }) { fields -> onFields(rec, fields); stepFor = null }
    }
}

@Composable
private fun ClaimStepDialog(rec: Rec, onDismiss: () -> Unit, onSave: suspend (Map<String, Any?>) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val claim = InsuranceClaims.claimOf(rec)
    val options = InsuranceClaims.next(claim.status).toList()
    var chosen by remember { mutableStateOf<InsuranceClaims.Status?>(null) }
    val status = chosen?.takeIf { it in options } ?: options.singleOrNull()
    var at by remember { mutableStateOf(com.familyhub.app.ui.modules.noonToday()) }
    var note by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    // One id for one step: a second tap or a retry writes the same step again, never a second one.
    val id = remember { "s" + java.util.UUID.randomUUID().toString().replace("-", "").take(12) }
    AlertDialog(
        onDismissRequest = onDismiss, title = { Text("Next step") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                options.forEach { s ->
                    FilterChip(selected = status == s, onClick = { chosen = s }, label = { Text(s.label) })
                }
                TextButton(onClick = {
                    val c = Calendar.getInstance().apply { timeInMillis = at }
                    DatePickerDialog(context, { _, y, m, d -> at = Calendar.getInstance().apply { clear(); set(y, m, d, 12, 0, 0) }.timeInMillis },
                        c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH)).show()
                }) { Text("Date: ${formatDate(at)}") }
                OutlinedTextField(value = note, onValueChange = { note = it.take(200) }, label = { Text("Note (optional)") }, modifier = Modifier.fillMaxWidth())
                error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
            }
        },
        confirmButton = {
            TextButton(enabled = status != null && !saving, onClick = {
                val (fields, why) = InsuranceClaims.step(rec, status!!, at, note, System.currentTimeMillis(), id)
                if (fields == null) error = why
                else {
                    saving = true
                    scope.launch {
                        try { onSave(fields + ("updatedAt" to System.currentTimeMillis())) }
                        catch (e: kotlinx.coroutines.CancellationException) { throw e }
                        catch (e: Exception) { error = "Not saved: " + (e.message ?: "try again"); saving = false }
                    }
                }
            }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
