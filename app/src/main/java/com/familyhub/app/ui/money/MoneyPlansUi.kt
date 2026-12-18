package com.familyhub.app.ui.money

import com.familyhub.app.ui.common.asciiDigits
import android.app.DatePickerDialog
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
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
import com.familyhub.app.core.theme.GlassFilterChip
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.MoneyPlans
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.hub.itemsInSpace
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.noonToday
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.launch
import java.util.Calendar

private val PGain = Color(0xFF1B8A3A)
private val PLoss = Color(0xFFD93025)
private val PMuted = Color(0xFF8A8A8E)
private fun prs(p: Long) = inr(Ledger.rupees(p))

@Composable
private fun PStat(label: String, value: String, modifier: Modifier = Modifier, color: Color = Color.Unspecified) {
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f), maxLines = 1)
        Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = color, maxLines = 1)
    }
}

/** Money 2.2: year review (financial or calendar year), reimbursements, lending and sinking funds, from the one ledger. */
@Composable
fun MoneyPlansScreen(env: AppEnv) {
    val ledger = env.data["expenses"].orEmpty()
    val now = remember { System.currentTimeMillis() }
    var tab by rememberSaveable { mutableStateOf("year") }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Plans & reviews", onBack = env.onBack, compact = true) {}
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("year" to "Year review", "salary" to "Salary", "claims" to "Reimbursements", "lending" to "Lending", "sinking" to "Sinking funds").forEach { (k, l) ->
                GlassFilterChip(selected = tab == k, onClick = { tab = k }, label = { Text(l, maxLines = 1) })
            }
        }
        when (tab) {
            "year" -> YearReview(ledger, now)
            "salary" -> SalaryTab(ledger, now)
            "claims" -> Reimbursements(env, ledger, now)
            "lending" -> Lending(env, ledger)
            else -> SinkingFunds(env, now)
        }
    }
}

@Composable
private fun YearReview(ledger: List<Map<String, Any?>>, now: Long) {
    var fy by rememberSaveable { mutableStateOf(true) }
    var offset by rememberSaveable { mutableIntStateOf(0) }
    val period = remember(fy, offset) {
        if (fy) MoneyPlans.financialYear(Calendar.getInstance().apply { timeInMillis = MoneyPlans.financialYearOf(now).from }.get(Calendar.YEAR) + offset)
        else MoneyPlans.calendarYear(Calendar.getInstance().apply { timeInMillis = now }.get(Calendar.YEAR) + offset)
    }
    val s = remember(ledger, period) { MoneyPlans.summary(ledger, period) }
    LazyColumn(contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                GlassFilterChip(selected = fy, onClick = { fy = true; offset = 0 }, label = { Text("Financial year") })
                GlassFilterChip(selected = !fy, onClick = { fy = false; offset = 0 }, label = { Text("Calendar year") })
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { offset-- }) { Text("‹ Earlier") }
                Text(period.label, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                TextButton(enabled = offset < 0, onClick = { offset++ }) { Text("Later ›") }
            }
        }
        item {
            GlassCard(Modifier.fillMaxWidth(), strong = true) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row { PStat("Income", prs(s.incomePaise), Modifier.weight(1f), PGain); PStat("Spent", prs(s.spentPaise), Modifier.weight(1f)) }
                    Row { PStat("Saved", prs(s.savedPaise), Modifier.weight(1f)); PStat("Invested", prs(s.investedPaise), Modifier.weight(1f)) }
                    val left = s.incomePaise - s.spentPaise
                    Text("Income minus spending: ${prs(left)}", color = if (left >= 0) PGain else PLoss, style = MaterialTheme.typography.bodyMedium)
                    if (s.refundsPaise > 0) Text("Money back of ${prs(s.refundsPaise)} lowered spending.", style = MaterialTheme.typography.labelSmall)
                    if (s.entries == 0) Text("No entries in this period.", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        if (s.byMonth.any { it.second > 0 }) item {
            val top = s.byMonth.maxOf { it.second }.coerceAtLeast(1L)
            GlassCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("SPENDING BY MONTH", style = MaterialTheme.typography.labelMedium)
                    s.byMonth.forEach { (m, p) ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(java.text.SimpleDateFormat("MMM yy", java.util.Locale.getDefault()).format(java.util.Date(m)), Modifier.width(64.dp), style = MaterialTheme.typography.labelSmall)
                            LinearProgressIndicator(progress = { p.toFloat() / top }, modifier = Modifier.weight(1f))
                            Text(prs(p), Modifier.width(96.dp).padding(start = 8.dp), style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            }
        }
        if (s.byCategory.isNotEmpty()) item {
            GlassCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("TOP CATEGORIES", style = MaterialTheme.typography.labelMedium)
                    s.byCategory.take(8).forEach { (c, p) -> Row { Text(c, Modifier.weight(1f)); Text(prs(p)) } }
                    s.biggest?.let { b -> Text("Biggest: ${b.str("title").ifBlank { "Payment" }} • ${prs(Ledger.paise(Ledger.spendAmount(b)))} on ${formatDate(b.lng("dateMillis"))}", style = MaterialTheme.typography.labelSmall) }
                }
            }
        }
        if (s.records.isNotEmpty()) item {
            GlassCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("RECORDS YOU MAY NEED AT TAX TIME", style = MaterialTheme.typography.labelMedium)
                    s.records.forEach { (c, p) -> Row { Text(c, Modifier.weight(1f)); Text(prs(p)) } }
                    Text("Totals of these categories only. What you can claim depends on your situation; check with a tax adviser.", style = MaterialTheme.typography.labelSmall, color = PMuted)
                }
            }
        }
    }
}

@Composable
private fun Reimbursements(env: AppEnv, ledger: List<Map<String, Any?>>, now: Long) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val items = remember(ledger) { MoneyPlans.reimbursements(ledger) }
    val totals = remember(items) { MoneyPlans.reimbursementTotals(items) }
    var marking by remember { mutableStateOf(false) }
    var receiving by remember { mutableStateOf<MoneyPlans.Reimbursement?>(null) }
    fun toast(t: String) = android.widget.Toast.makeText(context, t, android.widget.Toast.LENGTH_LONG).show()
    fun rec(id: String) = ledger.firstOrNull { it.str("id") == id }
    LazyColumn(contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            GlassCard(Modifier.fillMaxWidth(), strong = true) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    PStat("Still to be paid back", prs(totals.outstandingPaise), color = if (totals.outstandingPaise > 0) PLoss else Color.Unspecified)
                    Text("${totals.openCount} open claim${if (totals.openCount == 1) "" else "s"}" + (totals.oldestOpenMillis?.let { " • oldest from ${formatDate(it)}" } ?: ""), style = MaterialTheme.typography.bodySmall)
                    totals.byPayer.forEach { (who, p) -> Text("$who: ${prs(p)}", style = MaterialTheme.typography.labelMedium) }
                }
            }
        }
        item { FilledTonalButton(onClick = { marking = true }) { Text("Mark a spend to be paid back") } }
        if (items.isEmpty()) item { Text("Mark work trips, medical bills or anything someone will pay you back for. When the money arrives, link it here: the spend then stops counting as yours.", style = MaterialTheme.typography.bodySmall) }
        items(items.sortedWith(compareBy<MoneyPlans.Reimbursement> { it.settled }.thenByDescending { it.atMillis })) { r ->
            GlassCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row { Text(r.title.ifBlank { "Spend" }, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f)); Text(prs(r.amountPaise)) }
                    Text("${formatDate(r.atMillis)} • from ${r.from}" + (if (r.claimNumber.isNotBlank()) " • claim ${r.claimNumber}" else ""), style = MaterialTheme.typography.labelSmall, color = PMuted)
                    if (r.isInsurance) Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                        MoneyPlans.CLAIM_STATUSES.forEach { st ->
                            GlassFilterChip(selected = r.claimStatus == st, onClick = {
                                val spend = rec(r.id) ?: return@GlassFilterChip
                                scope.launch {
                                    try { env.repo.setFieldsScoped(env.familyId, env.uid, "expenses", spend, mapOf("claimStatus" to st, "updatedAt" to System.currentTimeMillis())) }
                                    catch (e: Exception) { toast("Not saved: " + (e.message ?: "try again")) }
                                }
                            }, label = { Text(st) })
                        }
                    }
                    if (r.rejected) Text("Claim rejected: no longer counted as money to come" + (if (r.receivedPaise > 0) " (${prs(r.receivedPaise)} received stays linked)" else ""), color = PMuted, style = MaterialTheme.typography.labelMedium)
                    else if (r.settled) Text("Paid back in full", color = PGain, style = MaterialTheme.typography.labelMedium)
                    else Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Waiting for ${prs(r.outstandingPaise)}" + (if (r.receivedPaise > 0) " (${prs(r.receivedPaise)} received)" else ""), Modifier.weight(1f), style = MaterialTheme.typography.labelMedium)
                        TextButton(onClick = { receiving = r }) { Text("Link money received") }
                    }
                }
            }
        }
    }
    if (marking) {
        var from by rememberSaveable { mutableStateOf("Employer") }
        // Insurance claims: pick a saved policy, then the bill; the claim is tracked like any other money owed back.
        val policies = remember(env.data) { env.data["items"].orEmpty().filter { it.str("type") == "policy" && Ledger.live(it) } }
        var policy by remember { mutableStateOf<Map<String, Any?>?>(null) }
        var claimNo by rememberSaveable { mutableStateOf("") }
        val spends = remember(ledger) {
            ledger.filter { Ledger.isSpend(it) && it["reimbursable"] != true && (it.lng("dateMillis") ?: 0L) > now - 365L * 86_400_000L }
                .sortedByDescending { it.lng("dateMillis") ?: 0L }.take(40)
        }
        AlertDialog(onDismissRequest = { marking = false }, title = { Text("Who pays you back?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (policy == null) GlassInputField(value = from, onValueChange = { from = it.take(40) }, singleLine = true, label = { Text("For example Employer, Insurer, Asha") }, modifier = Modifier.fillMaxWidth())
                    if (policies.isNotEmpty()) {
                        Text("Or an insurance claim on:", style = MaterialTheme.typography.labelMedium)
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            policies.forEach { p -> GlassFilterChip(selected = policy === p, onClick = { policy = if (policy === p) null else p }, label = { Text(p.str("title").ifBlank { "Policy" }, maxLines = 1) }) }
                        }
                        if (policy != null) GlassInputField(value = claimNo, onValueChange = { claimNo = it.take(40) }, singleLine = true, label = { Text("Claim number (optional)") }, modifier = Modifier.fillMaxWidth())
                    }
                    Text("Then tap the spend:", style = MaterialTheme.typography.labelMedium)
                    LazyColumn(Modifier.heightIn(max = 360.dp)) {
                        items(spends) { r ->
                            Column(Modifier.fillMaxWidth().clickable {
                                marking = false
                                scope.launch {
                                    val pol = policy
                                    try { env.repo.setFieldsScoped(env.familyId, env.uid, "expenses", r, if (pol != null) MoneyPlans.insuranceClaim(Ledger.instrumentRouteKey(pol), pol.str("title"), claimNo, System.currentTimeMillis()) else mapOf("reimbursable" to true, "reimburseFrom" to from.trim().ifBlank { "Not set" }, "updatedAt" to System.currentTimeMillis())) }
                                    catch (e: Exception) { toast("Not saved: " + (e.message ?: "try again")) }
                                }
                            }.padding(vertical = 6.dp)) {
                                Text(r.str("title").ifBlank { "Payment" } + " • " + inr(Ledger.amount(r)), style = MaterialTheme.typography.bodyMedium)
                                Text(formatDate(r.lng("dateMillis")) + " • " + r.str("category").ifBlank { "Other" }, style = MaterialTheme.typography.labelSmall, color = PMuted)
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { marking = false }) { Text("Close") } })
    }
    receiving?.let { claim ->
        val spend = rec(claim.id)
        // Money in after the spend (up to six months), in the same space, not linked yet and not more than what is owed.
        val credits = remember(ledger, claim) {
            ledger.filter { r ->
                spend != null && (r[PRIVATE_FLAG] == true) == (spend[PRIVATE_FLAG] == true) && Ledger.live(r) && r.str("type").uppercase() == "INCOME" &&
                    r.str("refundOf").isBlank() && Ledger.paiseOf(r) in 1L..claim.outstandingPaise &&
                    (r.lng("dateMillis") ?: 0L) >= claim.atMillis - 86_400_000L && (r.lng("dateMillis") ?: 0L) <= claim.atMillis + 183L * 86_400_000L
            }.sortedBy { it.lng("dateMillis") ?: 0L }
        }
        AlertDialog(onDismissRequest = { receiving = null }, title = { Text("Link money received") },
            text = {
                if (spend == null || credits.isEmpty()) Text("No money in that could be this payment yet. When it arrives (for example from your bank SMS), link it here.")
                else LazyColumn(Modifier.heightIn(max = 380.dp)) {
                    items(credits) { c ->
                        Column(Modifier.fillMaxWidth().clickable {
                            receiving = null
                            scope.launch {
                                try { env.repo.applyRefund(env.familyId, env.uid, spend, c, false) }
                                catch (e: Exception) { toast(e.message ?: "Not linked. Try again online.") }
                            }
                        }.padding(vertical = 6.dp)) {
                            Text(c.str("title").ifBlank { "Money in" } + " • " + inr(Ledger.amount(c)), style = MaterialTheme.typography.bodyMedium)
                            Text(formatDate(c.lng("dateMillis")), style = MaterialTheme.typography.labelSmall, color = PMuted)
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { receiving = null }) { Text("Close") } })
    }
}

@Composable
private fun Lending(env: AppEnv, ledger: List<Map<String, Any?>>) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val balances = remember(ledger) { MoneyPlans.lendingBalances(ledger) }
    var adding by remember { mutableStateOf(false) }
    LazyColumn(contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            GlassCard(Modifier.fillMaxWidth(), strong = true) {
                Row(Modifier.padding(14.dp)) {
                    PStat("Others owe you", prs(balances.filter { it.owedToMePaise > 0 }.sumOf { it.owedToMePaise }), Modifier.weight(1f), PGain)
                    PStat("You owe", prs(-balances.filter { it.owedToMePaise < 0 }.sumOf { it.owedToMePaise }), Modifier.weight(1f), PLoss)
                }
            }
        }
        item { FilledTonalButton(onClick = { adding = true }) { Text("Record money lent, borrowed or paid back") } }
        if (balances.isEmpty()) item { Text("Nothing owed either way. Money you lend or borrow is recorded as a move, so it never counts as spending or income.", style = MaterialTheme.typography.bodySmall) }
        items(balances) { b ->
            GlassCard(Modifier.fillMaxWidth()) {
                Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(b.person, fontWeight = FontWeight.SemiBold)
                        Text("${b.entries} entr${if (b.entries == 1) "y" else "ies"} • last ${formatDate(b.lastMillis)}", style = MaterialTheme.typography.labelSmall, color = PMuted)
                    }
                    Text(if (b.owedToMePaise > 0) "owes you ${prs(b.owedToMePaise)}" else "you owe ${prs(-b.owedToMePaise)}",
                        color = if (b.owedToMePaise > 0) PGain else PLoss, style = MaterialTheme.typography.labelMedium)
                }
            }
        }
    }
    if (adding) {
        var person by rememberSaveable { mutableStateOf("") }
        var flow by rememberSaveable { mutableStateOf(MoneyPlans.LENT) }
        var amount by rememberSaveable { mutableStateOf("") }
        var at by rememberSaveable { mutableLongStateOf(noonToday()) }
        var shared by rememberSaveable { mutableStateOf(false) }
        val value = amount.toDoubleOrNull()?.takeIf { it.isFinite() && it > 0 }
        AlertDialog(onDismissRequest = { adding = false }, title = { Text("Lending") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    GlassInputField(value = person, onValueChange = { person = it.take(40) }, singleLine = true, label = { Text("Person") }, modifier = Modifier.fillMaxWidth())
                    listOf(MoneyPlans.LENT to "I lent", MoneyPlans.REPAID_TO_ME to "They paid me back", MoneyPlans.BORROWED to "I borrowed", MoneyPlans.REPAID_BY_ME to "I paid them back").forEach { (k, l) ->
                        Row(Modifier.fillMaxWidth().clickable { flow = k }, verticalAlignment = Alignment.CenterVertically) { RadioButton(selected = flow == k, onClick = { flow = k }); Text(l) }
                    }
                    GlassInputField(value = amount, onValueChange = { v -> amount = v.asciiDigits().filter { it.isDigit() || it == '.' }.take(12) }, singleLine = true,
                        label = { Text("Amount (₹)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth())
                    TextButton(onClick = {
                        val c = Calendar.getInstance().apply { timeInMillis = at }
                        DatePickerDialog(context, { _, y, m, d -> at = Calendar.getInstance().apply { clear(); set(y, m, d, 12, 0, 0) }.timeInMillis },
                            c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH)).show()
                    }) { Text("Date: " + formatDate(at)) }
                    if (env.familyId.isNotBlank()) Row(verticalAlignment = Alignment.CenterVertically) { Text("Share with the family", Modifier.weight(1f)); Switch(checked = shared, onCheckedChange = { shared = it }) }
                }
            },
            confirmButton = {
                TextButton(enabled = value != null && person.isNotBlank(), onClick = {
                    adding = false
                    val data = MoneyPlans.lendingEntry(person, flow, value ?: 0.0, at, env.uid, env.profile.name, System.currentTimeMillis()) + mapOf("familyId" to env.familyId, "createdByUid" to env.uid)
                    scope.launch {
                        try { env.repo.saveScoped(env.familyId, env.uid, "expenses", null, data, !shared || env.familyId.isBlank()) }
                        catch (e: Exception) { android.widget.Toast.makeText(context, "Not saved: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() }
                    }
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { adding = false }) { Text("Cancel") } })
    }
}

@Composable
private fun SinkingFunds(env: AppEnv, now: Long) {
    val goals = env.itemsInSpace().filter { it.str("type") == "goal" && Ledger.live(it) && it["archived"] != true && it.lng("targetMillis") != null }
        .sortedBy { it.lng("targetMillis") ?: 0L }
    LazyColumn(contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Money set aside for known costs (insurance, school fees, a holiday) by a date.", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                TextButton(onClick = { env.navigate("goals") }) { Text("Manage goals") }
            }
        }
        if (goals.isEmpty()) item { Text("Add a savings goal with a target amount and a target date to plan it here.", style = MaterialTheme.typography.bodySmall) }
        items(goals) { g ->
            val sk = MoneyPlans.sinking((g["amountInr"] as? Number)?.toDouble() ?: 0.0, (g["savedInr"] as? Number)?.toDouble() ?: 0.0,
                g.lng("createdAt"), g.lng("targetMillis") ?: now, now)
            GlassCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row { Text(g.str("title").ifBlank { "Goal" }, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f)); Text("by ${formatDate(g.lng("targetMillis"))}", style = MaterialTheme.typography.labelSmall) }
                    LinearProgressIndicator(progress = { if (sk.targetPaise > 0) (sk.savedPaise.toFloat() / sk.targetPaise).coerceIn(0f, 1f) else 0f }, modifier = Modifier.fillMaxWidth())
                    Text("${prs(sk.savedPaise)} of ${prs(sk.targetPaise)}", style = MaterialTheme.typography.bodySmall)
                    Text(when {
                        sk.reached -> "Reached."
                        sk.overdue -> "The date has passed: ${prs(sk.targetPaise - sk.savedPaise)} still to set aside."
                        else -> "Set aside ${prs(sk.monthlyPaise)} a month for ${sk.monthsLeft} month${if (sk.monthsLeft == 1) "" else "s"}."
                    }, style = MaterialTheme.typography.labelMedium, color = if (sk.overdue) PLoss else Color.Unspecified)
                    sk.onTrack?.let { on -> if (!sk.reached) Text(if (on) "On track." else "Behind: ${prs((sk.expectedByNowPaise ?: 0L) - sk.savedPaise)} less than an even share by now.",
                        style = MaterialTheme.typography.labelSmall, color = if (on) PGain else PLoss) }
                }
            }
        }
    }
}

/** Money 2.2 salary tracking: salary credits by month from the ledger, the usual pay day and changes; nothing estimated. */
@Composable
private fun SalaryTab(ledger: List<Map<String, Any?>>, now: Long) {
    val s = remember(ledger, now) { MoneyPlans.salary(ledger, now) }
    val monthName = remember { java.text.DateFormatSymbols(java.util.Locale.ENGLISH).shortMonths }
    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Text("Income entries in the Salary category, or with salary words such as \"SAL CR\" in the bank message. " +
                "Change an entry's category to Salary to include it.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (s.months.isEmpty()) item { Text("No salary credits found yet.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
        else item {
            GlassCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    s.usualDay?.let { Text("Usually arrives by day $it of the month") }
                    s.changePaise?.let { c -> if (c != 0L) Text((if (c > 0) "Up " else "Down ") + inr(Ledger.rupees(kotlin.math.abs(c))) + " from the month before",
                        color = if (c > 0) Color(0xFF34C759) else MaterialTheme.colorScheme.error) }
                    if (s.lateThisMonth) Text("This month's salary has not been recorded yet. If it has arrived, check the bank message was imported.",
                        color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        items(s.months.take(24), key = { it.year * 12 + it.month }) { m ->
            GlassCard(Modifier.fillMaxWidth()) {
                Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("${monthName[m.month]} ${m.year}", fontWeight = FontWeight.SemiBold)
                        Text(if (m.credits > 1) "${m.credits} credits, last on day ${m.lastDay}" else "On day ${m.lastDay}", style = MaterialTheme.typography.bodySmall)
                    }
                    Text(inr(Ledger.rupees(m.paise)), fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

