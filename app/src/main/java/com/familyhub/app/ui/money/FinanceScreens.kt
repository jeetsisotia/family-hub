package com.familyhub.app.ui.money

import com.familyhub.app.ui.common.asciiDigits
import com.familyhub.app.ui.hub.itemsInSpace
import com.familyhub.app.core.theme.GlassBottomSheet
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassFilterChip
import com.familyhub.app.core.theme.GlassInputField
import android.app.DatePickerDialog
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.EmiLink
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments
import com.familyhub.app.ui.common.ChoiceChips
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.PhotoCodec
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.common.plural
import com.familyhub.app.ui.hub.homeSpaceFilter
import com.familyhub.app.ui.hub.spaceRecords
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private val Green = Color(0xFF1B8A3A)
private val Red = Color(0xFFD93025)
private val Amber = Color(0xFFD97706)

private fun monthRange(offset: Int = 0): Pair<Long, Long> {
    val c = Calendar.getInstance()
    c.add(Calendar.MONTH, offset)
    c.set(Calendar.DAY_OF_MONTH, 1)
    c.set(Calendar.HOUR_OF_DAY, 0); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0)
    val from = c.timeInMillis
    c.add(Calendar.MONTH, 1)
    return from to c.timeInMillis - 1
}

/**
 * Family View counts shared entries; Personal counts the "Only me" entries. One rule for Finance, its lists, Home and the
 * assistant (homeSpaceFilter), so the same space never shows two different totals: Personal used to also include shared
 * entries the person added, which made the list longer than the Personal dashboard it was opened from.
 */
fun viewData(env: AppEnv, familyView: Boolean): Map<String, List<Rec>> {
    return env.spaceRecords(familyView)
}

@Composable
private fun Stat(label: String, value: String, modifier: Modifier = Modifier, color: Color = Color.Unspecified) {
    Column(modifier = modifier) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f), maxLines = 1)
        Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = color, maxLines = 1)
    }
}

/** The top of the Finance tab: balances, this month, cards, loans and what is due, for the family or just you. */
@Composable
fun FinanceOverview(env: AppEnv) {
    // Accounts and cards start as "Only me", so the person's own view comes first.
    var familyView by rememberSaveable { mutableStateOf(false) }
    val data = remember(env.data, familyView, env.uid, env.profile.name, env.members) { viewData(env, familyView) }
    val (from, to) = remember { monthRange() }
    val now = remember { System.currentTimeMillis() }
    // The view picks whose accounts, cards, loans and spending count; balances use every entry on those accounts.
    val all = env.data["expenses"].orEmpty()
    val s = remember(data) { Ledger.summary(data, from, to, now, all) }
    val dues = remember(data) {
        mapOf("items" to data["items"].orEmpty(), "expenses" to all).let { m ->
            com.familyhub.app.money.EmiLink.open(Ledger.dues(m, from - 60 * Ledger.DAY, to + 7 * Ledger.DAY, now), m, now)
        }
            .filter { it.status != "PAID" && (it.sourceCollection != "expenses" || data["expenses"].orEmpty().any { e -> e.str("id") == it.sourceId }) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        com.familyhub.app.core.theme.SegmentedControl(
            options = listOf("Mine", "Family (shared)"),
            selected = if (familyView) "Family (shared)" else "Mine",
            onSelect = { familyView = it != "Mine" },
            modifier = Modifier.fillMaxWidth()
        )
        GlassCard(modifier = Modifier.fillMaxWidth(), strong = true) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Available in bank", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f))
                Text(inr(s.bank), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                Row { Stat("Cash", inr(s.cash), Modifier.weight(1f)); Stat("Savings rate", "${s.savingsPct}%", Modifier.weight(1f), if (s.savingsPct >= 0) Green else Red) }
                HorizontalDivider(color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f))
                Row { Stat("Income", inr(s.income), Modifier.weight(1f), Green); Stat("Spent", inr(s.spent), Modifier.weight(1f)); Stat("Saved", inr(s.savings), Modifier.weight(1f), if (s.savings >= 0) Green else Red) }
                Row { Stat("Card outstanding", inr(s.cardOutstanding), Modifier.weight(1f), if (s.cardOutstanding > 0) Amber else Color.Unspecified); Stat("Loans left", inr(s.loanOutstanding), Modifier.weight(1f)) }
                Row { Stat("EMIs due", inr(s.emisDue), Modifier.weight(1f)); Stat("Card bills due", inr(s.cardBillsDue), Modifier.weight(1f)); Stat("All dues", inr(s.liabilities), Modifier.weight(1f), if (s.liabilities > 0) Red else Color.Unspecified) }
            }
        }
        if (dues.isNotEmpty()) {
            Text("NEXT DUE", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.55f))
            dues.take(3).forEach { d -> DueRow(env, d) }
            if (dues.size > 3) TextButton(onClick = { env.navigate("due_calendar") }) { Text("All ${dues.size} dues") }
        }
    }
}

// ---------- dues ----------

/** Home: what needs paying now (overdue and the next 10 days). Tap one to pay, snooze or move it. */
@Composable
fun HomeDues(env: AppEnv) {
    val now = remember { System.currentTimeMillis() }
    val dues = remember(env.data) {
        com.familyhub.app.money.EmiLink.open(Ledger.dues(env.data, now - 60 * Ledger.DAY, now + 10 * Ledger.DAY, now), env.data, now)
            .filter { it.status != "PAID" && (it.snoozedUntil ?: 0L) <= now }
    }
    if (dues.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "TO PAY • ${inr(com.familyhub.app.money.Ledger.sumRupees(dues) { it.amount })}",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.55f),
                modifier = Modifier.weight(1f)
            )
            TextButton(onClick = { env.navigate("due_calendar") }) { Text("Due calendar") }
        }
        dues.take(4).forEach { d -> DueRow(env, d) }
        if (dues.size > 4) Text("+${dues.size - 4} more in the due calendar", style = MaterialTheme.typography.labelSmall)
    }
}

/**
 * Home's at-a-glance strip: money in accounts, spending this month and card dues for the chosen view, then
 * today's activity from this phone (steps, sleep, active calories). Health numbers are the person's own and
 * stay on the phone; a dash means there is no reading.
 */
@Composable
fun HomeGlance(env: AppEnv, familyView: Boolean) {
    val context = LocalContext.current
    val data = remember(env.data, familyView, env.uid, env.profile.name, env.members) { viewData(env, familyView) }
    val (from, to) = remember { monthRange() }
    val now = remember { System.currentTimeMillis() }
    val s = remember(data) { Ledger.summary(data, from, to, now, env.data["expenses"].orEmpty()) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        GlassCard(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), onClick = { env.navigate("finance") }) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    if (familyView) "FAMILY MONEY THIS MONTH" else "MY MONEY THIS MONTH",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f)
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Stat("In accounts", inrShort(s.bank + s.cash), Modifier.weight(1f))
                    Stat("Spent", inrShort(s.spent), Modifier.weight(1f))
                    Stat("Card dues", inrShort(s.cardOutstanding), Modifier.weight(1f), if (s.cardOutstanding > 0) Red else Color.Unspecified)
                }
                if (s.income > 0) Text(
                    "Income ${inr(s.income)} • saved ${s.savingsPct}%",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                )
            }
        }
        val activity by com.familyhub.app.health.StepTracker.activity.collectAsState()
        val steps = activity.steps?.takeIf { activity.uid == env.uid && activity.day == com.familyhub.app.ui.common.dayKey() }
        val hc = remember(env.uid, activity.revision) { com.familyhub.app.health.HealthConnectSync.day(context, expectedUid = env.uid) }
        val sleepChanges by com.familyhub.app.health.PhoneSleepStore.changes.collectAsState()
        val sleepMin = hc.sleepMin ?: remember(env.uid, activity.revision, sleepChanges) { com.familyhub.app.health.PhoneSleepStore.minutes(context, env.uid, com.familyhub.app.ui.common.dayKey()) }
        GlassCard(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), onClick = { env.navigate("health_hub") }) {
            Row(Modifier.padding(14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Stat("Steps today", steps?.let { java.text.NumberFormat.getIntegerInstance().format(it) } ?: "—", Modifier.weight(1f), Color(0xFF34C759))
                Stat("Sleep", sleepMin?.let { "${it / 60}h ${it % 60}m" } ?: "—", Modifier.weight(1f))
                Stat("Active", hc.activeKcal?.let { "${it.toInt()} kcal" } ?: "—", Modifier.weight(1f))
            }
        }
    }
}

private fun dueIcon(kind: String) = when (kind) {
    "card" -> Icons.Outlined.CreditCard
    "emi" -> Icons.Outlined.RequestQuote
    "subscription" -> Icons.Outlined.Subscriptions
    "policy" -> Icons.Outlined.Shield
    else -> Icons.Outlined.ReceiptLong
}

private fun statusColor(s: String) = when (s) { "PAID" -> Green; "OVERDUE" -> Red; else -> Amber }

/** One due with its status; tap for Mark paid, Snooze, Reschedule, Edit, Delete, proof and the payment. */
@Composable
fun DueRow(env: AppEnv, d: Ledger.Due) {
    var open by remember(env.uid, env.familyId, d.key, d.personal, d.sourceId) { mutableStateOf(false) }
    val now = System.currentTimeMillis()
    val snoozed = (d.snoozedUntil ?: 0L) > now && d.status != "PAID"
    GlassCard(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(18.dp), onClick = { open = true }) {
        Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(modifier = Modifier.size(38.dp).clip(CircleShape).background(statusColor(d.status).copy(alpha = 0.15f)), contentAlignment = Alignment.Center) {
                Icon(dueIcon(d.kind), contentDescription = null, tint = statusColor(d.status), modifier = Modifier.size(20.dp))
            }
            Spacer(modifier = Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(d.title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    listOfNotNull(
                        formatDate(d.dueMillis),
                        when { d.renewalRefund > 0 && d.amount == 0.0 -> "Refunded"; d.renewalRefund > 0 -> "Partly refunded"; d.status == "PAID" -> "Paid"; d.status == "OVERDUE" -> "Overdue"; snoozed -> "Snoozed till " + formatDate(d.snoozedUntil); else -> "Unpaid" },
                        d.minAmount?.takeIf { it > 0 && d.status != "PAID" }?.let { "min " + inr(it) }
                    ).joinToString(" • "),
                    style = MaterialTheme.typography.labelSmall,
                    color = if (d.status == "OVERDUE") Red else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                    maxLines = 1
                )
            }
            Text(inr(d.amount), fontWeight = FontWeight.Bold, color = if (d.status == "PAID") Green else Color.Unspecified)
        }
    }
    if (open) DueSheet(env, d) { open = false }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun DueSheet(env: AppEnv, d: Ledger.Due, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val accounts = DueActions.paymentAccounts(env, d)
    val payable = DueActions.payableAmount(env, d)
    val savedCardBill = d.kind == "card" && d.sourceCollection == "expenses"
    var amount by remember(d.key, d.personal) {
        mutableStateOf(Ledger.round2(payable).let { if (it % 1.0 == 0.0) it.toLong().toString() else it.toString() })
    }
    var accountId by remember(env.uid, env.familyId, d.key, d.personal) {
        mutableStateOf(accounts.firstOrNull()?.let(Ledger::id).orEmpty())
    }
    var proof by remember { mutableStateOf<String?>(null) }
    var confirmDelete by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            // Saved as a file on this phone; the payment keeps only its reference.
            val enc = com.familyhub.app.ui.common.LocalPhotos.save(context, uri)
            if (enc != null) {
                proof = enc
                if (d.status == "PAID") scope.launch { DueActions.attachProof(env, d, enc); onDismiss() }
            }
        }
    }
    fun act(block: suspend () -> Unit) {
        busy = true
        scope.launch {
            try { block() } catch (e: Exception) { android.widget.Toast.makeText(context, "Could not save: ${e.message}", android.widget.Toast.LENGTH_LONG).show() }
            busy = false
            onDismiss()
        }
    }
    if (confirmDelete) {
        GlassDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text(if (d.sourceCollection == "expenses") "Delete this due?" else "Skip this one?") },
            text = { Text(if (d.sourceCollection == "expenses") "${d.title} will be removed." else "Only ${formatDate(d.dueMillis)} is skipped; later dues stay.") },
            confirmButton = { TextButton(onClick = { confirmDelete = false; act { DueActions.delete(env, d) } }) { Text("Delete", color = Red) } },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } }
        )
    }
    GlassBottomSheet(onDismissRequest = onDismiss) {
        Column(modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(d.title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Text(if (d.personal) "Only me" else "Family", style = MaterialTheme.typography.labelMedium)
            Text("Due ${formatDate(d.dueMillis)} • ${inr(d.amount)}" + (d.minAmount?.let { " • minimum ${inr(it)}" } ?: ""), color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f))
            if (d.status != "PAID") {
                if (savedCardBill) Text("Remaining ${inr(payable)}", style = MaterialTheme.typography.labelLarge)
                GlassInputField(
                    value = amount, onValueChange = { s -> amount = s.asciiDigits().filter { it.isDigit() || it == '.' } }, label = { Text("Amount paid (₹)") },
                    singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth()
                )
                if (amount.isNotEmpty()) com.familyhub.app.ui.common.Numerals.amountProblem(amount)?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelMedium)
                }
                if (d.minAmount != null && d.minAmount > 0) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        AssistChip(onClick = { amount = Ledger.round2(payable).toString() }, label = { Text("Full") })
                        AssistChip(onClick = { amount = Ledger.round2(minOf(payable, d.minAmount)).toString() }, label = { Text("Minimum") })
                    }
                }
                if (accounts.isNotEmpty()) {
                    Text("Paid from", style = MaterialTheme.typography.labelLarge)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        accounts.forEach { a ->
                            val id = Ledger.id(a)
                            GlassFilterChip(selected = accountId == id, onClick = { accountId = id }, label = { Text(a.str("title")) })
                        }
                    }
                } else Text("Add a bank account in Accounts to track which account paid.", style = MaterialTheme.typography.labelSmall)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = { pick.launch("image/*") }) { Icon(Icons.Outlined.AttachFile, null); Text(if (proof == null) "Add payment proof" else "Proof added ✓") }
                }
                Button(
                    onClick = { val a = amount.toDoubleOrNull() ?: d.amount; act { DueActions.markPaid(env, d, a, accountId, proof) } },
                    enabled = !busy && (amount.toDoubleOrNull() ?: 0.0) > 0 &&
                        (!savedCardBill || (amount.toDoubleOrNull() ?: 0.0) <= payable), modifier = Modifier.fillMaxWidth()
                ) { Icon(Icons.Outlined.TaskAlt, null); Spacer(Modifier.width(6.dp)); Text("Mark as paid") }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { act { DueActions.snooze(env, d, System.currentTimeMillis() + Ledger.DAY) } }, enabled = !busy) { Text("Snooze 1 day") }
                    OutlinedButton(onClick = { act { DueActions.snooze(env, d, System.currentTimeMillis() + 3 * Ledger.DAY) } }, enabled = !busy) { Text("3 days") }
                }
                OutlinedButton(onClick = {
                    val c = Calendar.getInstance().apply { timeInMillis = d.dueMillis }
                    DatePickerDialog(context, { _, y, m, day ->
                        val t = Calendar.getInstance().apply { clear(); set(y, m, day, 12, 0, 0) }.timeInMillis
                        act { DueActions.reschedule(env, d, t) }
                    }, c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH)).show()
                }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.EditCalendar, null); Spacer(Modifier.width(6.dp)); Text("Reschedule") }
            } else {
                Text(if (d.renewalRefund > 0) "Refunded ${inr(d.renewalRefund)}" else "Paid ✓", color = Green, fontWeight = FontWeight.Bold)
                if (d.paidTxnId != null) {
                    val rec = DueActions.paidRecord(env, d)
                    val proofImg = com.familyhub.app.ui.common.rememberPhoto(rec?.str("proofPhoto"))
                    if (proofImg != null) androidx.compose.foundation.Image(proofImg, contentDescription = "Payment proof", modifier = Modifier.fillMaxWidth().height(220.dp).clip(RoundedCornerShape(14.dp)))
                    else if (com.familyhub.app.ui.common.LocalPhotos.isLocal(rec?.str("proofPhoto"))) Text(com.familyhub.app.ui.common.photoElsewhereText(), style = MaterialTheme.typography.bodySmall)
                    Text(listOfNotNull(rec?.str("account")?.takeIf { it.isNotBlank() }?.let { "From $it" }, rec?.let { formatDate((it["paidOnMillis"] as? Number)?.toLong()) }).joinToString(" • "))
                    TextButton(onClick = { pick.launch("image/*") }) { Icon(Icons.Outlined.AttachFile, null); Text(if (proofImg == null) "Add payment proof" else "Replace proof") }
                }
                TextButton(onClick = { onDismiss(); env.navigate("finance") }) { Text("View in Finance") }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = {
                    onDismiss()
                    val src = if (d.sourceCollection == "expenses") Ledger.scopedRecord(env.data["expenses"].orEmpty(), d.sourceId, d.personal) else null
                    val cardId = if (src == null) d.sourceId else src.str("cardId")
                    val loanId = if (src == null) d.sourceId else src.str("loanId")
                    val items = env.data["items"].orEmpty().filter(Ledger::live)
                    fun detailRoute(type: String, id: String, prefix: String, fallback: String): String {
                        val matches = items.filter { it.str("type") == type && Ledger.id(it) == id }
                        return if (id.isNotBlank() && matches.singleOrNull()?.let(Ledger::isPersonal) == d.personal) "$prefix:$id" else fallback
                    }
                    env.navigate(
                        when (d.kind) {
                            "card" -> Ledger.scopedRecord(items, cardId, d.personal)?.takeIf { it.str("type") == "card" }
                                ?.let { "ccard:" + Ledger.instrumentRouteKey(it) } ?: "cards"
                            "emi" -> detailRoute("loan", loanId, "loan", "finance")
                            // Selected-record editing: open that subscription's or policy's own editor, not the list.
                            "subscription", "policy" -> {
                                val module = if (d.kind == "subscription") "subscriptions" else "policies"
                                val rec = Ledger.scopedRecord(items, d.sourceId, d.personal)?.takeIf { it.str("type") == d.kind }
                                rec?.let { "edit:$module:" + Ledger.instrumentRouteKey(it) } ?: module
                            }
                            else -> "finance"
                        }
                    )
                }) { Icon(Icons.Outlined.Edit, null); Text("Edit") }
                TextButton(onClick = { confirmDelete = true }) { Icon(Icons.Outlined.Delete, null, tint = Red); Text(if (d.sourceCollection == "expenses") "Delete" else "Skip this month", color = Red) }
            }
        }
    }
}

/** Month view of everything due: card bills, EMIs, premiums, rent, utilities, phone, subscriptions. */
@Composable
fun DueCalendarScreen(env: AppEnv) {
    var offset by rememberSaveable { mutableStateOf(0) }
    var selectedDay by remember { mutableStateOf<Int?>(null) }
    val (from, to) = remember(offset) { monthRange(offset) }
    val now = remember { System.currentTimeMillis() }
    val dues = remember(env.data, offset) { com.familyhub.app.money.EmiLink.open(Ledger.dues(env.data, from, to, now), env.data, now) }
    val cal = remember(offset) { Calendar.getInstance().apply { timeInMillis = from } }
    val daysIn = cal.getActualMaximum(Calendar.DAY_OF_MONTH)
    val firstDow = (cal.get(Calendar.DAY_OF_WEEK) + 5) % 7 // Monday first
    fun dayOf(t: Long) = Calendar.getInstance().apply { timeInMillis = t }.get(Calendar.DAY_OF_MONTH)
    val byDay = dues.groupBy { dayOf(it.dueMillis) }
    val shown = selectedDay?.let { byDay[it].orEmpty() } ?: dues
    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Due calendar", onBack = env.onBack, compact = true)
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = { offset--; selectedDay = null }) { Icon(Icons.Outlined.ChevronLeft, "Previous month") }
                            Text(SimpleDateFormat("MMMM yyyy", Locale.getDefault()).format(Date(from)), fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                            IconButton(onClick = { offset++; selectedDay = null }) { Icon(Icons.Outlined.ChevronRight, "Next month") }
                        }
                        Row { listOf("M", "T", "W", "T", "F", "S", "S").forEach { Text(it, modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center, style = MaterialTheme.typography.labelSmall) } }
                        val cells = firstDow + daysIn
                        for (row in 0 until (cells + 6) / 7) {
                            Row {
                                for (col in 0 until 7) {
                                    val day = row * 7 + col - firstDow + 1
                                    Box(modifier = Modifier.weight(1f).height(44.dp).padding(2.dp), contentAlignment = Alignment.Center) {
                                        if (day in 1..daysIn) {
                                            val ds = byDay[day].orEmpty()
                                            val sel = selectedDay == day
                                            Column(
                                                horizontalAlignment = Alignment.CenterHorizontally,
                                                modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(10.dp))
                                                    .background(if (sel) MaterialTheme.colorScheme.primary.copy(alpha = 0.15f) else Color.Transparent)
                                                    .clickable { selectedDay = if (sel) null else day }
                                            ) {
                                                Text("$day", style = MaterialTheme.typography.bodySmall, fontWeight = if (ds.isNotEmpty()) FontWeight.Bold else FontWeight.Normal)
                                                Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                                                    ds.take(3).forEach { d -> Box(Modifier.size(6.dp).clip(CircleShape).background(statusColor(d.status))) }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        val unpaid = dues.filter { it.status != "PAID" }
                        Text(
                            "${plural(unpaid.size, "unpaid due")} • ${inr(com.familyhub.app.money.Ledger.sumRupees(unpaid) { it.amount })} • paid ${inr(com.familyhub.app.money.Ledger.sumRupees(dues.filter { it.status == "PAID" }) { it.amount })}",
                            style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(top = 6.dp)
                        )
                    }
                }
            }
            if (shown.isEmpty()) item { Text(if (selectedDay != null) "Nothing due on this day." else "Nothing due this month.", style = MaterialTheme.typography.bodySmall) }
            items(shown) { d -> DueRow(env, d) }
        }
    }
}

// ---------- accounts ----------

@OptIn(ExperimentalMaterial3Api::class, androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun AccountsScreen(env: AppEnv) {
    val scope = rememberCoroutineScope()
    val items = env.itemsInSpace()
    val debit = items.filter { it.str("type") == "debit_card" && Ledger.live(it) }
    val accounts = items.filter { it.str("type") == "account" && Ledger.live(it) }
    val through = Ledger.endOfDay(System.currentTimeMillis())
    val balances = remember(env.data, accounts, through) { accounts.map { it to Ledger.accountBalance(it, env.data["expenses"].orEmpty(), debit, through) } }
    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Accounts", onBack = env.onBack, compact = true) {
            TextButton(onClick = { env.navigate("accounts") }) { Text("Manage all") }
        }
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                GlassCard(modifier = Modifier.fillMaxWidth(), strong = true) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text("Total in accounts", style = MaterialTheme.typography.labelMedium)
                        Text(inr(balances.sumOf { com.familyhub.app.money.Ledger.paise(it.second.balance) }.let(com.familyhub.app.money.Ledger::rupees)), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                            val pad = PaddingValues(horizontal = 8.dp)
                            Button(onClick = { env.navigate("transfer") }, Modifier.weight(1f), contentPadding = pad) { Icon(Icons.Outlined.SwapHoriz, null, Modifier.size(18.dp)); Spacer(Modifier.width(4.dp)); Text("Transfer", maxLines = 1) }
                            OutlinedButton(onClick = { env.navigate("debit_cards") }, Modifier.weight(1f), contentPadding = pad) { Text("Debit cards", maxLines = 1) }
                            OutlinedButton(onClick = { env.navigate("accuracy") }, Modifier.weight(1f), contentPadding = pad) { Text("Check", maxLines = 1) }
                        }
                    }
                }
            }
            if (accounts.isEmpty()) item {
                Text("Add your bank accounts and cash with an opening balance. Balances then follow every entry paid from them; transfers between your accounts are not counted as spending.", style = MaterialTheme.typography.bodySmall)
            }
            items(balances, key = { Ledger.instrumentRouteKey(it.first) }) { (a, b) ->
                val seen = (a["lastSeenBalance"] as? Number)?.toDouble()
                val seenAt = (a["lastSeenBalanceAt"] as? Number)?.toLong()
                val cutoff = seenAt?.let { Ledger.reportCutoff(a, it) }
                val openingAt = a.lng("openingDateMillis")?.let(Ledger::startOfDay) ?: 0L
                val off = if (seen != null && cutoff != null && cutoff in openingAt..through)
                    Ledger.round2(seen - Ledger.accountBalance(a, env.data["expenses"].orEmpty(), debit, cutoff).balance) else 0.0
                var menu by remember { mutableStateOf(false) }
                val ctxA = androidx.compose.ui.platform.LocalContext.current
                // Swipe right: transfer. Swipe left: open (to match the bank or see entries). Long-press: more options.
                val swipe = rememberSwipeToDismissBoxState(confirmValueChange = { v ->
                    when (v) {
                        SwipeToDismissBoxValue.StartToEnd -> { com.familyhub.app.core.theme.Haptics.tick(ctxA); env.navigate("transfer") }
                        SwipeToDismissBoxValue.EndToStart -> { com.familyhub.app.core.theme.Haptics.tick(ctxA); env.navigate("acct:" + Ledger.instrumentRouteKey(a)) }
                        else -> Unit
                    }
                    false
                })
                SwipeToDismissBox(state = swipe, backgroundContent = {
                    // Nothing behind the card until it is swiped ("Open" showed through the glass).
                    if (swipe.dismissDirection == SwipeToDismissBoxValue.Settled) return@SwipeToDismissBox
                    val toEnd = swipe.dismissDirection == SwipeToDismissBoxValue.StartToEnd
                    Row(Modifier.fillMaxSize().clip(RoundedCornerShape(24.dp)).background(MaterialTheme.colorScheme.primaryContainer).padding(horizontal = 20.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = if (toEnd) Arrangement.Start else Arrangement.End) {
                        Icon(if (toEnd) Icons.Outlined.SwapHoriz else Icons.Outlined.OpenInNew, null, tint = MaterialTheme.colorScheme.onPrimaryContainer)
                        Spacer(Modifier.width(8.dp))
                        Text(if (toEnd) "Transfer" else "Open", color = MaterialTheme.colorScheme.onPrimaryContainer, fontWeight = FontWeight.SemiBold)
                    }
                }) {
                Box {
                GlassCard(modifier = Modifier.fillMaxWidth().combinedClickable(onClick = { env.navigate("acct:" + Ledger.instrumentRouteKey(a)) }, onLongClick = { com.familyhub.app.core.theme.Haptics.tick(ctxA); menu = true })) {
                    Column {
                    Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(40.dp).clip(CircleShape).background(if (b.kind == "Cash" || b.kind == "Wallet") Color(0xFFFF9F0A) else Color(0xFF34C759)), contentAlignment = Alignment.Center) {
                            Icon(if (b.kind == "Cash" || b.kind == "Wallet") Icons.Outlined.Payments else Icons.Outlined.AccountBalance, null, tint = Color.White)
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(a.str("title"), fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(listOf(b.kind, a.str("last4").takeIf { it.isNotBlank() }?.let { "••$it" }.orEmpty(), debit.count { Ledger.isPersonal(it) == Ledger.isPersonal(a) && (if (it.str("accountId").isNotBlank()) it.str("accountId") == a.str("id") else it.str("account") == a.str("title")) }.let { n -> if (n == 0) "" else plural(n, "debit card") }).filter { it.isNotBlank() }.joinToString(" • "), style = MaterialTheme.typography.labelSmall)
                        }
                        Text(inr(b.balance), fontWeight = FontWeight.Bold, color = if (b.balance < 0) Red else Color.Unspecified)
                    }
                    if (off != 0.0 && seen != null && seenAt != null) Row(Modifier.fillMaxWidth().padding(start = 66.dp, end = 14.dp, bottom = 12.dp),
                        verticalAlignment = Alignment.CenterVertically) {
                        Text("Bank said ${inr(seen)} on ${formatDate(seenAt)}: differs by ${inr(off)}", style = MaterialTheme.typography.labelMedium, color = Amber, modifier = Modifier.weight(1f))
                        TextButton(onClick = { scope.launch { reconcileWithFeedback(env, a, seen, seenAt, ctxA) } }) { Text("Match") }
                    }
                    }
                }
                DropdownMenu(menu, { menu = false }) {
                    DropdownMenuItem(text = { Text("Open") }, onClick = { menu = false; env.navigate("acct:" + Ledger.instrumentRouteKey(a)) })
                    DropdownMenuItem(text = { Text("Transfer money") }, onClick = { menu = false; env.navigate("transfer") })
                    DropdownMenuItem(text = { Text("Import statement") }, onClick = { menu = false; env.navigate("statement_import") })
                    if (off != 0.0 && seen != null && seenAt != null) DropdownMenuItem(text = { Text("Match bank balance ${inr(seen)}") },
                        onClick = { menu = false; scope.launch { reconcileWithFeedback(env, a, seen, seenAt, ctxA) } })
                    DropdownMenuItem(text = { Text("Edit accounts") }, onClick = { menu = false; env.navigate("accounts") })
                }
                }
                }
            }
        }
    }
}

@Composable
fun AccountDetailScreen(env: AppEnv, accountId: String) {
    val scope = rememberCoroutineScope()
    val context = androidx.compose.ui.platform.LocalContext.current
    val items = env.data["items"].orEmpty()
    val account = Ledger.instrumentForRoute(items, "account", accountId) ?: run { Text("Account not found"); return }
    val debit = items.filter { it.str("type") == "debit_card" }
    val tx = env.data["expenses"].orEmpty()
    val through = Ledger.endOfDay(System.currentTimeMillis())
    val b = remember(env.data, through) { Ledger.accountBalance(account, tx, debit, through) }
    val (from, to) = remember { monthRange() }
    val month = remember(env.data) { Ledger.accountBalance(account, tx.filter { ((it["dateMillis"] as? Number)?.toLong() ?: 0L) in from..to }, debit, through) }
    val list = remember(env.data) {
        tx.filter { Ledger.live(it) && (Ledger.touchesAccount(it, account, debit) || Ledger.isTransferDestination(it, account)) }
            .sortedByDescending { (it["dateMillis"] as? Number)?.toLong() ?: 0L }.take(150)
    }
    var reconcile by remember { mutableStateOf(false) }
    var stmt by remember { mutableStateOf("") }
    var stmtDate by remember { mutableLongStateOf(Ledger.startOfDay(System.currentTimeMillis()) + 12 * 3_600_000L) }
    // Guided reconciliation: reported amount and date to explain (from the bank alert, or a statement typed in).
    var review by remember { mutableStateOf<Pair<Double, Long>?>(null) }
    review?.let { (amount, at) ->
        val rep = remember(env.data, amount, at) { com.familyhub.app.money.Reconciliation.account(account, tx, debit, amount, at) }
        ReconcileSheet(
            env, title = "Check ${account.str("title")}", what = "balance", report = rep,
            actions = listOf(
                ReconcileAction("Set the opening balance and date", "edit:accounts:" + Ledger.instrumentRouteKey(account)),
                ReconcileAction("Import a statement for missing months", "statement_import"),
                ReconcileAction("Review possible duplicates", "duplicates"),
                ReconcileAction("Set the account on entries without one", "transactions_untagged")
            ),
            preview = runCatching { com.familyhub.app.money.Reconciliation.adjustmentPreview(account, rep, System.currentTimeMillis()) }.getOrNull(),
            onAdjust = { _ -> scope.launch { reconcileWithFeedback(env, account, amount, at, context) } },
            onDismiss = { review = null }
        )
    }
    if (reconcile) {
        GlassDialog(
            onDismissRequest = { reconcile = false },
            title = { Text("Match statement balance") },
            text = {
                Column {
                    Text("Enter the balance from your bank statement or app and the date it is for. SARAH then compares it with its own balance for that date and explains any difference; nothing is saved until you confirm.")
                    GlassInputField(stmt, { s -> stmt = s.asciiDigits().filter { it.isDigit() || it == '.' || it == '-' } }, label = { Text("Statement balance (₹)") }, singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                    TextButton(onClick = {
                        val c = Calendar.getInstance().apply { timeInMillis = stmtDate }
                        DatePickerDialog(context, { _, y, m, d -> stmtDate = Calendar.getInstance().apply { clear(); set(y, m, d, 12, 0, 0) }.timeInMillis },
                            c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH)).apply { datePicker.maxDate = System.currentTimeMillis() }.show()
                    }) { Text("Balance at the end of " + formatDate(stmtDate)) }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val v = stmt.toDoubleOrNull()
                    reconcile = false
                    if (v != null) review = v to Ledger.endOfDay(stmtDate)
                }) { Text("Compare") }
            },
            dismissButton = { TextButton(onClick = { reconcile = false }) { Text("Cancel") } }
        )
    }
    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = account.str("title"), onBack = env.onBack, compact = true) {
            TextButton(onClick = { env.navigate("edit:accounts:" + Ledger.instrumentRouteKey(account)) }) { Text("Edit") }
        }
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            item {
                GlassCard(modifier = Modifier.fillMaxWidth(), strong = true) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Calculated balance", style = MaterialTheme.typography.labelMedium)
                        Text(inr(b.balance), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                        Row { Stat("Opening", inr(b.opening), Modifier.weight(1f)); Stat("In this month", inr(month.moneyIn), Modifier.weight(1f), Green); Stat("Out this month", inr(month.moneyOut), Modifier.weight(1f)) }
                        val seen = (account["lastSeenBalance"] as? Number)?.toDouble()
                        val seenAt = (account["lastSeenBalanceAt"] as? Number)?.toLong()
                        if (seen != null && seenAt != null) {
                            val cutoff = Ledger.reportCutoff(account, seenAt)
                            val openingAt = account.lng("openingDateMillis")?.let(Ledger::startOfDay) ?: 0L
                            val off = if (cutoff in openingAt..through) Ledger.round2(seen - Ledger.accountBalance(account, tx, debit, cutoff).balance) else null
                            val difference = when {
                                off == null -> ""
                                off == 0.0 -> " • matches"
                                else -> " • differs by ${inr(off)}"
                            }
                            Text("Bank ${account.str("lastSeenBalanceFrom").ifBlank { "alert" }.lowercase()} reported ${inr(seen)} on ${formatDate(seenAt)}$difference",
                                style = MaterialTheme.typography.labelMedium)
                            if (off != null && off != 0.0) {
                                TextButton(onClick = { review = seen to seenAt }) { Text("Review the ${inr(kotlin.math.abs(off))} difference") }
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = { reconcile = true }) { Text("Match statement") }
                            OutlinedButton(onClick = { env.navigate("transfer") }) { Text("Transfer") }
                            OutlinedButton(onClick = { env.navigate("statement_import") }) { Text("Import") }
                        }
                    }
                }
            }
            items(list) { t -> MoneyLine(t, incoming = Ledger.type(t) == "INCOME" || Ledger.isTransferDestination(t, account) || (Ledger.type(t) == "ADJUSTMENT" && Ledger.amount(t) >= 0)) }
        }
    }
}

private suspend fun reconcileWithFeedback(env: AppEnv, account: Rec, amount: Double, reportAt: Long?, context: android.content.Context) {
    try {
        val saved = DueActions.reconcile(env, account, amount, reportAt)
        if (saved) com.familyhub.app.core.theme.Haptics.success(context)
        else android.widget.Toast.makeText(context, "No new adjustment is needed for this balance.", android.widget.Toast.LENGTH_SHORT).show()
    } catch (e: kotlinx.coroutines.CancellationException) {
        throw e
    } catch (e: Exception) {
        android.widget.Toast.makeText(context, e.message ?: "Could not match this balance.", android.widget.Toast.LENGTH_LONG).show()
    }
}

@Composable
private fun MoneyLine(t: Rec, incoming: Boolean) {
    val ty = Ledger.type(t)
    val amt = kotlin.math.abs(Ledger.amount(t))
    Row(modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(t.str("title"), maxLines = 1, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.Medium)
            Text(listOf(formatDate((t["dateMillis"] as? Number)?.toLong()), when (ty) { "TRANSFER" -> "Transfer"; "CARD_PAYMENT" -> "Card bill"; "ADJUSTMENT" -> "Adjustment"; else -> t.str("category") }).filter { it.isNotBlank() }.joinToString(" • "), style = MaterialTheme.typography.labelSmall)
        }
        Text((if (incoming) "+" else "−") + inr(amt), color = if (incoming) Green else MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.SemiBold)
    }
}

// ---------- credit cards ----------

private val cardBrushes = listOf(
    listOf(Color(0xFF1C1C1E), Color(0xFF48484A)), listOf(Color(0xFF0A3D91), Color(0xFF2F7BFF)),
    listOf(Color(0xFF5B1F8C), Color(0xFFB04FE0)), listOf(Color(0xFF0B6E4F), Color(0xFF2FBF71)), listOf(Color(0xFF8C2F1F), Color(0xFFE5603B))
)

@Composable
private fun CardFace(c: Ledger.CardStatus, card: Rec, index: Int, onClick: () -> Unit) {
    Box(
        modifier = Modifier.fillMaxWidth().height(180.dp).clip(RoundedCornerShape(22.dp))
            .background(Brush.linearGradient(cardBrushes[index % cardBrushes.size])).clickable(onClick = onClick).padding(18.dp)
    ) {
        Column(Modifier.fillMaxSize()) {
            Row {
                Text(card.str("bank").ifBlank { "Credit card" }, color = Color.White.copy(alpha = 0.8f), modifier = Modifier.weight(1f))
                Text("•• " + card.str("last4"), color = Color.White.copy(alpha = 0.8f))
            }
            Text(c.title, color = Color.White, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, maxLines = 1)
            Spacer(Modifier.weight(1f))
            Text("Outstanding", color = Color.White.copy(alpha = 0.7f), style = MaterialTheme.typography.labelSmall)
            Text(inr(c.outstanding), color = Color.White, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            if (c.limit != null && c.limit > 0) {
                LinearProgressIndicator(progress = { (c.outstanding / c.limit).toFloat().coerceIn(0f, 1f) }, color = Color.White, trackColor = Color.White.copy(alpha = 0.25f), modifier = Modifier.fillMaxWidth().padding(top = 6.dp))
                Text("${inr(c.available ?: 0.0)} available of ${inr(c.limit)}" + (Ledger.utilizationPct(c.outstanding, c.limit)?.let { " • $it% used" } ?: ""), color = Color.White.copy(alpha = 0.8f), style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

@Composable
fun CreditCardsScreen(env: AppEnv) {
    val now = remember { System.currentTimeMillis() }
    val cards = env.itemsInSpace().filter { it.str("type") == "card" && Ledger.live(it) }.sortedBy { it.str("title") }
    val status = remember(env.data, cards) { cards.map { Ledger.cardStatus(it, env.data["expenses"].orEmpty(), now) } }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Credit cards", onBack = env.onBack, compact = true) { TextButton(onClick = { env.navigate("card_list") }) { Text("Manage all") } }
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Row { Stat("Total outstanding", inr(com.familyhub.app.money.Ledger.sumRupees(status) { it.outstanding }), Modifier.weight(1f), Amber); Stat("Due now", inr(com.familyhub.app.money.Ledger.sumRupees(status) { it.amountDue }), Modifier.weight(1f), Red) }
            }
            Ledger.totalUtilization(status)?.let { u -> item {
                Text("${u.pct}% of your combined credit limit in use (${inr(Ledger.rupees(u.usedPaise))} of ${inr(Ledger.rupees(u.limitPaise))}" +
                    (if (u.cards < status.size) ", cards with a saved limit only)" else ")"), style = MaterialTheme.typography.bodySmall)
            } }
            if (cards.isEmpty()) item { Text("Add a card with its statement and due dates. Purchases count as spending when you make them; paying the bill lowers what you owe and is not counted again.", style = MaterialTheme.typography.bodySmall) }
            items(cards.indices.toList()) { i ->
                val c = status[i]
                var payIt by remember { mutableStateOf(false) }
                val issuerDue = remember(env.data, cards[i]) { DueActions.savedBillForCard(env, cards[i], c, now) }
                val issuerOpen = issuerDue?.takeUnless { it.status == "PAID" }
                val ctxC = androidx.compose.ui.platform.LocalContext.current
                if (payIt) {
                    val card = cards[i]
                    DueSheet(env, issuerOpen ?: Ledger.Due("card:${card.str("id")}:pay", "card", c.title + " bill", c.amountDue.takeIf { it > 0 } ?: c.outstanding, c.minDue, c.dueMillis, "UNPAID", null, "items", card.str("id"), null, "Credit card", Ledger.isPersonal(card))) { payIt = false }
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    CardFace(c, cards[i], i) { env.navigate("ccard:" + Ledger.instrumentRouteKey(cards[i])) }
                    CardReports(cards[i], now)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilledTonalButton(onClick = { com.familyhub.app.core.theme.Haptics.tick(ctxC); payIt = true }, enabled = issuerOpen != null || c.outstanding > 0) { Text(if (issuerDue?.status == "PAID") "Record other payment" else "Pay bill") }
                        OutlinedButton(onClick = { env.navigate("ccard:" + Ledger.instrumentRouteKey(cards[i])) }) { Text("Details") }
                        var more by remember { mutableStateOf(false) }
                        val scopeC = rememberCoroutineScope()
                        fun correctType(type: String) {
                            more = false
                            val card = cards[i]
                            val records = env.data["expenses"].orEmpty() + env.data["items"].orEmpty()
                            if (Ledger.instrumentHasHistory(card, records)) {
                                android.widget.Toast.makeText(ctxC, "This card has linked records. Add a separate source to preserve its history.", android.widget.Toast.LENGTH_LONG).show()
                                return
                            }
                            scopeC.launch {
                                try { env.repo.correctInstrumentType(env.familyId, env.uid, card, type) }
                                catch (e: Exception) {
                                    android.widget.Toast.makeText(ctxC, e.message ?: "Could not change the payment source.", android.widget.Toast.LENGTH_LONG).show()
                                }
                            }
                        }
                        Box {
                            OutlinedButton(onClick = { more = true }) { Text("More") }
                            DropdownMenu(more, { more = false }) {
                                DropdownMenuItem(text = { Text("Import statement") }, onClick = { more = false; env.navigate("statement_import") })
                                DropdownMenuItem(text = { Text("Correct type to debit card") }, onClick = { correctType("debit_card") })
                                DropdownMenuItem(text = { Text("Correct type to bank account") }, onClick = { correctType("account") })
                            }
                        }
                    }
                    Text("Statement ${formatDate(c.lastStatementMillis)} • due ${formatDate(c.dueMillis)} • " + DueActions.cardOutstandingNote(c), style = MaterialTheme.typography.labelMedium)
                }
            }
        }
    }
}

@Composable
private fun CardReports(card: Rec, now: Long) {
    Ledger.reportedCardBill(card)?.let { bill ->
        val minimum = bill.minimum?.let { " • Minimum ${inr(it)}" }.orEmpty()
        val source = bill.source.takeIf { it.isNotBlank() }?.let { " • $it" }.orEmpty()
        Text("Issuer bill ${inr(bill.amount)} • Due ${formatDate(bill.dueMillis)}$minimum$source",
            style = MaterialTheme.typography.labelMedium)
    }
    Ledger.reportedCardCredit(card, now)?.let { report ->
        Text("Issuer-reported available credit ${inr(report.available)} • ${formatDate(report.seenAt)}",
            style = MaterialTheme.typography.labelMedium)
    }
}

@Composable
fun CardDetailScreen(env: AppEnv, cardId: String) {
    val now = remember { System.currentTimeMillis() }
    val card = Ledger.instrumentForRoute(env.data["items"].orEmpty(), "card", cardId) ?: run { Text("Card not found"); return }
    val tx = env.data["expenses"].orEmpty()
    val c = remember(env.data) { Ledger.cardStatus(card, tx, now) }
    val issuerDue = remember(env.data, cardId) { DueActions.savedBillForCard(env, card, c, now) }
    val issuerOpen = issuerDue?.takeUnless { it.status == "PAID" }
    var pay by remember { mutableStateOf(false) }
    var cardReview by remember { mutableStateOf<com.familyhub.app.money.Reconciliation.Report?>(null) }
    val history = c.history.asReversed()
    var selectedStatement by remember(env.uid, env.familyId, cardId) { mutableStateOf<Long?>(null) }
    val selectedCycle = history.firstOrNull { it.statementMillis == selectedStatement } ?: history.lastOrNull()
    val selectedIndex = selectedCycle?.let { history.indexOf(it) }
    val activity = remember(card, tx, selectedCycle) {
        selectedCycle?.let { Ledger.cardCycleActivity(card, tx, it.statementMillis) }.orEmpty()
    }
    val breakdown = remember(activity) { Ledger.cardStatementBreakdown(activity) }
    val monthLabel = remember { SimpleDateFormat("MMM", Locale.getDefault()) }
    val spends = remember(env.data) {
        tx.filter { Ledger.isSpend(it) && Ledger.touchesCard(it, card) && ((it["dateMillis"] as? Number)?.toLong() ?: 0L) > c.lastStatementMillis - 90 * Ledger.DAY }
    }
    val byCat = spends.groupBy { it.str("category").ifBlank { "Other" } }.mapValues { (_, l) -> l.sumOf { Ledger.paise(Ledger.spendAmount(it)) }.let(Ledger::rupees) }.toList().sortedByDescending { it.second }
    cardReview?.let { cr ->
        ReconcileSheet(
            env, title = "Check ${c.title}", what = "available limit", report = cr,
            actions = listOf(
                ReconcileAction("Set the card on entries without one", "transactions_untagged"),
                ReconcileAction("Edit this card (limit, dates)", "edit:card_list:" + Ledger.instrumentRouteKey(card)),
                ReconcileAction("Import a card statement", "statement_import")
            ),
            preview = null, onAdjust = null, onDismiss = { cardReview = null }
        )
    }
    if (pay) {
        val d = issuerOpen ?: Ledger.Due("card:${card.str("id")}:pay", "card", c.title + " bill", c.amountDue.takeIf { it > 0 } ?: c.outstanding, c.minDue, c.dueMillis, "UNPAID", null, "items", card.str("id"), null, "Credit card", Ledger.isPersonal(card))
        DueSheet(env, d) { pay = false }
    }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = c.title, onBack = env.onBack, compact = true) { TextButton(onClick = { env.navigate("edit:card_list:" + Ledger.instrumentRouteKey(card)) }) { Text("Edit") } }
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item { CardFace(c, card, 1) {} }
            item {
                GlassCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row { Stat("Calculated bill", inr(c.statementAmount), Modifier.weight(1f)); Stat("Calculated due", inr(c.amountDue), Modifier.weight(1f), if (c.amountDue > 0) Red else Green); Stat(if (c.minimumIsEstimate) "Est. minimum" else "Recorded minimum", inr(c.minDue), Modifier.weight(1f)) }
                        Row { Stat("Statement", formatDate(c.lastStatementMillis), Modifier.weight(1f)); Stat("Due date", formatDate(c.dueMillis), Modifier.weight(1f)); Stat("Unbilled", inr(c.unbilled), Modifier.weight(1f)) }
                        Row { Stat("Paid since bill", inr(c.paidSinceStatement), Modifier.weight(1f), Green); Stat("Rewards", (card["rewardPoints"] as? Number)?.toLong()?.toString() ?: "—", Modifier.weight(1f)); Stat("Next statement", formatDate(c.nextStatementMillis), Modifier.weight(1f)) }
                        CardReports(card, now)
                        Ledger.reportedCardCredit(card, now)?.let { r ->
                            val cr = remember(env.data, r) { com.familyhub.app.money.Reconciliation.cardAvailable(card, env.data["expenses"].orEmpty(), r.available, r.seenAt) }
                            if (cr != null && !cr.matches) TextButton(onClick = { cardReview = cr }) {
                                Text("Review the ${inr(Ledger.rupees(kotlin.math.abs(cr.differencePaise)))} difference in available limit")
                            }
                        }
                        if (c.creditBalance > 0) Text("Excess credit ${inr(c.creditBalance)}", style = MaterialTheme.typography.bodySmall)
                        issuerOpen?.let {
                            Text("Issuer bill remaining ${inr(DueActions.payableAmount(env, it))}", style = MaterialTheme.typography.bodySmall)
                        }
                        Button(onClick = { pay = true }, enabled = issuerOpen != null || c.outstanding > 0, modifier = Modifier.fillMaxWidth()) {
                            Text(if (issuerDue?.status == "PAID") "Record other payment" else "Pay bill (full, minimum or part)")
                        }
                    }
                }
            }
            if (byCat.isNotEmpty()) {
                item { Text("SPENDING BY CATEGORY (90 DAYS)", style = MaterialTheme.typography.labelMedium) }
                items(byCat) { (cat, v) ->
                    Row(Modifier.fillMaxWidth()) { Text(cat, Modifier.weight(1f)); Text(inr(v), fontWeight = FontWeight.SemiBold) }
                }
            }
            item {
                GlassCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Statement history", style = MaterialTheme.typography.titleMedium)
                        if (history.isEmpty()) {
                            Text("No statement has closed since the opening balance date.", style = MaterialTheme.typography.bodySmall)
                        } else {
                            BarChart(
                                labels = history.map { monthLabel.format(Date(it.statementMillis)) },
                                values = history.map { it.closing },
                                selected = selectedIndex,
                                height = 100.dp,
                                pointDescription = { i ->
                                    val cycle = history[i]
                                    "${formatDate(cycle.statementMillis)}, closing balance ${inr(cycle.closing)}"
                                },
                                onClick = { selectedStatement = history[it].statementMillis }
                            )
                        }
                        selectedCycle?.let { cycle ->
                            Text(formatDate(cycle.statementMillis), fontWeight = FontWeight.SemiBold)
                            Text("Net charges ${inr(cycle.spent)} · Payments ${inr(cycle.paid)}", style = MaterialTheme.typography.bodySmall)
                            Text(if (cycle.credit > 0) "Closing credit ${inr(cycle.credit)}" else "Closing balance ${inr(cycle.closing)}",
                                style = MaterialTheme.typography.bodySmall)
                            for ((label, amount) in breakdown) {
                                if (amount != 0.0) Text(label + " " + inr(amount), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
            if (selectedCycle != null && activity.isEmpty()) item { Text("No saved card transactions in this statement.", style = MaterialTheme.typography.bodySmall) }
            items(activity) { posting ->
                Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(posting.record.str("title").ifBlank { posting.kind }, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(formatDate(posting.dateMillis) + " · " + Ledger.cardPostingLabel(posting), style = MaterialTheme.typography.labelSmall)
                    }
                    Text(inr(Ledger.rupees(posting.amountPaise)), fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

// ---------- loans ----------

@Composable
fun LoansScreen(env: AppEnv) {
    val now = remember { System.currentTimeMillis() }
    val loans = env.itemsInSpace().filter { it.str("type") == "loan" && Ledger.live(it) }
    val status = remember(env.data, loans) { loans.map { Ledger.loanStatus(it, env.data["expenses"].orEmpty(), now) } }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Loans & EMI", onBack = env.onBack, compact = true) { TextButton(onClick = { env.navigate("loans") }) { Text("Manage all") } }
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item { Row { Stat("Principal left", inr(status.sumOf { it.outstandingPrincipal }), Modifier.weight(1f)); Stat("Interest still to pay", inr(status.sumOf { it.interestPayable }), Modifier.weight(1f), Amber); Stat("Monthly EMIs", inr(status.sumOf { it.emi }), Modifier.weight(1f)) } }
            if (loans.isEmpty()) item { Text("Add a loan with its amount, interest rate, months and first EMI date to get the full EMI calendar.", style = MaterialTheme.typography.bodySmall) }
            items(status.indices.toList()) { i ->
                val l = status[i]
                GlassCard(Modifier.fillMaxWidth(), onClick = { env.navigate("loan:" + Ledger.instrumentRouteKey(loans[i])) }) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row { Text(l.title, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f)); Text(loans[i].str("loanType"), style = MaterialTheme.typography.labelSmall) }
                        LinearProgressIndicator(progress = { if (l.tenure > 0) l.paidCount.toFloat() / l.tenure else 0f }, modifier = Modifier.fillMaxWidth())
                        Text("${l.paidCount} of ${l.tenure} EMIs paid • ${inr(l.emi)}/month • ${inr(l.outstandingPrincipal)} left" + (if (l.overdue > 0) " • ${l.overdue} overdue" else ""), style = MaterialTheme.typography.labelSmall, color = if (l.overdue > 0) Red else Color.Unspecified)
                        l.nextDue?.let { Text("Next: EMI ${it.no} on ${formatDate(it.dueMillis)}", style = MaterialTheme.typography.labelMedium) }
                        if (l.historyProblem != null) Text("⚠ Check the EMIs already paid", color = Amber, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
fun LoanDetailScreen(env: AppEnv, loanId: String) {
    val now = remember { System.currentTimeMillis() }
    val loan = Ledger.instrumentForRoute(env.data["items"].orEmpty(), "loan", loanId) ?: run { Text("Loan not found"); return }
    val recordId = loan.str("id")
    val l = remember(env.data) { Ledger.loanStatus(loan, env.data["expenses"].orEmpty(), now) }
    var payFor by remember { mutableStateOf<Ledger.Installment?>(null) }
    var openInst by remember { mutableStateOf<Int?>(null) }
    var matching by remember { mutableStateOf<Rec?>(null) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    payFor?.let { inst ->
        val st = if (inst.status == "PAID") "PAID" else if (inst.status == "OVERDUE") "OVERDUE" else "UNPAID"
        val d = Ledger.Due("loan:$recordId:${inst.no}", "emi", "${l.title} EMI ${inst.no}/${l.tenure}", inst.emi, null, inst.dueMillis, st, null, "items", recordId, null, "Loan & EMI", Ledger.isPersonal(loan))
        DueSheet(env, d) { payFor = null }
    }
    // D08: one EMI: its payment, bank payments that may be it (link, never a second entry), or record a payment.
    openInst?.let { no -> l.schedule.firstOrNull { it.no == no } }?.let { inst ->
        InstalmentSheet(
            loan, l, inst, env.data["expenses"].orEmpty(), env.profile.name,
            onDismiss = { openInst = null },
            onMarkPaid = { openInst = null; payFor = inst }
        ) { changes ->
            openInst = null
            scope.launch {
                try { env.repo.setFieldsMany(env.familyId, env.uid, "expenses", changes) }
                catch (e: Exception) { android.widget.Toast.makeText(context, "Not saved: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() }
            }
        }
    }
    // A prepayment or closing payment that is also in the bank import: link them, so the money leaves the account once.
    matching?.let { ev ->
        val all = env.data["expenses"].orEmpty()
        val cands = remember(ev, all) { LoanPayments.debitCandidates(ev, all) }
        val applyPlan = { plan: EmiLink.Plan ->
            matching = null
            scope.launch {
                try { env.repo.setFieldsMany(env.familyId, env.uid, "expenses", plan.changes.map { it.rec to it.fields }) }
                catch (e: Exception) { android.widget.Toast.makeText(context, "Not saved: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() }
            }
        }
        AlertDialog(
            onDismissRequest = { matching = null },
            title = { Text("Match to a bank debit") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("${inr(Ledger.amount(ev))} on ${formatDate((ev["dateMillis"] as? Number)?.toLong())}. Linking makes the bank debit the payment and keeps this entry, merged and not counted, so the money leaves the account once.", style = MaterialTheme.typography.bodySmall)
                    if (cands.isEmpty()) Text("No imported debit of exactly this amount within a week of the date.", style = MaterialTheme.typography.bodyMedium)
                    if (LoanPayments.ambiguous(cands)) Text("${cands.size} debits fit. Nothing is linked automatically: choose the one that is this payment.", style = MaterialTheme.typography.bodyMedium, color = Amber, fontWeight = FontWeight.SemiBold)
                    cands.forEach { t ->
                        OutlinedButton(onClick = {
                            val plan = LoanPayments.linkToBankDebit(ev, t, System.currentTimeMillis())
                            if (plan.ok) applyPlan(plan) else android.widget.Toast.makeText(context, plan.problem ?: "Cannot link.", android.widget.Toast.LENGTH_LONG).show()
                        }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                            Text("${t.str("title").ifBlank { "Debit" }} • ${formatDate((t["dateMillis"] as? Number)?.toLong())}" + (t.str("account").takeIf { it.isNotBlank() && it != "None" }?.let { " • $it" } ?: ""), maxLines = 2)
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { matching = null }) { Text("Close") } }
        )
    }
    var fixing by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = l.title, onBack = env.onBack, compact = true) { TextButton(onClick = { env.navigate("edit:loans:" + Ledger.instrumentRouteKey(loan)) }) { Text("Edit") } }
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            // D08: "EMIs already paid" that cannot be a count of past EMIs is never applied; the person confirms instead.
            l.historyProblem?.let { problem ->
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer), modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Check the EMIs already paid", fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onErrorContainer)
                            Text(problem, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onErrorContainer)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                l.suggestedPaidCount?.let { k ->
                                    Button(enabled = !fixing, onClick = {
                                        fixing = true
                                        scope.launch {
                                            try { env.repo.setFieldsScoped(env.familyId, env.uid, "items", loan, mapOf("paidInstallments" to k, "updatedAt" to System.currentTimeMillis())) }
                                            catch (e: Exception) { android.widget.Toast.makeText(context, "Not saved: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() }
                                            finally { fixing = false }
                                        }
                                    }) { Text("Mark first $k EMIs paid") }
                                }
                                OutlinedButton(onClick = { env.navigate("loans") }) { Text("Edit loan") }
                            }
                        }
                    }
                }
            }
            item {
                GlassCard(Modifier.fillMaxWidth(), strong = true) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row { Stat("Loan amount", inr(l.principal), Modifier.weight(1f)); Stat("Rate", "${l.rate}%", Modifier.weight(1f)); Stat("EMI", inr(l.emi), Modifier.weight(1f)) }
                        Row { Stat("Principal left", inr(l.outstandingPrincipal), Modifier.weight(1f)); Stat("Interest left", inr(l.interestPayable), Modifier.weight(1f), Amber); Stat("EMIs left", "${l.remaining}", Modifier.weight(1f)) }
                        // Principal outstanding is not the same as the EMI money still to pay (principal + interest).
                        Text("Still to repay on the schedule: ${inr(l.scheduledLeft)} (${l.remaining} EMIs, principal + interest)", style = MaterialTheme.typography.labelSmall)
                        Text("Total interest over the loan: ${inr(l.totalInterest)}", style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
            // 2.2: what a part-prepayment or closing the loan now would do (calculation only; nothing is recorded).
            if (l.outstandingPrincipal > 0 && l.emi > 0) item {
                val payAccounts = remember(env.data) { env.data["items"].orEmpty().filter { it.str("type") == "account" && Ledger.live(it) && Ledger.isPersonal(it) == Ledger.isPersonal(loan) } }
                PrepayCard(l, payAccounts) { amountInr, event, mode, dateMillis, account, parts, operationId ->
                    scope.launch {
                        try {
                            // One record carries the cash, the split (principal / interest / fee), the date and the paying account, so the account balance,
                            // the loan balance and spending change together or not at all.
                            val amountPaise = Ledger.paise(amountInr)
                            val split = LoanPayments.split(event, amountPaise, Ledger.paise(l.outstandingPrincipal), parts)
                            val accountRec = account?.let { a -> payAccounts.firstOrNull { it.str("id") == a.first } }
                            val problem = LoanPayments.problem(loan, event, amountPaise, split, dateMillis, System.currentTimeMillis(), accountRec)
                            if (problem != null || split == null) { android.widget.Toast.makeText(context, problem ?: "Check the amounts.", android.widget.Toast.LENGTH_LONG).show(); return@launch }
                            val data = HashMap(LoanPayments.eventRecord(loan, event, mode, amountPaise, split, dateMillis, account, env.uid, env.profile.name, System.currentTimeMillis(), operationId))
                            data["loanId"] = recordId
                            // One id per payment operation (made when the person starts recording it): a retry, a double tap or an offline replay rewrites the same record, while a second real payment of the same amount gets its own.
                            val stableId = LoanPayments.eventId(recordId, event, operationId)
                            env.repo.saveScoped(env.familyId, env.uid, "expenses", null, data, Ledger.isPersonal(loan), newId = stableId)
                        } catch (e: Exception) {
                            android.widget.Toast.makeText(context, "Could not save: ${e.message}", android.widget.Toast.LENGTH_LONG).show()
                        }
                    }
                }
            }
            // Prepayments and a closing payment are shown on their own, never as a scheduled EMI row.
            val extraPayments = LoanPayments.history(recordId, env.data["expenses"].orEmpty(), Ledger.isPersonal(loan))
            if (extraPayments.isNotEmpty()) item {
                val sum = LoanPayments.summary(recordId, extraPayments, Ledger.isPersonal(loan))
                GlassCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("PREPAYMENTS AND CLOSING PAYMENT", style = MaterialTheme.typography.labelMedium)
                        extraPayments.forEach { r ->
                            val split = LoanPayments.splitOf(r)
                            val reversed = r["reversed"] == true
                            Text("${formatDate((r["dateMillis"] as? Number)?.toLong())} • ${if (r.str("loanEvent") == "FORECLOSE") "Closing payment" else "Prepayment"} • ${inr(Ledger.amount(r))}" +
                                (r.str("account").takeIf { it.isNotBlank() && it != "None" }?.let { " from $it" } ?: ""), style = MaterialTheme.typography.bodyMedium)
                            if (split != null) Text(buildString {
                                append("Principal ${inr(Ledger.rupees(split.principal))}")
                                if (split.interest > 0) append(" • interest ${inr(Ledger.rupees(split.interest))}")
                                if (split.fee > 0) append(" • fee ${inr(Ledger.rupees(split.fee))}")
                                if (split.penalty > 0) append(" • penalty ${inr(Ledger.rupees(split.penalty))}")
                                if (split.foreclosureCharge > 0) append(" • foreclosure charge ${inr(Ledger.rupees(split.foreclosureCharge))}")
                                if (split.excess > 0) append(" • original refundable excess ${inr(Ledger.rupees(split.excess))}")
                                if (split.unallocated > 0) append(" • not classified yet ${inr(Ledger.rupees(split.unallocated))}")
                            }, style = MaterialTheme.typography.labelSmall)
                            else Text("Saved before the split was recorded: shown as the full amount.", style = MaterialTheme.typography.labelSmall)
                            if (!reversed && split != null && split.excess > 0L) {
                                val due = LoanPayments.excessDue(listOf(r))
                                Text(if (due == 0L) "No refundable excess remaining" else "Refundable excess still due: ${inr(Ledger.rupees(due))}", style = MaterialTheme.typography.labelSmall)
                            }
                            if (reversed) Text("Reversed: not counted anywhere (balance, loan, spending).", style = MaterialTheme.typography.labelSmall, color = Amber)
                            TextButton(onClick = {
                                scope.launch {
                                    try { env.repo.setFieldsScoped(env.familyId, env.uid, "expenses", r, mapOf("reversed" to !reversed, "reversedAtMillis" to if (reversed) null else System.currentTimeMillis(), "updatedAt" to System.currentTimeMillis())) }
                                    catch (e: Exception) { android.widget.Toast.makeText(context, "Not saved: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() }
                                }
                            }) { Text(if (reversed) "Restore this payment" else "Reverse this payment") }
                            if (!reversed && LoanPayments.isLinkedDebit(r)) TextButton(onClick = {
                                val plan = LoanPayments.unlinkBankDebit(r, env.data["expenses"].orEmpty(), System.currentTimeMillis())
                                if (plan.ok) scope.launch { try { env.repo.setFieldsMany(env.familyId, env.uid, "expenses", plan.changes.map { it.rec to it.fields }) } catch (e: Exception) { android.widget.Toast.makeText(context, "Not saved: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() } }
                            }) { Text("Unlink bank debit") }
                            else if (!reversed) TextButton(onClick = { matching = r }) { Text("Match to a bank debit") }
                        }
                        if (sum.cashOut > 0L) Text("Posted payments: ${inr(Ledger.rupees(sum.cashOut))} originally paid, ${inr(Ledger.rupees(sum.principal))} recorded as principal, ${inr(Ledger.rupees(sum.netSpend))} counts as spending after linked refunds. Refundable excess still due: ${inr(Ledger.rupees(sum.excess))}.", style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
            item { Text("EMI CALENDAR • tap an EMI to link its bank payment or record one", style = MaterialTheme.typography.labelMedium) }
            items(l.schedule, key = { it.no }) { s ->
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 44.dp).clip(RoundedCornerShape(10.dp)).clickable { openInst = s.no }.padding(vertical = 6.dp, horizontal = 4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("${s.no}", Modifier.width(30.dp), style = MaterialTheme.typography.labelMedium)
                    Text(formatDate(s.dueMillis), Modifier.weight(1.3f), maxLines = 1)
                    Text(inr(s.emi), Modifier.weight(1f), maxLines = 1)
                    Text(
                        when (s.status) { "PAID" -> "Paid"; "PARTIAL" -> "Part paid"; "OVERDUE" -> "Overdue"; "DUE" -> "Due soon"; else -> "Upcoming" },
                        color = when (s.status) { "PAID" -> Green; "OVERDUE" -> Red; "DUE", "PARTIAL" -> Amber; else -> MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f) },
                        style = MaterialTheme.typography.labelMedium
                    )
                }
            }
        }
    }
}

// ---------- transfer ----------

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TransferScreen(env: AppEnv) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val items = env.data["items"].orEmpty()
    val instruments = items.filter { Ledger.live(it) && it.str("type") in listOf("account", "card") }
    val accounts = instruments.filter { it.str("type") == "account" }
    var fromKey by remember(env.uid, env.familyId) { mutableStateOf<Pair<Boolean, String>?>(null) }
    var toKey by remember(env.uid, env.familyId) { mutableStateOf<Pair<Boolean, String>?>(null) }
    val from = accounts.firstOrNull { Ledger.scopedKey(it) == fromKey } ?: accounts.firstOrNull()
    val destinations = if (from == null) emptyList() else instruments.filter {
        Ledger.isPersonal(it) == Ledger.isPersonal(from) && Ledger.id(it) != Ledger.id(from)
    }
    val to = destinations.firstOrNull { Ledger.scopedKey(it) == toKey }
    var saving by remember { mutableStateOf(false) }
    var amount by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var at by remember { mutableStateOf(System.currentTimeMillis()) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Transfer", onBack = env.onBack, compact = true)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Moving money between your own accounts, or paying a credit card, is not counted as income or spending.", style = MaterialTheme.typography.bodySmall)
            if (accounts.isEmpty()) {
                Text("Add an account first.", fontWeight = FontWeight.SemiBold)
                Button(onClick = { env.navigate("accounts") }) { Text("Add account") }
                return@Column
            }
            Text("From", style = MaterialTheme.typography.labelLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                accounts.forEach { account ->
                    GlassFilterChip(from == account, { fromKey = Ledger.scopedKey(account); toKey = null }, {
                        Text(account.str("title") + if (Ledger.isPersonal(account)) " · Only me" else " · Family")
                    })
                }
            }
            Text("To", style = MaterialTheme.typography.labelLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                destinations.forEach { destination ->
                    val icon = if (destination.str("type") == "card") Icons.Outlined.CreditCard else Icons.Outlined.AccountBalance
                    GlassFilterChip(to == destination, { toKey = Ledger.scopedKey(destination) }, { Text(destination.str("title")) },
                        leadingIcon = { Icon(icon, null, Modifier.size(16.dp)) })
                }
            }
            GlassInputField(amount, { s -> amount = s.asciiDigits().filter { it.isDigit() || it == '.' } }, label = { Text("Amount (₹)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth())
            if (amount.isNotEmpty()) com.familyhub.app.ui.common.Numerals.amountProblem(amount)?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelMedium) }
            GlassInputField(note, { note = it }, label = { Text("Note (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedButton(onClick = {
                val c = Calendar.getInstance().apply { timeInMillis = at }
                DatePickerDialog(context, { _, y, m, d -> at = Calendar.getInstance().apply { clear(); set(y, m, d, 12, 0, 0) }.timeInMillis }, c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH)).show()
            }) { Text("Date: " + formatDate(at)) }
            Button(
                onClick = {
                    val a = amount.toDoubleOrNull() ?: return@Button
                    if (from == null || to == null || saving) return@Button
                    saving = true
                    scope.launch {
                        try {
                            DueActions.transfer(env, from, to, a, at, note)
                            android.widget.Toast.makeText(context, "Saved", android.widget.Toast.LENGTH_SHORT).show()
                            env.onBack()
                        } catch (e: Exception) {
                            android.widget.Toast.makeText(context, "Could not save: ${e.message}", android.widget.Toast.LENGTH_LONG).show()
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = !saving && from != null && to != null && (amount.toDoubleOrNull() ?: 0.0) > 0,
                modifier = Modifier.fillMaxWidth()
            ) { Text(if (to?.str("type") == "card") "Pay card" else "Transfer") }
        }
    }
}

private fun rupeesToPaise(text: String): Long = text.toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0 }?.let(Ledger::paise) ?: 0L

/** "What if I prepay?" on a loan: interest and months saved, from this loan's own figures; bank charges not included. */
@Composable
private fun PrepayCard(
    l: Ledger.LoanStatus, accounts: List<Map<String, Any?>>,
    onRecord: (amountInr: Double, event: String, mode: String, dateMillis: Long, account: Pair<String, String>?, parts: LoanPayments.Parts, operationId: String) -> Unit
) {
    val ctx = LocalContext.current
    var payDate by rememberSaveable { mutableStateOf(Ledger.startOfDay(System.currentTimeMillis()) + 12 * 3_600_000L) }
    var payAccountId by rememberSaveable { mutableStateOf("") }
    var feeText by rememberSaveable { mutableStateOf("") }
    var interestText by rememberSaveable { mutableStateOf("") }
    var penaltyText by rememberSaveable { mutableStateOf("") }
    var closeChargeText by rememberSaveable { mutableStateOf("") }
    var excessText by rememberSaveable { mutableStateOf("") }
    var confirm by rememberSaveable { mutableStateOf<String?>(null) }
    var opId by rememberSaveable { mutableStateOf("") }
    // A new operation id each time recording starts; the dialog keeps it, so a double tap or retry of this one payment is idempotent.
    fun startRecording(kind: String) { opId = LoanPayments.newOperationId(); confirm = kind }
    var open by rememberSaveable { mutableStateOf(false) }
    var amountText by rememberSaveable { mutableStateOf("") }
    confirm?.let { c ->
        val amt = amountText.toDoubleOrNull()?.takeIf { it.isFinite() && it > 0 }
        if (amt == null) confirm = null else AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text(if (c == "FORECLOSE") "Record closing payment?" else "Record prepayment?") },
            text = {
                // Scrolls, so the charge field and Record stay reachable with the keyboard open on a small screen (UX-LOAN-1).
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("${inr(amt)} paid towards ${l.title}" + if (c == "FORECLOSE") ", closing the loan." else if (c.endsWith("EMI")) ", keeping the months and lowering the EMI." else ", keeping the EMI so the loan ends sooner.")
                    OutlinedButton(onClick = {
                        val cal = Calendar.getInstance().apply { timeInMillis = payDate }
                        DatePickerDialog(ctx, { _, y, m, d -> payDate = Calendar.getInstance().apply { clear(); set(y, m, d, 12, 0, 0) }.timeInMillis }, cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH)).show()
                    }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Paid on ${formatDate(payDate)}") }
                    Text("Paid from", style = MaterialTheme.typography.labelMedium)
                    ChoiceChips(listOf("Not from an account") + accounts.map { it.str("title") }, accounts.firstOrNull { it.str("id") == payAccountId }?.str("title") ?: "Not from an account", { t -> payAccountId = accounts.firstOrNull { it.str("title") == t }?.str("id").orEmpty() }, scroll = true)
                    Text("What the lender's statement says besides principal (leave blank if unknown; it stays unclassified, never assumed to be interest):", style = MaterialTheme.typography.labelSmall)
                    listOf(
                        Triple("Interest (₹)", interestText, { v: String -> interestText = v }),
                        Triple("Fee (₹)", feeText, { v: String -> feeText = v }),
                        Triple("Penalty (₹)", penaltyText, { v: String -> penaltyText = v }),
                        Triple("Foreclosure charge (₹)", closeChargeText, { v: String -> closeChargeText = v }),
                        Triple("Excess to be refunded (₹)", excessText, { v: String -> excessText = v })
                    ).forEach { (label, value, set) ->
                        GlassInputField(
                            value = value, onValueChange = { v -> set(v.asciiDigits().filter { it.isDigit() || it == '.' }.take(10)) },
                            singleLine = true, label = { Text(label) },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth()
                        )
                    }
                    Text(if (payAccountId.isBlank()) "No account balance changes." else "The full ${inr(amt)} leaves this account once. Only the part above the principal (interest, charges) counts as spending; the principal lowers what you owe.", style = MaterialTheme.typography.labelSmall)
                }
            },
            confirmButton = { TextButton(onClick = { val acc = accounts.firstOrNull { it.str("id") == payAccountId }?.let { it.str("id") to it.str("title") }; confirm = null; onRecord(amt, c.substringBefore(':'), c.substringAfter(':', "TENURE"), payDate, acc, LoanPayments.Parts(interest = rupeesToPaise(interestText), fee = rupeesToPaise(feeText), penalty = rupeesToPaise(penaltyText), foreclosureCharge = rupeesToPaise(closeChargeText), excess = rupeesToPaise(excessText)), opId); amountText = ""; feeText = ""; interestText = ""; penaltyText = ""; closeChargeText = ""; excessText = ""; open = false }) { Text("Record") } },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("Cancel") } }
        )
    }
    GlassCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("What if I prepay?", fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                TextButton(onClick = { open = !open }) { Text(if (open) "Hide" else "Calculate") }
            }
            if (open) {
                val balance = Ledger.paise(l.outstandingPrincipal)
                val emi = Ledger.paise(l.emi)
                GlassInputField(
                    value = amountText, onValueChange = { v -> amountText = v.asciiDigits().filter { it.isDigit() || it == '.' }.take(12) },
                    singleLine = true, label = { Text("Prepayment amount (₹)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(onClick = { amountText = Ledger.round2(l.outstandingPrincipal).toString() }) { Text("Close the loan") }
                }
                val prepay = amountText.toDoubleOrNull()?.takeIf { it.isFinite() && it > 0 }?.let(Ledger::paise)
                if (prepay != null) {
                    val tenure = com.familyhub.app.money.LoanPrepay.effect(balance, l.rate, emi, prepay, com.familyhub.app.money.LoanPrepay.Mode.REDUCE_TENURE)
                    val lower = com.familyhub.app.money.LoanPrepay.effect(balance, l.rate, emi, prepay, com.familyhub.app.money.LoanPrepay.Mode.REDUCE_EMI)
                    when {
                        tenure == null -> Text("These loan figures cannot be simulated (check the rate, EMI and principal left).", style = MaterialTheme.typography.bodySmall)
                        tenure.closes -> Text("Paying ${inr(Ledger.rupees(tenure.prepayPaise))} (the principal left) closes the loan now and saves ${inr(Ledger.rupees(tenure.interestSavedPaise))} of interest still to come.",
                            style = MaterialTheme.typography.bodyMedium)
                        else -> {
                            Text("Keep the EMI: the loan ends ${tenure.monthsSaved} month${if (tenure.monthsSaved == 1) "" else "s"} sooner (${tenure.after.months} EMIs left) and you save ${inr(Ledger.rupees(tenure.interestSavedPaise))} of interest.",
                                style = MaterialTheme.typography.bodyMedium)
                            lower?.let { Text("Keep the months: the EMI becomes ${inr(Ledger.rupees(it.emiAfterPaise))} and you save ${inr(Ledger.rupees(it.interestSavedPaise))} of interest.",
                                style = MaterialTheme.typography.bodyMedium) }
                        }
                    }
                }
                if (prepay != null) {
                    val closing = prepay >= balance
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (closing) TextButton(onClick = { startRecording("FORECLOSE") }) { Text("Record closing payment") }
                        else {
                            TextButton(onClick = { startRecording("PREPAY:TENURE") }) { Text("Record: keep EMI") }
                            TextButton(onClick = { startRecording("PREPAY:EMI") }) { Text("Record: lower EMI") }
                        }
                    }
                }
                Text("The numbers above are a calculation. Recording saves the payment you actually made, so this loan's balance and schedule follow it; your bank's own statement stays the final word. Prepayment or foreclosure charges are not included.",
                    style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}
