package com.familyhub.app.ui.money

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.money.Forecast
import com.familyhub.app.money.Ledger
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Month-end forecast: what this month will probably look like, from your own entries (works offline, no AI). */
@Composable
fun ForecastScreen(env: AppEnv) {
    val now = remember { System.currentTimeMillis() }
    val budget = env.family.monthlyBudget
    val f by produceState<Forecast.Result?>(null, env.data) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { Forecast.compute(env.data, now, budget) }
    }
    val day = remember { SimpleDateFormat("d MMM", Locale.getDefault()) }
    val month = remember { SimpleDateFormat("MMMM", Locale.getDefault()) }
    fun r(p: Long) = inr(Ledger.rupees(p))
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Month-end forecast", onBack = env.onBack)
        val res = f
        if (res == null) {
            Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            return@Column
        }
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                GlassCard {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (res.thinHistory) {
                            Text("Spent so far this month", style = MaterialTheme.typography.bodyMedium)
                            Text(r(res.spentSoFar), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold)
                            Text("Not enough history yet to forecast the month. The forecast starts from the 7th day, or once you have a complete earlier month.",
                                style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        } else {
                            Text("By ${day.format(Date(res.monthEnd))} you will probably have spent", style = MaterialTheme.typography.bodyMedium)
                            Text(r(res.projectedSpend), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold)
                            Text(res.pace, style = MaterialTheme.typography.titleSmall,
                                color = if (res.pace.startsWith("Spending more")) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
                        }
                        if (res.budget > 0 && !res.thinHistory) {
                            val frac = (res.projectedSpend.toFloat() / res.budget).coerceIn(0f, 1f)
                            LinearProgressIndicator(progress = { frac }, modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                                color = if (res.overBudget > 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
                            Text(if (res.overBudget > 0) "${r(res.overBudget)} over your ${r(res.budget)} budget" else "Within your ${r(res.budget)} budget",
                                style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
            item {
                GlassCard {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("${month.format(Date(res.monthStart))} so far and to come", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        Line("Spent so far", r(res.spentSoFar))
                        Line("Income so far", r(res.incomeSoFar))
                        if (!res.thinHistory) {
                            Line("Likely in the next ${res.daysLeft} days", r(res.spendToCome))
                            Line("Income still expected", r(res.incomeToCome))
                            HorizontalDivider()
                            Line(if (res.projectedKept >= 0) "Left at month end" else "Short at month end", r(kotlin.math.abs(res.projectedKept)), bold = true)
                        }
                    }
                }
            }
            item {
                Text(
                    if (res.historyMonths > 0) "Based on your usual month (last ${res.historyMonths} complete month${if (res.historyMonths > 1) "s" else ""}): spending ${r(res.usualMonthSpend)}, income ${r(res.usualMonthIncome)}. Card bill payments and transfers are not counted as spending."
                    else if (res.thinHistory) "No complete earlier month yet and less than a week of this one, so no forecast is made. Dues below are still real."
                    else "No complete earlier month yet, so this uses this month's pace. It gets better once you have a full month of entries.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            item { Text("Due before month end · ${r(res.duesTotal)}", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold) }
            if (res.dues.isEmpty()) item { Text("Nothing due for the rest of the month.", style = MaterialTheme.typography.bodyMedium) }
            items(res.dues, key = { it.key }) { d ->
                GlassCard(onClick = { env.navigate("due_calendar") }) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(d.title, fontWeight = FontWeight.SemiBold)
                            Text((if (d.status == "OVERDUE") "Overdue · " else "") + day.format(Date(d.dueMillis)) + " · " + d.kind.replaceFirstChar { it.uppercase() },
                                style = MaterialTheme.typography.bodySmall,
                                color = if (d.status == "OVERDUE") MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Text(inr(d.amount), fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
private fun Line(label: String, value: String, bold: Boolean = false) {
    Row(Modifier.fillMaxWidth()) {
        Text(label, Modifier.weight(1f), fontWeight = if (bold) FontWeight.SemiBold else FontWeight.Normal)
        Text(value, fontWeight = if (bold) FontWeight.Bold else FontWeight.SemiBold)
    }
}
