package com.familyhub.app.ui.money

import com.familyhub.app.ui.common.asciiDigits
import com.familyhub.app.money.FinanceMonth
import com.familyhub.app.money.Ledger
import com.familyhub.app.core.theme.GlassDialog
import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.*
import com.familyhub.app.ui.modules.DAY_MS
import com.familyhub.app.money.BudgetPace as B
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.str
import java.io.File

/** A card chosen on the Card Bills screen, opened here with its billing cycle. */
object InsightsLink {
    var pendingCard: String? = null
}

private val MODES = listOf("This month", "Last month", "Pick month", "Custom", "Card cycle")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun InsightsScreen(env: AppEnv) {
    val context = LocalContext.current
    val now = remember { System.currentTimeMillis() }
    val allExpenses = env.data["expenses"].orEmpty()
    val cards = env.data["items"].orEmpty().filter { Ledger.live(it) && it.str("type") == "card" && Ledger.id(it).isNotBlank() }

    val linkedCard = remember { InsightsLink.pendingCard.also { InsightsLink.pendingCard = null } }
    var mode by rememberSaveable { mutableStateOf(if (linkedCard != null) "Card cycle" else "This month") }
    var monthOffset by rememberSaveable { mutableStateOf(0) }
    var customFrom by rememberSaveable { mutableStateOf<Long?>(monthStart(now, 0)) }
    var customTo by rememberSaveable { mutableStateOf<Long?>(now) }
    var cardKey by rememberSaveable(env.uid, env.familyId) { mutableStateOf(linkedCard) }
    var billed by rememberSaveable { mutableStateOf(false) }
    var scope by rememberSaveable { mutableStateOf("Everyone") }
    var categoryFilter by rememberSaveable { mutableStateOf<String?>(null) }
    var merchantFilter by rememberSaveable(env.uid, env.familyId) { mutableStateOf<String?>(null) }
    var merchantSearch by rememberSaveable(env.uid, env.familyId) { mutableStateOf("") }
    var merchantLimit by rememberSaveable(env.uid, env.familyId) { mutableStateOf(8) }
    var showSettings by remember { mutableStateOf(false) }
    val startDay = monthStartDay(env.userDoc)
    val budgets = categoryBudgets(env.userDoc)
    val rollover = (env.userDoc["budgetRollover"] as? List<*>)?.filterIsInstance<String>()?.toSet().orEmpty()
    fun bms(add: Int): Long = budgetMonthStart(now, startDay, add)

    // The period being looked at.
    val card = cardKey?.let { Ledger.instrumentForRoute(cards, "card", it) } ?: cards.firstOrNull().takeIf { cardKey == null }
    val cycle = card?.let { CardCycle.of(it, now) }
    val (from, to) = when (mode) {
        "Last month" -> bms(-1) to bms(0) - 1
        "Pick month" -> bms(monthOffset) to bms(monthOffset + 1) - 1
        "Custom" -> {
            val f = customFrom ?: monthStart(now, 0)
            val t = customTo ?: now
            minOf(f, t) to endOfDay(maxOf(f, t))
        }
        "Card cycle" -> if (cycle == null) monthStart(now, 0) to now
        else if (billed) cycle.billedStart to cycle.billedEnd else cycle.currentStart to cycle.currentEnd
        else -> bms(0) to bms(1) - 1
    }
    val monthLike = mode == "This month" || mode == "Last month" || mode == "Pick month"
    val periodLabel = when {
        monthLike && startDay == 1 -> monthLabel(from)
        monthLike -> monthLabel(if (startDay > 15) to else from) + " (${shortDate(from)} – ${shortDate(to)})"
        else -> "${shortDate(from)} – ${shortDate(to)}"
    }

    fun inScope(r: Rec): Boolean = when (scope) {
        "Me" -> r.str("memberUid").ifBlank { r.str("createdByUid") }.let { uid ->
            if (uid.isBlank()) Ledger.isPersonal(r) else uid == env.uid
        }
        else -> true
    }
    val canUseLegacyCardName = card != null && cards.count {
        Ledger.isPersonal(it) == Ledger.isPersonal(card) && it.str("title") == card.str("title")
    } == 1
    fun cardFilter(r: Rec): Boolean = mode != "Card cycle" ||
        (card != null && (r.str("cardId").isNotBlank() || canUseLegacyCardName) && Ledger.touchesCard(r, card))

    // Worked out once per period and filter (not on every redraw), with the same rules as the Finance
    // dashboard: totals in paise, refunds lower spending and are never income.
    val L = com.familyhub.app.money.Ledger
    fun rs(p: Long) = L.rupees(p)
    fun byKey(list: List<Rec>, key: (Rec) -> String): List<Pair<String, Double>> =
        list.groupBy(key).map { (k, l) -> k to rs(l.sumOf { L.paise(amountOf(it)) }) }.sortedByDescending { it.second }
    val totals = remember(allExpenses, from, to, scope, mode, card) {
        L.totals(allExpenses, from, to) { inScope(it) && cardFilter(it) }
    }
    val periodSpends = totals.spends
    val periodIncome = remember(allExpenses, from, to, scope, mode, card) {
        allExpenses.filter { isIncome(it) && inRange(it, from, to) && inScope(it) && cardFilter(it) }
    }
    val periodRefunds = remember(allExpenses, from, to, scope, mode, card) {
        allExpenses.filter { isRefund(it) && inRange(it, from, to) && inScope(it) && cardFilter(it) }
    }
    val spent = rs(totals.spent)
    val refunds = rs(totals.refunds)
    val earned = rs(periodIncome.sumOf { L.paiseOf(it) })

    // Same length period just before, for comparison.
    val length = (to - from).coerceAtLeast(DAY_MS)
    val prevSpent = remember(allExpenses, from, to, scope, mode, card) {
        rs(L.totals(allExpenses, from - length - 1, from - 1) { inScope(it) && cardFilter(it) }.spent)
    }

    val byCategory = remember(totals) { totals.byCategory.map { it.first to rs(it.second) } }
    val byMethod = remember(totals) { byKey(periodSpends) { it.str("paymentMethod").ifBlank { "Not set" } } }
    // Which card or account the money left from; "Not tagged" shows what Accuracy check can still link.
    val bySource = remember(totals) {
        byKey(periodSpends) { r -> r.str("card").takeIf { it.isNotBlank() && it != "None" } ?: r.str("account").ifBlank { "Not tagged" } }.take(8)
    }
    val byMember = remember(totals) { byKey(periodSpends) { it.str("memberName").ifBlank { "Someone" } } }
    val merchants = remember(totals) { L.merchantHistory(periodSpends) }
    val matchingMerchants = remember(merchants, merchantSearch) {
        merchants.filter { it.name.contains(merchantSearch.trim(), ignoreCase = true) || it.key.contains(merchantSearch.trim(), ignoreCase = true) }
    }
    val selectedMerchant = merchants.firstOrNull { it.key == merchantFilter }

    val months = remember(now, startDay) { (11 downTo 0).map { bms(-it) } }
    val trend = remember(allExpenses, scope, months) {
        months.mapIndexed { i, m ->
            val end = (if (i + 1 < months.size) months[i + 1] else bms(1)) - 1
            rs(L.totals(allExpenses, m, end) { inScope(it) }.spent)
        }
    }
    val selectedMonthIndex = months.indexOfFirst { it == from }.takeIf { monthLike && it >= 0 }

    val shown = periodSpends.filter {
        (categoryFilter == null || it.str("category").ifBlank { "Other" } == categoryFilter) &&
            (selectedMerchant == null || L.merchantHistoryKey(it) == selectedMerchant.key)
    }
        .sortedByDescending { it.lng("dateMillis") ?: 0L }

    if (showSettings) {
        BudgetSettingsDialog(
            startDay = startDay,
            budgets = budgets,
            rollover = rollover,
            categories = categoriesFor(env.data["items"].orEmpty(), FinanceMonth.Kind.EXPENSE),
            onDismiss = { showSettings = false },
            onSave = { d, map, carry ->
                env.repo.updateUserDoc(env.uid, mapOf("monthStartDay" to d, "categoryBudgets" to map, "budgetRollover" to carry.sorted()))
                showSettings = false
                monthOffset = 0
            }
        )
    }
    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Money Insights", onBack = env.onBack, compact = true) {
            IconButton(onClick = { showSettings = true }) {
                Icon(Icons.Outlined.Tune, contentDescription = "Month start and budgets")
            }
            IconButton(onClick = { exportCsv(context, periodSpends + periodIncome + periodRefunds, periodLabel) }) {
                Icon(Icons.Outlined.Share, contentDescription = "Export as CSV")
            }
        }
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                ChoiceChips(MODES, mode, { mode = it.ifBlank { "This month" }; categoryFilter = null }, scroll = true)
            }
            if (mode == "Pick month") {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(6.dp)) {
                            IconButton(onClick = { monthOffset -= 1 }) { Icon(Icons.Outlined.ChevronLeft, "Previous month") }
                            Text(periodLabel, modifier = Modifier.weight(1f), style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.SemiBold, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                            IconButton(onClick = { if (monthOffset < 0) monthOffset += 1 }, enabled = monthOffset < 0) {
                                Icon(Icons.Outlined.ChevronRight, "Next month")
                            }
                        }
                    }
                }
            }
            if (mode == "Custom") {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            DatePickField("From", customFrom, { customFrom = it }, modifier = Modifier.weight(1f))
                            DatePickField("To", customTo, { customTo = it }, modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
            if (mode == "Card cycle") {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (cards.isEmpty()) {
                                Text("Add your credit cards with their statement date to see spends per billing cycle.")
                                FilledTonalButton(onClick = { env.navigate("card_list") }) { Text("Add a card") }
                            } else {
                                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    cards.forEach { option ->
                                        val key = Ledger.instrumentRouteKey(option)
                                        val suffix = option.str("last4").takeIf { it.isNotBlank() }?.let { " ••$it" }.orEmpty()
                                        val space = if (Ledger.isPersonal(option)) "Personal" else "Family"
                                        FilterChip(selected = card == option, onClick = { cardKey = key },
                                            label = { Text(option.str("title") + suffix + " · " + space) })
                                    }
                                }
                                ChoiceChips(listOf("Current cycle", "Last bill"), if (billed) "Last bill" else "Current cycle",
                                    { billed = it == "Last bill" })
                                if (cycle != null) {
                                    Text(
                                        if (billed) "Bill due ${formatDate(cycle.billDue)}" else "Next bill due ${formatDate(cycle.nextDue)}",
                                        style = MaterialTheme.typography.bodySmall
                                    )
                                }
                            }
                        }
                    }
                }
            }
            item {
                ChoiceChips(listOf("Everyone", "Me"), scope, { scope = it.ifBlank { "Everyone" } }, scroll = true)
            }

            // Summary
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(18.dp)) {
                        Text("Spent • $periodLabel", color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f), style = MaterialTheme.typography.labelLarge)
                        Text(inr(spent), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                        val change = if (prevSpent > 0) (spent - prevSpent) / prevSpent * 100 else null
                        Text(
                            when {
                                change == null -> "Nothing in the previous period to compare."
                                change >= 0 -> "▲ %.0f%% more than the previous period (%s)".format(change, inr(prevSpent))
                                else -> "▼ %.0f%% less than the previous period (%s)".format(-change, inr(prevSpent))
                            },
                            color = if (change != null && change > 0) Color(0xFFFF3B30) else if (change != null) Color(0xFF34C759) else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                            style = MaterialTheme.typography.bodySmall
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        Row {
                            StatBlock("Income", inr(earned), Modifier.weight(1f))
                            StatBlock("Saved", inr(earned - spent), Modifier.weight(1f))
                            StatBlock("Entries", periodSpends.size.toString(), Modifier.weight(1f))
                        }
                        if (mode in listOf("This month", "Last month", "Pick month") && scope == "Everyone" && env.family.monthlyBudget > 0) {
                            Spacer(modifier = Modifier.height(10.dp))
                            val used = (spent / env.family.monthlyBudget).toFloat()
                            LinearProgressIndicator(
                                progress = { used.coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth().height(6.dp),
                                color = if (used > 1f) Color(0xFFFF3B30) else MaterialTheme.colorScheme.primary,
                                trackColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.15f)
                            )
                            Text(
                                "%.0f%% of the %s monthly budget".format(used * 100, inr(env.family.monthlyBudget)),
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(top = 4.dp)
                            )
                        }
                    }
                }
            }

            // Categories
            if (byCategory.isNotEmpty()) {
                item { SectionTitle("By category") }
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            DonutChart(byCategory, inrShort(spent), "${byCategory.size} categories")
                            Spacer(modifier = Modifier.height(12.dp))
                            DonutLegend(byCategory, onClick = { c -> categoryFilter = if (categoryFilter == c) null else c }, selected = categoryFilter)
                            if (refunds > 0) {
                                Text(
                                    "Refunds back: ${inr(refunds)}. They are taken off the total, so the categories add up to ${inr(spent + refunds)}.",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(top = 8.dp)
                                )
                            }
                        }
                    }
                }
            }

            // Category budgets
            if (monthLike) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SectionTitle("Budgets", modifier = Modifier.weight(1f))
                        TextButton(onClick = { showSettings = true }) { Text(if (budgets.isEmpty()) "Set budgets" else "Edit") }
                    }
                }
                if (budgets.isNotEmpty()) {
                    item {
                        // 2.2: rollover from last budget month (only categories it is on for) and pace for this one.
                        val prevByCat = remember(allExpenses, from, scope, mode, card, startDay) {
                            val prevFrom = budgetMonthStart(from + DAY_MS, startDay, -1)
                            L.totals(allExpenses, prevFrom, from - 1) { inScope(it) && cardFilter(it) }.byCategory.toMap()
                        }
                        val spentP = totals.byCategory.toMap()
                        val isCurrent = from <= now && now <= to
                        GlassCard(modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                budgets.entries.map { (cat, limit) ->
                                    val lp = L.paise(limit)
                                    val carried = B.carried(lp, prevByCat[cat] ?: 0L, cat in rollover)
                                    cat to B.pace(lp, carried, spentP[cat] ?: 0L, from, to, if (isCurrent) now else to)
                                }.sortedByDescending { (_, p) -> p.spentPaise.toDouble() / p.limitPaise.coerceAtLeast(1) }.forEachIndexed { i, (cat, p) ->
                                    val used = rs(p.spentPaise); val limit = rs(p.limitPaise)
                                    val over = p.status == B.Status.OVER
                                    Column {
                                        HBar(
                                            cat + if (over) "  • over by ${inr(used - limit)}" else "",
                                            used, limit,
                                            "${inr(used)} of ${inr(limit)}",
                                            if (over) Color(0xFFFF3B30) else if (p.status == B.Status.FAST || used > limit * 0.8) Color(0xFFFF9500) else chartColor(i)
                                        )
                                        val notes = listOfNotNull(
                                            p.carriedPaise.takeIf { it > 0 }?.let { "includes ${inr(rs(it))} unspent last month" },
                                            if (isCurrent && !over) when {
                                                p.status == B.Status.FAST -> p.projectedPaise?.let { "at this pace about ${inr(rs(it))} by month end" }
                                                p.daysLeft > 0 -> "${inr(rs(p.perDayLeftPaise))} a day left for ${com.familyhub.app.ui.common.plural(p.daysLeft, "day")}"
                                                else -> null
                                            } else null
                                        )
                                        if (notes.isNotEmpty()) Text(notes.joinToString(" · "), style = MaterialTheme.typography.labelSmall,
                                            color = if (p.status == B.Status.FAST) Color(0xFFFF9500) else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f))
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Trend
            item { SectionTitle("Monthly trend") }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        BarChart(
                            labels = months.map { shortMonth(it) },
                            values = trend,
                            selected = selectedMonthIndex,
                            onClick = { i ->
                                mode = "Pick month"
                                monthOffset = i - (months.size - 1)
                                categoryFilter = null
                            }
                        )
                        val avg = trend.dropLast(1).filter { it > 0 }.let { if (it.isEmpty()) 0.0 else it.average() }
                        Text(
                            if (avg > 0) "Average month: ${inr(avg)}. Tap a bar to open that month." else "Tap a bar to open that month.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f),
                            modifier = Modifier.padding(top = 6.dp)
                        )
                    }
                }
            }

            if (byMember.size > 1 || byMethod.isNotEmpty()) {
                item { SectionTitle("Who and how") }
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            if (byMember.size > 1) {
                                Text("By family member", style = MaterialTheme.typography.labelLarge)
                                val max = byMember.first().second
                                byMember.forEachIndexed { i, (n, v) -> HBar(n, v, max, inr(v), chartColor(i)) }
                            }
                            if (byMethod.isNotEmpty()) {
                                Text("By payment method", style = MaterialTheme.typography.labelLarge)
                                val max = byMethod.first().second
                                byMethod.forEachIndexed { i, (n, v) -> HBar(n, v, max, inr(v), chartColor(i + 3)) }
                            }
                            if (bySource.size > 1 || bySource.firstOrNull()?.first?.let { it != "Not tagged" } == true) {
                                Text("By card or account", style = MaterialTheme.typography.labelLarge)
                                val max = bySource.first().second
                                bySource.forEachIndexed { i, (n, v) -> HBar(n, v, max, inr(v), chartColor(i + 5)) }
                            }
                        }
                    }
                }
            }

            if (merchants.isNotEmpty()) {
                item { SectionTitle("Merchants") }
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(merchantSearch, { merchantSearch = it; merchantLimit = 8 }, label = { Text("Search merchants") },
                                modifier = Modifier.fillMaxWidth(), singleLine = true)
                            if (matchingMerchants.isEmpty()) Text("No matching merchants.")
                            matchingMerchants.take(merchantLimit).forEach { merchant ->
                                FilterChip(selected = selectedMerchant == merchant, onClick = {
                                    merchantFilter = if (selectedMerchant == merchant) null else merchant.key
                                    categoryFilter = null
                                }, label = {
                                    Text("${merchant.name} · ${merchant.count} · ${inr(rs(merchant.netPaise))}",
                                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                                })
                            }
                            if (matchingMerchants.size > merchantLimit) {
                                TextButton(onClick = { merchantLimit += 8 }) { Text("Show more merchants") }
                            }
                        }
                    }
                }
            }

            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    val filter = listOfNotNull(categoryFilter, selectedMerchant?.name).joinToString(" · ")
                    SectionTitle(if (filter.isNotBlank()) "Transactions · $filter" else "Transactions", modifier = Modifier.weight(1f))
                    if (filter.isNotBlank()) TextButton(onClick = { categoryFilter = null; merchantFilter = null }) { Text("Show all") }
                }
            }
            if (shown.isEmpty()) {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            "No spending in this period. Add expenses in Finance or import them from bank SMS and email.",
                            modifier = Modifier.padding(16.dp)
                        )
                    }
                }
            }
            items(shown, key = { Ledger.scopedKey(it).toString() }) { r ->
                GlassCard(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(18.dp), onClick = { env.navigate("finance") }) {
                    Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(r.str("title").ifBlank { "Expense" }, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                listOf(formatDate(r.lng("dateMillis")), r.str("category"), r.str("paymentMethod"), r.str("memberName"))
                                    .filter { it.isNotBlank() }.joinToString(" • "),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                                maxLines = 1, overflow = TextOverflow.Ellipsis
                            )
                        }
                        Text(inr(amountOf(r)), fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
private fun BudgetSettingsDialog(
    startDay: Int,
    budgets: Map<String, Double>,
    rollover: Set<String>,
    /** Spending categories, built-in and the family's own (D01: custom categories can have budgets too). */
    categories: List<String>,
    onDismiss: () -> Unit,
    onSave: (Int, Map<String, Double>, Set<String>) -> Unit
) {
    var day by remember { mutableStateOf(startDay) }
    val carry = remember { mutableStateListOf<String>().also { it.addAll(rollover) } }
    val values = remember {
        mutableStateMapOf<String, String>().also { m ->
            budgets.forEach { (k, v) -> m[k] = if (v % 1.0 == 0.0) v.toLong().toString() else v.toString() }
        }
    }
    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text("Month and budgets") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("My month starts on day", style = MaterialTheme.typography.labelLarge)
                Text(
                    "Use your salary date or card statement date, for example 25 for a month from the 25th to the 24th.",
                    style = MaterialTheme.typography.bodySmall
                )
                ChoiceChips(listOf("1", "5", "7", "10", "15", "20", "25", "28"), day.toString(), { d -> d.toIntOrNull()?.let { day = it } })
                Text("Monthly budget per category (₹)", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 6.dp))
                Text("Carry over: what is left unspent this month is added to next month's budget for that category (one month only; overspending is not carried).",
                    style = MaterialTheme.typography.bodySmall)
                categories.forEach { c ->
                    TextInput(
                        c, values[c].orEmpty(), { v -> values[c] = v.asciiDigits().filter { ch -> ch.isDigit() || ch == '.' } },
                        keyboard = androidx.compose.ui.text.input.KeyboardType.Number
                    )
                    if ((parseNumber(values[c].orEmpty()) ?: 0.0) > 0) Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(c in carry, { on -> if (on) carry.add(c) else carry.remove(c) })
                        Text("Carry over unspent", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                val map = HashMap<String, Double>()
                categories.forEach { c -> map[c] = parseNumber(values[c].orEmpty()) ?: 0.0 }
                // Budgets for categories no longer listed (renamed or removed) are kept as they were.
                budgets.forEach { (k, v) -> if (k !in map) map[k] = v }
                onSave(day, map, carry.filter { (map[it] ?: 0.0) > 0 }.toSet())
            }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
private fun StatBlock(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier = modifier) {
        Text(label, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f), style = MaterialTheme.typography.labelSmall)
        Text(value, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

private fun csvCell(s: String): String = "\"" + s.replace("\"", "\"\"") + "\""

/** Saves the period's entries as a CSV file and opens the share sheet (Sheets, Excel, email, WhatsApp). */
fun exportCsv(context: Context, rows: List<Rec>, label: String) {
    try {
        val sb = StringBuilder("Date,Type,Title,Category,Amount (INR),Paid by,Card,Member,Notes\n")
        for (r in rows.sortedBy { it.lng("dateMillis") ?: 0L }) {
            sb.append(
                listOf(
                    formatDate(r.lng("dateMillis")), r.str("type"), r.str("title"), r.str("category"),
                    "%.2f".format(amountOf(r)), r.str("paymentMethod"), r.str("card"), r.str("memberName"), r.str("notes")
                ).joinToString(",") { csvCell(it) }
            ).append('\n')
        }
        val file = File(context.cacheDir, "family-hub-" + label.replace(Regex("[^A-Za-z0-9]+"), "-").trim('-') + ".csv")
        file.writeText(sb.toString())
        val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/csv"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, "SARAH AI expenses – $label")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(send, "Export expenses").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (e: Exception) {
        Toast.makeText(context, "Could not export: ${e.message}", Toast.LENGTH_LONG).show()
    }
}
