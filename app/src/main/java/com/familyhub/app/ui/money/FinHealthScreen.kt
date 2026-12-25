package com.familyhub.app.ui.money

import com.familyhub.app.ui.common.asciiDigits
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.money.FinHealth
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar

/** Financial health: score, net worth, emergency fund, subscriptions, debt payoff planner and "what if". */
@Composable
fun FinHealthScreen(env: AppEnv) {
    val now = remember { System.currentTimeMillis() }
    val budget = env.family.monthlyBudget
    val r by produceState<FinHealth.Result?>(null, env.data) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { FinHealth.compute(env.data, now, budget) }
    }
    // Net-worth history: this month's private snapshot, written only when missing or changed (about once a month).
    val NW = com.familyhub.app.money.NetWorthHistory
    LaunchedEffect(r) {
        val res = r ?: return@LaunchedEffect
        if (res.assets <= 0.0 && res.debts <= 0.0) return@LaunchedEffect
        val fresh = NW.data(res.assets, res.debts, now, res.pendingCredits)
        val id = NW.id(now)
        val existing = env.data["items"].orEmpty().firstOrNull { it["id"] == id && it[com.familyhub.app.data.remote.PRIVATE_FLAG] == true }
        if (NW.needsWrite(existing, fresh)) try {
            env.repo.saveScoped(env.familyId, env.uid, "items", mapOf("id" to id, com.familyhub.app.data.remote.PRIVATE_FLAG to true), fresh, true)
        } catch (_: Exception) { /* retried the next time the screen opens; the figures above are unaffected */ }
    }
    val history = remember(env.data) { NW.series(env.data["items"].orEmpty().filter { it[com.familyhub.app.data.remote.PRIVATE_FLAG] == true }) }
    var extraText by remember { mutableStateOf("2000") }
    var cardRateText by remember { mutableStateOf("42") }
    var cut by remember { mutableStateOf(10) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Financial health", onBack = env.onBack)
        val res = r
        if (res == null) {
            Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            return@Column
        }
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                GlassCard {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Health score", style = MaterialTheme.typography.titleMedium)
                        Text(res.score?.let { "$it / 100" } ?: "Not enough data yet", style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold)
                        Text("From your own entries only. Parts without enough data are left out, never guessed.",
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        res.parts.forEach { p ->
                            Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(p.name, fontWeight = FontWeight.SemiBold)
                                    Text(p.detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Text(if (p.known) "${p.points}/${p.max}" else "—", fontWeight = FontWeight.SemiBold)
                            }
                            if (p.known) LinearProgressIndicator(progress = { p.points.toFloat() / p.max }, modifier = Modifier.fillMaxWidth())
                        }
                    }
                }
            }
            if (res.tips.isNotEmpty()) item {
                GlassCard {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("What would help", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        res.tips.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium) }
                    }
                }
            }
            item {
                GlassCard {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(if (res.pendingCredits > 0) "Net worth (provisional)" else "Net worth", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        Text(inr(res.netWorth), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                        Row2("Bank, cash, savings goals and lender receivables", inr(res.assets))
                        if (res.pendingCredits > 0) Row2("Credits awaiting allocation", "− " + inr(res.pendingCredits))
                        Row2("Card balances and loans", "− " + inr(res.debts))
                        Text("Property, gold and investments are not counted unless saved as accounts or goals.",
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        if (history.size >= 2) {
                            Text("By month (recorded when you open this screen, kept only for you)", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 6.dp))
                            val names = java.text.DateFormatSymbols(java.util.Locale.ENGLISH).shortMonths
                            history.takeLast(12).reversed().forEachIndexed { i, p ->
                                val prev = history.takeLast(12).reversed().getOrNull(i + 1)
                                val delta = prev?.let { p.netPaise - it.netPaise }
                                Row2("${names[p.month]} ${p.year}", inr(com.familyhub.app.money.Ledger.rupees(p.netPaise)) +
                                    (delta?.takeIf { it != 0L }?.let { (if (it > 0) "  ▲ " else "  ▼ ") + inr(com.familyhub.app.money.Ledger.rupees(kotlin.math.abs(it))) } ?: ""))
                            }
                        } else Text("A month-by-month history builds up from this month, one figure each month.",
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            item {
                GlassCard {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Emergency fund", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        if (res.usualSpend > 0) {
                            Row2("6 months of usual spending", inr(res.emergencyTarget))
                            Row2("In the bank now", inr(res.liquid))
                            LinearProgressIndicator(progress = { (res.liquid / res.emergencyTarget).toFloat().coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
                            Text(if (res.monthlyToTarget12 > 0) "Put aside ${inr(res.monthlyToTarget12)} a month to get there in a year." else "You have six months covered.",
                                style = MaterialTheme.typography.bodyMedium)
                        } else Text("Needs one complete month of entries.", style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
            item {
                GlassCard(onClick = { env.navigate("subscriptions") }) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Subscriptions", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        Row2("Per month", inr(res.subscriptionsMonthly))
                        Text(if (res.unusedSubscriptions.isEmpty()) "Every active subscription has a recent payment." else "No payment in two cycles: " + res.unusedSubscriptions.joinToString(),
                            style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
            item {
                val extra = extraText.toDoubleOrNull() ?: 0.0
                val rate = cardRateText.toDoubleOrNull() ?: 42.0
                val plans = remember(env.data, extra, rate) {
                    val debts = FinHealth.debtsFrom(env.data, now, rate)
                    if (debts.isEmpty()) emptyList() else listOf("Minimums only", "Avalanche", "Snowball").map { FinHealth.plan(debts, extra, it) }
                }
                GlassCard {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Debt payoff planner", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        if (plans.isEmpty()) Text("No loans or card balances saved. Nothing to plan.", style = MaterialTheme.typography.bodyMedium)
                        else {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(extraText, { extraText = it.asciiDigits().filter { c -> c.isDigit() }.take(7) }, label = { Text("Extra a month (₹)") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
                                OutlinedTextField(cardRateText, { cardRateText = it.asciiDigits().filter { c -> c.isDigit() || c == '.' }.take(5) }, label = { Text("Card rate % a year") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.weight(1f))
                            }
                            plans.forEach { p ->
                                Row(Modifier.fillMaxWidth()) {
                                    Column(Modifier.weight(1f)) {
                                        Text(p.method, fontWeight = FontWeight.SemiBold)
                                        Text(when (p.method) { "Avalanche" -> "Highest interest first: least interest"; "Snowball" -> "Smallest balance first: quick wins"; else -> "Only the minimums" },
                                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Column(horizontalAlignment = Alignment.End) {
                                        Text(if (p.finished) "${p.months / 12}y ${p.months % 12}m" else "Over 50 years", fontWeight = FontWeight.SemiBold)
                                        Text("interest ${inr(p.interest)}", style = MaterialTheme.typography.bodySmall)
                                    }
                                }
                            }
                            Text("Card minimums are taken as 5% of the balance (at least ₹200). Card rate is used where a card has no rate saved.",
                                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            item {
                val rows = remember(env.data, cut) { FinHealth.whatIf(env.data, now, cut) }
                GlassCard {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("What if I spent less?", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf(10, 20, 30).forEach { p -> FilterChip(selected = cut == p, onClick = { cut = p }, label = { Text("$p% less") }) }
                        }
                        if (rows.isEmpty()) Text("Needs a few months of entries.", style = MaterialTheme.typography.bodyMedium)
                        rows.forEach { (c, v) -> Row2(c, inr(v) + " a year") }
                    }
                }
            }
        }
    }
}

@Composable
private fun Row2(label: String, value: String) {
    Row(Modifier.fillMaxWidth()) {
        Text(label, Modifier.weight(1f))
        Text(value, fontWeight = FontWeight.SemiBold)
    }
}
