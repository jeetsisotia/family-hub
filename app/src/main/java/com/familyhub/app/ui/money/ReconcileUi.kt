package com.familyhub.app.ui.money

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.Reconciliation
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.formatDate

private val RMuted = Color(0xFF8A8A8E)
private fun rr(p: Long) = inr(Ledger.rupees(p))

/** An action the reconciliation sheet offers: a label and where it goes. */
data class ReconcileAction(val label: String, val route: String)

/**
 * Guided reconciliation (2.2): the reported amount and date, the app's amount for that same date, the exact difference,
 * likely causes with the entries behind them, and actions. A balance adjustment is offered last and only through a
 * confirmation that shows amount, date, reason and the balance before and after. Nothing changes until confirmed.
 */
@Composable
fun ReconcileSheet(
    env: AppEnv,
    title: String,
    what: String,
    report: Reconciliation.Report,
    actions: List<ReconcileAction>,
    preview: Reconciliation.AdjustmentPreview?,
    onAdjust: ((Reconciliation.AdjustmentPreview) -> Unit)?,
    onDismiss: () -> Unit
) {
    var confirm by remember { mutableStateOf(false) }
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            LazyColumn(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                item { Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
                item {
                    GlassCard(Modifier.fillMaxWidth(), strong = true) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("On ${formatDate(report.reportedAt)}", style = MaterialTheme.typography.labelMedium)
                            Row { Text("Reported $what", Modifier.weight(1f)); Text(rr(report.reportedPaise), fontWeight = FontWeight.SemiBold) }
                            Row { Text("App's $what for that date", Modifier.weight(1f)); Text(rr(report.calculatedPaise), fontWeight = FontWeight.SemiBold) }
                            HorizontalDivider()
                            Row {
                                Text("Difference", Modifier.weight(1f), fontWeight = FontWeight.Bold)
                                Text(if (report.matches) "None" else (if (report.differencePaise > 0) "+" else "−") + rr(kotlin.math.abs(report.differencePaise)),
                                    fontWeight = FontWeight.Bold, color = if (report.matches) Color(0xFF1B8A3A) else Color(0xFFD93025))
                            }
                            Text("This compares the amount reported for that date. Today's figure on the account screen can differ because of later entries.",
                                style = MaterialTheme.typography.labelSmall, color = RMuted)
                        }
                    }
                }
                if (report.causes.isNotEmpty()) item { Text("LIKELY CAUSES (check each; nothing is changed for you)", style = MaterialTheme.typography.labelMedium) }
                items(report.causes) { c ->
                    var open by remember(c.kind) { mutableStateOf(false) }
                    GlassCard(Modifier.fillMaxWidth(), onClick = if (c.evidence.isEmpty()) null else ({ open = !open })) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(c.title, fontWeight = FontWeight.SemiBold)
                            Text(c.detail, style = MaterialTheme.typography.bodySmall)
                            if (c.evidence.isNotEmpty()) Text(if (open) "Hide entries" else "Show ${c.evidence.size} entr${if (c.evidence.size == 1) "y" else "ies"}",
                                style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                            if (open) c.evidence.forEach { t -> EntryLine(env, t) }
                        }
                    }
                }
                if (report.relevant.isNotEmpty()) {
                    item { Text("ENTRIES AROUND THAT DATE", style = MaterialTheme.typography.labelMedium) }
                    items(report.relevant.take(40)) { t -> EntryLine(env, t) }
                }
                if (actions.isNotEmpty()) item {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("WHAT YOU CAN DO", style = MaterialTheme.typography.labelMedium)
                        actions.forEach { a -> OutlinedButton(onClick = { onDismiss(); env.navigate(a.route) }, modifier = Modifier.fillMaxWidth()) { Text(a.label) } }
                    }
                }
                if (preview != null && onAdjust != null) item {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("If the bank's figure is right and the causes above are checked, you can record the difference as an adjustment (kept apart from income and spending).",
                            style = MaterialTheme.typography.labelSmall, color = RMuted)
                        TextButton(onClick = { confirm = true }) { Text("Record an adjustment of ${rr(preview.amountPaise)}…") }
                    }
                }
                item { TextButton(onClick = onDismiss) { Text("Close") } }
            }
        }
    }
    if (confirm && preview != null && onAdjust != null) {
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text("Record this adjustment?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Amount: " + (if (preview.amountPaise >= 0) "+" else "−") + rr(kotlin.math.abs(preview.amountPaise)))
                    Text("Date: " + formatDate(preview.dateMillis))
                    Text("Balance before: ${rr(preview.beforePaise)}")
                    Text("Balance after: ${rr(preview.afterPaise)}")
                    Text("Reason: ${preview.reason}", style = MaterialTheme.typography.bodySmall)
                    Text("Saved once per report: confirming again does not add another. It can be deleted later from the account's entries.",
                        style = MaterialTheme.typography.labelSmall, color = RMuted)
                }
            },
            confirmButton = { TextButton(onClick = { confirm = false; onAdjust(preview); onDismiss() }) { Text("Record adjustment", fontWeight = FontWeight.Bold) } },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } }
        )
    }
}

@Composable
private fun EntryLine(env: AppEnv, t: Rec) {
    val id = (t["id"] as? String).orEmpty()
    Row(Modifier.fillMaxWidth().clickable(enabled = id.isNotBlank()) { env.navigate("txn:" + id) }.padding(vertical = 4.dp)) {
        Column(Modifier.weight(1f)) {
            Text((t["title"] as? String).orEmpty().ifBlank { "Entry" }, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
            Text(listOfNotNull(formatDate((t["dateMillis"] as? Number)?.toLong()), Ledger.type(t).lowercase().replaceFirstChar { it.uppercase() },
                com.familyhub.app.money.Recategorize.sourceOf(t).ifBlank { "no account or card" }).joinToString(" • "),
                style = MaterialTheme.typography.labelSmall, color = RMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Text(inr(Ledger.amount(t)), style = MaterialTheme.typography.labelMedium)
    }
}
