package com.familyhub.app.ui.money

import com.familyhub.app.ui.common.asciiDigits
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassBottomSheet
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.EmiLink
import com.familyhub.app.money.Ledger
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.num
import com.familyhub.app.ui.modules.str

/**
 * D08 (UAT of build 244): linking a bank transaction to a loan EMI and back. Nothing here creates an entry: the
 * changes come from [EmiLink] and are written together, so a link never leaves two entries counting.
 */

/** The record with the given fields applied (what it will look like after a change). */
private fun Rec.with(fields: Map<String, Any?>): Rec = HashMap(this).also { it.putAll(fields) }

/**
 * Changes from several plans on the same records, merged per record (later plans win), in the order first seen.
 */
private fun combine(vararg plans: EmiLink.Plan): List<Pair<Rec, Map<String, Any?>>> {
    val order = LinkedHashMap<String, Pair<Rec, LinkedHashMap<String, Any?>>>()
    for (p in plans) for (c in p.changes) {
        val id = Ledger.id(c.rec)
        val slot = order.getOrPut(id) { c.rec to LinkedHashMap() }
        slot.second.putAll(c.fields)
    }
    return order.values.map { it.first to (it.second as Map<String, Any?>) }
}

@Composable
private fun SectionLabel(text: String) {
    Text(text, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
        modifier = Modifier.padding(top = 10.dp, bottom = 4.dp))
}

private fun statusText(s: String): String = when (s) {
    "PAID" -> "Paid"; "PARTIAL" -> "Part paid"; "OVERDUE" -> "Overdue"; "DUE" -> "Due soon"; else -> "Upcoming"
}

/** One line about a payment: title, date, account and amount. */
@Composable
private fun PaymentLine(t: Rec, note: String? = null, onClick: (() -> Unit)? = null, trailing: @Composable (() -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 6.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(t.str("title").ifBlank { "(untitled)" }, maxLines = 1, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.Medium)
            Text(
                listOf(formatDate(t.lng("dateMillis")), t.str("account").ifBlank { t.str("card").takeIf { it != "None" }.orEmpty() })
                    .filter { it.isNotBlank() }.joinToString(" · "),
                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
            )
            if (note != null) Text(note, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
        }
        Text(inr(t.num("amountInr") ?: 0.0), fontWeight = FontWeight.SemiBold)
        if (trailing != null) { Spacer(Modifier.width(6.dp)); trailing() }
    }
}

@Composable
private fun CannotLink(problem: String?, onDismiss: () -> Unit) {
    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text("Can't link this") },
        text = { Text(problem ?: "This entry cannot be linked.") },
        confirmButton = { TextButton(onClick = onDismiss) { Text("OK") } }
    )
}

/** "Link ₹20,660 as EMI 25 of KIA Seltos?" with what else changes. */
@Composable
private fun ConfirmLink(
    txn: Rec, loanTitle: String, inst: Ledger.Installment, tenure: Int, plan: EmiLink.Plan, paidBefore: Double,
    onDismiss: () -> Unit, onConfirm: () -> Unit
) {
    val amount = txn.num("amountInr") ?: 0.0
    val merged = plan.changes.drop(1).map { it.rec }
    val after = paidBefore + amount
    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text("Link as $loanTitle EMI ${inst.no}/$tenure?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("${txn.str("title").ifBlank { "This payment" }} · ${inr(amount)} · ${formatDate(txn.lng("dateMillis"))}", fontWeight = FontWeight.Medium)
                Text("EMI ${inst.no} is ${inr(inst.emi)}, due ${formatDate(inst.dueMillis)}.", style = MaterialTheme.typography.bodySmall)
                Text("No new entry is added. This bank payment becomes the EMI payment and is counted once.", style = MaterialTheme.typography.bodySmall)
                if (merged.isNotEmpty()) Text(
                    "${merged.size} other ${if (merged.size == 1) "entry" else "entries"} for EMI ${inst.no} (" +
                        merged.joinToString { "${it.str("title")}, ${inr(it.num("amountInr") ?: 0.0)}" } +
                        ") will be kept but merged into it, so ${if (merged.size == 1) "it stops" else "they stop"} counting.",
                    style = MaterialTheme.typography.bodySmall
                )
                if (after + 1.0 < inst.emi) Text("Part payment: ${inr(after)} of ${inr(inst.emi)}. EMI ${inst.no} stays open until the rest is linked or paid.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                if (amount > inst.emi + 1.0) Text("This payment is more than the EMI. Check it is not two EMIs or a part prepayment.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                Text("You can remove the link later from the payment.", style = MaterialTheme.typography.labelSmall)
            }
        },
        confirmButton = { TextButton(onClick = onConfirm) { Text("Link", fontWeight = FontWeight.Bold) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

/**
 * From a transaction: choose the loan and the instalment, review, confirm. A transaction already linked here shows
 * its link with Change and Remove.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EmiLinkSheet(
    txn: Rec, loans: List<Rec>, transactions: List<Rec>, byName: String,
    onDismiss: () -> Unit, onApply: (List<Pair<Rec, Map<String, Any?>>>) -> Unit
) {
    val all = remember(transactions, txn) { transactions.filter { Ledger.isPersonal(it) == Ledger.isPersonal(txn) } }
    val now = remember { System.currentTimeMillis() }
    val linked = EmiLink.isBankLinked(txn)
    // When changing a link, the choices are worked out as if the old link were already removed.
    val unlinkPlan = remember(txn, all) { if (linked) EmiLink.unlink(txn, all, now) else null }
    val base: Rec = remember(txn, unlinkPlan) { unlinkPlan?.changes?.firstOrNull()?.fields?.let { txn.with(it) } ?: txn }
    val allBase: List<Rec> = remember(all, unlinkPlan) {
        if (unlinkPlan == null) all else {
            val byId = unlinkPlan.changes.associate { Ledger.id(it.rec) to it.fields }
            all.map { r -> byId[Ledger.id(r)]?.let { r.with(it) } ?: r }
        }
    }
    var changing by remember { mutableStateOf(!linked) }
    var confirmRemove by remember { mutableStateOf(false) }
    var loan by remember { mutableStateOf<Rec?>(null) }
    var pick by remember { mutableStateOf<Ledger.Installment?>(null) }
    val options = remember(base, loans, allBase) { EmiLink.loansFor(base, loans, allBase, now) }
    LaunchedEffect(options) { if (loan == null && options.size == 1) loan = options.first().first }

    if (confirmRemove && unlinkPlan != null && unlinkPlan.ok) {
        GlassDialog(
            onDismissRequest = { confirmRemove = false },
            title = { Text("Remove the EMI link?") },
            text = { Text("This entry goes back to how it was before it was linked. Any entry merged into it counts again, so check the EMI is not left counted twice or unpaid.") },
            confirmButton = { TextButton(onClick = { confirmRemove = false; onApply(combine(unlinkPlan)) }) { Text("Remove link", fontWeight = FontWeight.Bold) } },
            dismissButton = { TextButton(onClick = { confirmRemove = false }) { Text("Cancel") } }
        )
    }
    val chosenLoan = loan
    val chosenInst = pick
    if (chosenLoan != null && chosenInst != null) {
        val status = remember(chosenLoan, allBase) { Ledger.loanStatus(chosenLoan, allBase, now) }
        val plan = remember(chosenLoan, chosenInst, base, allBase) { EmiLink.link(chosenLoan, chosenInst, base, allBase, now, byName) }
        if (!plan.ok) CannotLink(plan.problem) { pick = null }
        else ConfirmLink(base, chosenLoan.str("title"), chosenInst, status.tenure, plan,
            EmiLink.paidTowards(Ledger.id(chosenLoan), chosenInst.no, allBase), { pick = null }) {
            pick = null
            onApply(if (unlinkPlan != null) combine(unlinkPlan, plan) else combine(plan))
        }
    }

    GlassBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 24.dp)) {
            Text(if (linked && !changing) "Linked EMI" else "Link to loan EMI", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            PaymentLine(txn)
            if (linked && !changing) {
                val (lid, no) = EmiLink.linkOf(txn) ?: ("" to 0)
                val title = loans.firstOrNull { Ledger.isPersonal(it) == Ledger.isPersonal(txn) && it.str("id") == lid }?.str("title") ?: txn.str("loan")
                Text("This payment is $title EMI $no." + (txn.str("emiLinkedBy").takeIf { it.isNotBlank() }?.let { " Linked by $it" } ?: "") +
                    (txn.lng("emiLinkedAt")?.let { " on ${formatDate(it)}." } ?: ""), style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(vertical = 8.dp))
                val merged = all.filter { it.str("mergedInto") == Ledger.id(txn) && !it.bool("isDeleted") }
                if (merged.isNotEmpty()) {
                    SectionLabel("MERGED INTO IT (KEPT, NOT COUNTED)")
                    merged.forEach { PaymentLine(it) }
                }
                if (unlinkPlan?.ok != true) {
                    Text(unlinkPlan?.problem ?: "Refresh this payment.", color = MaterialTheme.colorScheme.error)
                    return@Column
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 10.dp)) {
                    OutlinedButton(onClick = { changing = true }) { Text("Change EMI") }
                    OutlinedButton(onClick = { confirmRemove = true }, colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error)) { Text("Remove link") }
                }
                return@Column
            }
            if (options.isEmpty()) {
                Text("Add the loan under Money → Loans & EMIs first.", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(vertical = 8.dp))
                return@Column
            }
            SectionLabel("1. LOAN")
            options.forEach { (l, suggested) ->
                val sel = chosenLoan?.let { Ledger.id(it) == Ledger.id(l) } == true
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable { loan = l }
                        .background(if (sel) MaterialTheme.colorScheme.primary.copy(alpha = 0.10f) else Color.Transparent)
                        .padding(horizontal = 6.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    RadioButton(selected = sel, onClick = { loan = l })
                    Column(Modifier.weight(1f)) {
                        Text(l.str("title"), fontWeight = FontWeight.Medium)
                        Text(suggested?.let { "Suggested: EMI ${it.no}, ${inr(it.emi)} due ${formatDate(it.dueMillis)}" } ?: "No open EMI near this date",
                            style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
            val l = chosenLoan ?: return@Column
            val status = remember(l, allBase) { Ledger.loanStatus(l, allBase, now) }
            val at = base.lng("dateMillis") ?: now
            val suggested = remember(status, base) { EmiLink.instalmentFor(base, status) }
            // Instalments around the payment date: 3 before to 3 after, the suggested one marked.
            val near = remember(status, at) {
                val idx = status.schedule.indexOfFirst { it.dueMillis >= at - 20L * Ledger.DAY }.let { if (it < 0) status.schedule.size - 1 else it }
                status.schedule.subList((idx - 3).coerceAtLeast(0), (idx + 4).coerceAtMost(status.schedule.size))
            }
            SectionLabel("2. EMI")
            LazyColumn(Modifier.fillMaxWidth().heightIn(max = 320.dp)) {
                items(near, key = { it.no }) { inst ->
                    val isSuggested = suggested?.no == inst.no
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(12.dp)).clickable { pick = inst }
                            .background(if (isSuggested) MaterialTheme.colorScheme.primary.copy(alpha = 0.10f) else Color.Transparent)
                            .padding(horizontal = 8.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("${inst.no}/${status.tenure}", Modifier.width(56.dp), fontWeight = FontWeight.SemiBold)
                        Column(Modifier.weight(1f)) {
                            Text("Due ${formatDate(inst.dueMillis)} · ${inr(inst.emi)}")
                            Text(statusText(inst.status) + if (isSuggested) " · suggested" else "", style = MaterialTheme.typography.labelSmall,
                                color = if (inst.status == "PAID") MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f))
                        }
                        Icon(Icons.Outlined.ChevronRight, contentDescription = null)
                    }
                }
            }
            Text("Tap the EMI this payment is for. You review it before anything changes.", style = MaterialTheme.typography.labelSmall,
                modifier = Modifier.padding(top = 6.dp))
        }
    }
}

/**
 * From a loan's EMI calendar: what is paid towards one instalment, bank transactions that may be its payment
 * (suggested by amount, date, account and description), a search over all payments, and Mark paid.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InstalmentSheet(
    loan: Rec, status: Ledger.LoanStatus, inst: Ledger.Installment, transactions: List<Rec>, byName: String,
    onDismiss: () -> Unit, onMarkPaid: () -> Unit, onApply: (List<Pair<Rec, Map<String, Any?>>>) -> Unit
) {
    val all = remember(transactions, loan) { transactions.filter { Ledger.isPersonal(it) == Ledger.isPersonal(loan) } }
    val now = remember { System.currentTimeMillis() }
    val loanId = Ledger.id(loan)
    val payments = remember(all, loanId, inst.no) {
        all.filter { Ledger.live(it) && it.str("mergedInto").isBlank() && EmiLink.linkOf(it) == (loanId to inst.no) }
    }
    val merged = remember(all, payments) { all.filter { Ledger.live(it) && it.str("mergedInto").isNotBlank() && payments.any { p -> Ledger.id(p) == it.str("mergedInto") } } }
    val suggestions = remember(all, inst) { EmiLink.suggestions(loan, inst, all) }
    var query by remember { mutableStateOf("") }
    val found = remember(all, query) {
        val q = query.trim().lowercase()
        if (q.length < 2) emptyList() else all.filter { t ->
            Ledger.live(t) && EmiLink.linkOf(t) == null && t.str("mergedInto").isBlank() && Ledger.isSpend(t) &&
                (t.str("title").lowercase().contains(q) || t.str("notes").lowercase().contains(q) ||
                    (t.num("amountInr") ?: 0.0).toLong().toString().contains(q.asciiDigits().filter { it.isDigit() }.ifBlank { "\u0000" }))
        }.sortedBy { kotlin.math.abs((it.lng("dateMillis") ?: 0L) - inst.dueMillis) }.take(8)
    }
    var confirm by remember { mutableStateOf<Rec?>(null) }
    var unlinking by remember { mutableStateOf<Rec?>(null) }
    confirm?.let { t ->
        val plan = remember(t, all) { EmiLink.link(loan, inst, t, all, now, byName) }
        if (!plan.ok) CannotLink(plan.problem) { confirm = null }
        else ConfirmLink(t, loan.str("title"), inst, status.tenure, plan, EmiLink.paidTowards(loanId, inst.no, all), { confirm = null }) {
            confirm = null; onApply(combine(plan))
        }
    }
    unlinking?.let { t ->
        val removal = EmiLink.unlink(t, all, now)
        if (!removal.ok) CannotLink(removal.problem) { unlinking = null }
        else GlassDialog(
            onDismissRequest = { unlinking = null },
            title = { Text("Remove this payment from EMI ${inst.no}?") },
            text = { Text("The bank entry goes back to how it was, and any entry merged into it counts again.") },
            confirmButton = { TextButton(onClick = { unlinking = null; onApply(combine(removal)) }) { Text("Remove link", fontWeight = FontWeight.Bold) } },
            dismissButton = { TextButton(onClick = { unlinking = null }) { Text("Cancel") } }
        )
    }
    val paid = EmiLink.paidTowards(loanId, inst.no, all)
    GlassBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        LazyColumn(Modifier.fillMaxWidth().padding(horizontal = 16.dp), contentPadding = PaddingValues(bottom = 28.dp)) {
            item {
                Text("${loan.str("title")} EMI ${inst.no}/${status.tenure}", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text("Due ${formatDate(inst.dueMillis)} · ${inr(inst.emi)} · ${statusText(inst.status)}" +
                    (if (paid > 0 && inst.status != "PAID") " · ${inr(paid)} paid so far" else ""), style = MaterialTheme.typography.bodySmall)
            }
            if (payments.isNotEmpty()) {
                item { SectionLabel("PAYMENT") }
                items(payments, key = { "p" + Ledger.id(it) }) { p ->
                    PaymentLine(p, note = if (EmiLink.isBankLinked(p)) "Linked bank payment" else "Recorded in SARAH AI") {
                        if (EmiLink.isBankLinked(p)) TextButton(onClick = { unlinking = p }) { Text("Unlink") }
                    }
                }
                if (merged.isNotEmpty()) {
                    item { SectionLabel("MERGED (KEPT, NOT COUNTED)") }
                    items(merged, key = { "m" + Ledger.id(it) }) { PaymentLine(it) }
                }
            }
            if (inst.status != "PAID") {
                item { SectionLabel(if (suggestions.isEmpty()) "NO MATCHING BANK PAYMENT FOUND" else "POSSIBLE BANK PAYMENTS") }
                items(suggestions, key = { "s" + Ledger.id(it.txn) }) { c ->
                    PaymentLine(c.txn, note = c.reasons.take(2).joinToString(" · "), onClick = { confirm = c.txn }) {
                        TextButton(onClick = { confirm = c.txn }) { Text("Link") }
                    }
                }
                item {
                    GlassInputField(
                        value = query, onValueChange = { query = it }, singleLine = true,
                        placeholder = { Text("Search payments (name or amount)") },
                        leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
                        shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth().padding(top = 8.dp)
                    )
                }
                items(found, key = { "f" + Ledger.id(it) }) { t ->
                    PaymentLine(t, onClick = { confirm = t }) { TextButton(onClick = { confirm = t }) { Text("Link") } }
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 12.dp)) {
                        Button(onClick = onMarkPaid) { Text("Record a payment") }
                    }
                    Text("Record a payment only when the bank payment is not in SARAH AI; otherwise link it, so the EMI is not counted twice.",
                        style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(top = 6.dp))
                }
            }
        }
    }
}
