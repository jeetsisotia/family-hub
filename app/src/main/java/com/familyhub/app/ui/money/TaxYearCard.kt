package com.familyhub.app.ui.money

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.TaxRecords

private fun inr(paise: Long) = (if (paise < 0) "-₹" else "₹") + String.format(java.util.Locale("en", "IN"), "%,.2f", Math.abs(paise) / 100.0)

/**
 * One financial year of tax records: totals as recorded, what has no document, a check against Form 26AS, and the export.
 * Adds up only what the person entered. It never works out tax and gives no advice.
 */
@Composable
fun TaxYearCard(records: List<Rec>) {
    val live = records.filter { it["isDeleted"] != true }
    if (live.isEmpty()) return
    val context = LocalContext.current
    val entries = remember(live) { live.mapNotNull(TaxRecords::entryOf) }
    val years = remember(entries) { TaxRecords.years(entries, System.currentTimeMillis()) }
    var picked by rememberSaveable { mutableStateOf<Int?>(null) }
    val year = picked?.takeIf { it in years } ?: years.first()
    val totals = remember(entries, year) { TaxRecords.totals(entries, year) }
    var statement by rememberSaveable(year) { mutableStateOf("") }
    val unread = live.size - entries.size
    GlassCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                years.forEach { y -> FilterChip(selected = y == year, onClick = { picked = y }, label = { Text(TaxRecords.label(y)) }) }
            }
            if (totals.entries == 0) Text("Nothing recorded for ${TaxRecords.label(year)} yet.", style = MaterialTheme.typography.bodyMedium)
            TaxRecords.Category.entries.filter { it != TaxRecords.Category.PROOF && it in totals.byCategory }.forEach { c ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(c.label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                    Text(inr(totals.of(c)), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                }
            }
            if (totals.taxPaidPaise > 0) Text("Tax already paid or deducted: ${inr(totals.taxPaidPaise)}", style = MaterialTheme.typography.titleSmall)
            if (totals.withoutProof > 0) Text(if (totals.withoutProof == 1) "1 entry has no document noted." else "${totals.withoutProof} entries have no document noted.", style = MaterialTheme.typography.bodySmall)
            if (unread > 0) Text((if (unread == 1) "1 record is" else "$unread records are") + " not added up: the amount, date or kind is missing.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            val tds = totals.of(TaxRecords.Category.TDS)
            if (tds > 0) {
                OutlinedTextField(
                    value = statement, onValueChange = { v -> statement = v.filter { it.isDigit() || it == '.' }.take(14) }, singleLine = true,
                    label = { Text("TDS total in Form 26AS (₹)") }, modifier = Modifier.fillMaxWidth(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal)
                )
                statement.toBigDecimalOrNull()?.let { typed ->
                    val m = TaxRecords.compare(tds, typed.movePointRight(2).setScale(0, java.math.RoundingMode.HALF_UP).toLong())
                    Text(
                        when {
                            m.matches -> "Matches your TDS records."
                            m.differencePaise > 0 -> "Form 26AS shows ${inr(m.differencePaise)} more than you recorded."
                            else -> "Form 26AS shows ${inr(-m.differencePaise)} less than you recorded."
                        } + " Nothing is changed.", style = MaterialTheme.typography.bodySmall
                    )
                }
            }
            if (totals.entries > 0) OutlinedButton(
                onClick = { com.familyhub.app.ui.family.shareText(context, "tax-records-$year-${(year + 1) % 100}.csv", TaxRecords.csv(entries, year)) },
                modifier = Modifier.fillMaxWidth()
            ) { Text("Export ${TaxRecords.label(year)} as CSV") }
            Text("Your own records, added up. Not a tax calculation or advice.", style = MaterialTheme.typography.labelSmall)
        }
    }
}
