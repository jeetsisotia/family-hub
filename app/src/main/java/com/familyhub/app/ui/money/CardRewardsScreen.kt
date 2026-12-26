package com.familyhub.app.ui.money

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.CardRewards
import com.familyhub.app.money.Ledger
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.modules.str
import java.util.Calendar

private fun rupees(paise: Long) = "₹" + String.format(java.util.Locale("en", "IN"), "%,.2f", paise / 100.0)

private fun monthStart(back: Int): Long = Calendar.getInstance().apply {
    set(Calendar.DAY_OF_MONTH, 1); set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0); add(Calendar.MONTH, -back)
}.timeInMillis

/** What each card should give back for a month, from the person's own rules. An estimate with its reasons; the bank's figure decides. */
@Composable
fun CardRewardsScreen(env: AppEnv) {
    val items = env.data["items"].orEmpty()
    val ruleRecords = remember(items) { items.filter { it.str("type") == "rewardRule" } }
    val rules = remember(ruleRecords) { CardRewards.rulesOf(ruleRecords) }
    val cards = remember(items) { items.filter { Ledger.live(it) && it.str("type") in setOf("card", "debit_card") } }
    val spends = remember(env.data) { CardRewards.spendsOf(env.data["expenses"].orEmpty(), cards) }
    val estimate = remember(spends, rules) { CardRewards.estimate(spends, rules) }
    var back by rememberSaveable { mutableStateOf(0) }
    val withRules = rules.map { it.cardId }.toSet()
    val shown = cards.map { it.str("title").trim() }.filter { it.lowercase() in withRules }.distinctBy { it.lowercase() }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Card rewards", onBack = env.onBack)
        LazyColumn(contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 32.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("This month", "Last month").forEachIndexed { i, name -> FilterChip(selected = back == i, onClick = { back = i }, label = { Text(name) }) }
                }
            }
            if (shown.isEmpty()) item {
                Text(if (cards.isEmpty()) "Add your credit card first, then what it gives back." else "Add what your card gives back, and SARAH estimates each month from your card spending.",
                    style = MaterialTheme.typography.bodyMedium)
            }
            items(shown, key = { it.lowercase() + back }) { card ->
                RewardCard(card, CardRewards.between(estimate, spends, card, monthStart(back), monthStart(back - 1)))
            }
            val lost = CardRewards.rulesWithoutCard(ruleRecords, cards)
            if (lost.isNotEmpty()) item {
                Text("Some rules belong to a card that is no longer saved under that name: ${lost.joinToString()}. Open the rule and choose the card again.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            }
            item {
                OutlinedButton(onClick = { env.navigate("reward_rules") }, modifier = Modifier.fillMaxWidth()) { Text(if (rules.isEmpty()) "Add a reward rule" else "Reward rules") }
            }
            item { Text("An estimate from your own rules. Your bank's statement decides. For points, enter what they are worth to you as a percentage.", style = MaterialTheme.typography.labelSmall) }
        }
    }
}

@Composable
private fun RewardCard(card: String, rows: List<Pair<Rec, CardRewards.Earned>>) {
    val total = rows.sumOf { it.second.paise }
    var open by rememberSaveable(card) { mutableStateOf(false) }
    var statement by rememberSaveable(card) { mutableStateOf("") }
    GlassCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(card, style = MaterialTheme.typography.titleSmall)
            Text("About ${rupees(total)}", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
            Text("${rows.size} card spend${if (rows.size == 1) "" else "s"} in this month", style = MaterialTheme.typography.bodySmall)
            if (rows.isNotEmpty()) {
                TextButton(onClick = { open = !open }, contentPadding = PaddingValues(0.dp)) { Text(if (open) "Hide the reasons" else "Show the reasons") }
                if (open) rows.sortedByDescending { it.second.paise }.forEach { (t, e) ->
                    Text("${t.str("title").ifBlank { "Payment" }}, ${formatDate((t["dateMillis"] as? Number)?.toLong())}: ${rupees(e.paise)}. ${e.why}.", style = MaterialTheme.typography.bodySmall)
                }
            }
            OutlinedTextField(value = statement, onValueChange = { v -> statement = v.filter { it.isDigit() || it == '.' }.take(12) }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                label = { Text("Reward on your statement (₹)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
            Text("The estimate covers the calendar month. Your statement may cover other days.", style = MaterialTheme.typography.bodySmall)
            statement.toBigDecimalOrNull()?.let { typed ->
                val r = CardRewards.reconcile(total, typed.movePointRight(2).setScale(0, java.math.RoundingMode.HALF_UP).toLong())
                Text(when {
                    r.differencePaise == 0L -> "Matches the estimate."
                    r.differencePaise > 0 -> "Your bank gave ${rupees(r.differencePaise)} more than estimated."
                    else -> "Your bank gave ${rupees(-r.differencePaise)} less than estimated. Check the statement dates, the rules and the limit."
                }, style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}
