package com.familyhub.app.ui.money

import com.familyhub.app.ui.common.asciiDigits
import android.app.DatePickerDialog
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.money.Investments
import com.familyhub.app.money.Ledger
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.hub.itemsInSpace
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.noonToday
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.launch
import java.util.Calendar

private val Gain = Color(0xFF1B8A3A)
private val Loss = Color(0xFFD93025)
private val Muted = Color(0xFF8A8A8E)

private fun rs(p: Long) = inr(Ledger.rupees(p))
private fun pct(x: Double) = String.format(java.util.Locale.ROOT, "%.1f%%", x * 100)

/** Where an entry came from, shown on every entry so a typed-in figure is never taken for a bank record. */
private fun sourceLabel(s: Investments.Source) =
    if (s == Investments.Source.VERIFIED) "Imported from your bank SMS or statement" else "Entered by you"

@Composable
private fun InvStat(label: String, value: String, modifier: Modifier = Modifier, color: Color = Color.Unspecified) {
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f), maxLines = 1)
        Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = color, maxLines = 1)
    }
}

/** Returns line for a holding or the whole portfolio: never a rate that cannot be worked out from dated entries. */
@Composable
private fun ReturnLine(s: Investments.Summary) {
    val text = when {
        s.valuePaise == null -> "Add the current value and its date to see the return."
        s.entries.isEmpty() -> "Add or link the money you put in to see the return."
        s.xirr == null -> "Return not shown: the value must be dated on or after the last entry."
        else -> "Return ${pct(s.xirr)} a year (XIRR from ${s.entries.size} dated entr${if (s.entries.size == 1) "y" else "ies"} and your value on ${formatDate(s.valueAtMillis)})"
    }
    Text(text, style = MaterialTheme.typography.bodySmall)
    if (s.manualCount > 0) Text(
        "${s.manualCount} of ${s.entries.size} entr${if (s.entries.size == 1) "y was" else "ies were"} entered by you, not imported; the current value is always your own figure.",
        style = MaterialTheme.typography.labelSmall, color = Muted
    ) else if (s.valuePaise != null) Text("The current value is your own figure (no prices are fetched).", style = MaterialTheme.typography.labelSmall, color = Muted)
}

/** Investments overview: value, money in and out, return and allocation, from real dated entries only. */
@Composable
fun InvestmentsScreen(env: AppEnv) {
    val holdings = env.itemsInSpace().filter(Investments::isHolding).sortedBy { it.str("title").lowercase() }
    val ledger = env.data["expenses"].orEmpty()
    val sums = remember(holdings, ledger) { holdings.map { Investments.summary(it, ledger) } }
    val alloc = remember(holdings) { Investments.allocation(holdings) }
    var editing by remember { mutableStateOf<Map<String, Any?>?>(null) }
    editing?.let { h -> HoldingEditor(env, h.takeIf { it.isNotEmpty() }) { editing = null } }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Investments", onBack = env.onBack, compact = true) { TextButton(onClick = { editing = emptyMap() }) { Text("Add") } }
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (holdings.isEmpty()) item {
                Text("Add an investment (a SIP, FD, PPF, NPS, stocks, gold…) with its current value. Then link the SIP debits found in your bank SMS, or enter what you put in, to see money in, gain and the yearly return.",
                    style = MaterialTheme.typography.bodySmall)
            } else item {
                val valued = sums.filter { it.valuePaise != null }
                GlassCard(Modifier.fillMaxWidth(), strong = true) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row {
                            InvStat("Current value", rs(valued.sumOf { it.valuePaise ?: 0L }), Modifier.weight(1f))
                            InvStat("Put in", rs(sums.sumOf { it.investedPaise }), Modifier.weight(1f))
                            InvStat("Taken out", rs(sums.sumOf { it.withdrawnPaise }), Modifier.weight(1f))
                        }
                        val gain = valued.sumOf { it.gainPaise ?: 0L }
                        if (valued.isNotEmpty()) Text("Gain on investments with a value: ${rs(gain)}", color = if (gain >= 0) Gain else Loss, style = MaterialTheme.typography.bodyMedium)
                        if (valued.size < sums.size) Text("${sums.size - valued.size} without a current value are not in the value or gain.", style = MaterialTheme.typography.labelSmall, color = Muted)
                    }
                }
            }
            if (alloc.size > 1) item {
                val total = alloc.sumOf { it.second }.coerceAtLeast(1L)
                GlassCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("ALLOCATION (by the values you entered)", style = MaterialTheme.typography.labelMedium)
                        alloc.forEach { (kind, p) ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(kind, Modifier.weight(1f)); Text("${rs(p)} • ${Math.round(p * 100.0 / total)}%", style = MaterialTheme.typography.labelMedium)
                            }
                            LinearProgressIndicator(progress = { (p.toFloat() / total).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
                        }
                    }
                }
            }
            items(holdings.indices.toList()) { i ->
                val h = holdings[i]; val s = sums[i]
                GlassCard(Modifier.fillMaxWidth(), onClick = { env.navigate("inv:" + Ledger.instrumentRouteKey(h)) }) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row { Text(h.str("title"), fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f)); Text(h.str("kind").ifBlank { "Other" }, style = MaterialTheme.typography.labelSmall) }
                        Text((s.valuePaise?.let { "Value ${rs(it)} on ${formatDate(s.valueAtMillis)} • " } ?: "No current value • ") + "put in ${rs(s.investedPaise)}" +
                            (if (s.withdrawnPaise > 0) " • taken out ${rs(s.withdrawnPaise)}" else ""), style = MaterialTheme.typography.bodySmall)
                        s.gainPaise?.let { Text("Gain ${rs(it)}" + (s.xirr?.let { x -> " • ${pct(x)} a year" } ?: ""), color = if (it >= 0) Gain else Loss, style = MaterialTheme.typography.labelMedium) }
                        Text("${s.verifiedCount} imported • ${s.manualCount} entered by you", style = MaterialTheme.typography.labelSmall, color = Muted)
                    }
                }
            }
        }
    }
}

/** One investment: its dated entries (each marked imported or entered by you), return, and ways to add money in or out. */
@Composable
fun InvestmentDetailScreen(env: AppEnv, key: String) {
    val holding = Ledger.instrumentForRoute(env.data["items"].orEmpty(), Investments.TYPE, key) ?: run { Text("Investment not found", Modifier.padding(24.dp)); return }
    val private = Ledger.isPersonal(holding)
    val ledger = env.data["expenses"].orEmpty()
    val s = remember(holding, ledger) { Investments.summary(holding, ledger) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var adding by remember { mutableStateOf<Boolean?>(null) }   // false = money in, true = money out
    var linking by remember { mutableStateOf(false) }
    var editingHolding by remember { mutableStateOf(false) }
    if (editingHolding) HoldingEditor(env, holding) { editingHolding = false }
    fun toast(t: String) = android.widget.Toast.makeText(context, t, android.widget.Toast.LENGTH_LONG).show()
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = holding.str("title").ifBlank { "Investment" }, onBack = env.onBack, compact = true) { TextButton(onClick = { editingHolding = true }) { Text("Edit") } }
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            item {
                GlassCard(Modifier.fillMaxWidth(), strong = true) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row {
                            InvStat("Current value", s.valuePaise?.let(::rs) ?: "—", Modifier.weight(1f))
                            InvStat("Put in", rs(s.investedPaise), Modifier.weight(1f))
                            InvStat("Gain", s.gainPaise?.let(::rs) ?: "—", Modifier.weight(1f), color = s.gainPaise?.let { if (it >= 0) Gain else Loss } ?: Color.Unspecified)
                        }
                        ReturnLine(s)
                    }
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilledTonalButton(onClick = { linking = true }) { Text("Link a bank debit") }
                    OutlinedButton(onClick = { adding = false }) { Text("Add money in") }
                    OutlinedButton(onClick = { adding = true }) { Text("Money out") }
                }
            }
            item { Text("ENTRIES (oldest first)", style = MaterialTheme.typography.labelMedium) }
            if (s.entries.isEmpty()) item { Text("No entries yet. Link the SIP or deposit debits from your bank SMS, or add what you put in by hand.", style = MaterialTheme.typography.bodySmall) }
            items(s.entries) { e ->
                Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(formatDate(e.atMillis) + " • " + if (e.withdrawal) "Taken out" else "Put in", style = MaterialTheme.typography.bodyMedium)
                        Text(sourceLabel(e.source), style = MaterialTheme.typography.labelSmall,
                            color = if (e.source == Investments.Source.VERIFIED) Gain else Muted)
                    }
                    Text((if (e.withdrawal) "+" else "−") + rs(e.paise), fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
    adding?.let { out ->
        ManualFlowDialog(out, onDismiss = { adding = null }) { amount, at ->
            adding = null
            val data = Investments.manualEntry(holding, out, amount, at, env.uid, env.profile.name, System.currentTimeMillis()) + mapOf("familyId" to env.familyId, "createdByUid" to env.uid)
            scope.launch {
                try { env.repo.saveScoped(env.familyId, env.uid, "expenses", null, data, private) }
                catch (e: Exception) { toast("Not saved: " + (e.message ?: "try again")) }
            }
        }
    }
    if (linking) {
        // Same space only: a private investment links only your own "Only me" entries, a shared one only shared entries.
        val candidates = remember(ledger, holding) { Investments.linkCandidates(holding, ledger.filter { Ledger.isPersonal(it) == private }).take(30) }
        AlertDialog(
            onDismissRequest = { linking = false },
            title = { Text("Link a bank debit") },
            text = {
                if (candidates.isEmpty()) Text("No unlinked debits in this space. Add the money by hand instead.")
                else LazyColumn(Modifier.heightIn(max = 420.dp)) {
                    items(candidates) { r ->
                        Column(Modifier.fillMaxWidth().clickable {
                            linking = false
                            scope.launch {
                                try { env.repo.setFieldsScoped(env.familyId, env.uid, "expenses", r, Investments.linkFields(holding, System.currentTimeMillis())) }
                                catch (e: Exception) { toast("Not linked: " + (e.message ?: "try again")) }
                            }
                        }.padding(vertical = 8.dp)) {
                            Text(r.str("title").ifBlank { "Payment" } + " • " + inr((r["amountInr"] as? Number)?.toDouble() ?: 0.0), style = MaterialTheme.typography.bodyMedium)
                            Text(formatDate(r.lng("dateMillis")) + " • " + sourceLabel(Investments.sourceOf(r)), style = MaterialTheme.typography.labelSmall, color = Muted)
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { linking = false }) { Text("Close") } }
        )
    }
}

@Composable
private fun ManualFlowDialog(withdrawal: Boolean, onDismiss: () -> Unit, onSave: (Double, Long) -> Unit) {
    val context = LocalContext.current
    var amount by rememberSaveable { mutableStateOf("") }
    var at by rememberSaveable { mutableLongStateOf(noonToday()) }
    val value = amount.toDoubleOrNull()?.takeIf { it.isFinite() && it > 0 }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (withdrawal) "Money taken out" else "Money put in") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                GlassInputField(value = amount, onValueChange = { v -> amount = v.asciiDigits().filter { it.isDigit() || it == '.' }.take(12) }, singleLine = true,
                    label = { Text("Amount (₹)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth())
                TextButton(onClick = {
                    val c = Calendar.getInstance().apply { timeInMillis = at }
                    DatePickerDialog(context, { _, y, m, d -> at = Calendar.getInstance().apply { clear(); set(y, m, d, 12, 0, 0) }.timeInMillis },
                        c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH)).show()
                }) { Text("Date: " + formatDate(at)) }
                Text("Saved as entered by you (not a bank record). " + if (withdrawal) "It is not counted as income." else "It is counted as saving, not spending.",
                    style = MaterialTheme.typography.labelSmall)
            }
        },
        confirmButton = { TextButton(enabled = value != null, onClick = { value?.let { onSave(it, at) } }) { Text("Save") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

/** Add or edit a holding. The current value is the person's own figure with its date; new holdings are "Only me" unless shared. */
@Composable
private fun HoldingEditor(env: AppEnv, existing: Map<String, Any?>?, onDone: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var title by rememberSaveable { mutableStateOf(existing?.str("title").orEmpty()) }
    var kind by rememberSaveable { mutableStateOf(existing?.str("kind")?.ifBlank { null } ?: Investments.KINDS.first()) }
    var provider by rememberSaveable { mutableStateOf(existing?.str("provider").orEmpty()) }
    var value by rememberSaveable { mutableStateOf((existing?.get("currentValueInr") as? Number)?.toDouble()?.let { Ledger.round2(it).toString() }.orEmpty()) }
    var valueAt by rememberSaveable { mutableLongStateOf(existing?.lng("valueDateMillis") ?: noonToday()) }
    var shared by rememberSaveable { mutableStateOf(existing?.let { !Ledger.isPersonal(it) } ?: false) }
    var kindMenu by remember { mutableStateOf(false) }
    val amount = value.toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0 }
    fun save(deleted: Boolean = false) {
        val now = System.currentTimeMillis()
        val data = mutableMapOf<String, Any?>("type" to Investments.TYPE, "title" to title.trim(), "kind" to kind, "provider" to provider.trim(),
            "currentValueInr" to amount, "valueDateMillis" to if (amount != null) valueAt else null, "isDeleted" to deleted,
            "familyId" to env.familyId, "memberUid" to env.uid, "memberName" to env.profile.name, "updatedAt" to now)
        if (existing == null) { data["createdAt"] = now; data["createdByUid"] = env.uid }
        onDone()
        scope.launch {
            try {
                if (deleted && existing != null) env.repo.setFieldScoped(env.familyId, env.uid, "items", existing, "isDeleted", true)
                else env.repo.saveScoped(env.familyId, env.uid, "items", existing, data, !shared || env.familyId.isBlank())
            } catch (e: Exception) {
                android.widget.Toast.makeText(context, "Not saved: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show()
            }
        }
    }
    AlertDialog(
        onDismissRequest = onDone,
        title = { Text(if (existing == null) "Add an investment" else "Edit investment") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                GlassInputField(value = title, onValueChange = { title = it.take(80) }, singleLine = true, label = { Text("Name (for example Axis Bluechip SIP)") }, modifier = Modifier.fillMaxWidth())
                Box {
                    OutlinedButton(onClick = { kindMenu = true }, modifier = Modifier.fillMaxWidth()) { Text("Type: $kind") }
                    DropdownMenu(expanded = kindMenu, onDismissRequest = { kindMenu = false }) {
                        Investments.KINDS.forEach { k -> DropdownMenuItem(text = { Text(k) }, onClick = { kind = k; kindMenu = false }) }
                    }
                }
                GlassInputField(value = provider, onValueChange = { provider = it.take(80) }, singleLine = true, label = { Text("Bank, fund house or broker") }, modifier = Modifier.fillMaxWidth())
                GlassInputField(value = value, onValueChange = { v -> value = v.asciiDigits().filter { it.isDigit() || it == '.' }.take(14) }, singleLine = true,
                    label = { Text("Current value (₹, your own figure)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth())
                TextButton(onClick = {
                    val c = Calendar.getInstance().apply { timeInMillis = valueAt }
                    DatePickerDialog(context, { _, y, m, d -> valueAt = Calendar.getInstance().apply { clear(); set(y, m, d, 12, 0, 0) }.timeInMillis },
                        c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH)).show()
                }) { Text("Value as of " + formatDate(valueAt)) }
                if (env.familyId.isNotBlank()) Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Share with the family", Modifier.weight(1f)); Switch(checked = shared, onCheckedChange = { shared = it })
                }
                Text(if (shared) "The family can see this investment and its entries." else "Only you can see this investment and its entries.",
                    style = MaterialTheme.typography.labelSmall)
            }
        },
        confirmButton = { TextButton(enabled = title.isNotBlank(), onClick = { save() }) { Text("Save") } },
        dismissButton = {
            Row {
                if (existing != null) TextButton(onClick = { save(deleted = true) }) { Text("Delete", color = Loss) }
                TextButton(onClick = onDone) { Text("Cancel") }
            }
        }
    )
}
