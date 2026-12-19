package com.familyhub.app.ui.money

import android.content.Intent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.money.ForeignMoney
import com.familyhub.app.money.Ledger
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.modules.str

/**
 * Foreign-currency report (FX-4): each currency with its original total, the rupees your statements settled,
 * what is still missing, your own rate's effect and fees, and one consolidated rupee line.
 * Only amounts you or your statements gave are added up. Nothing is converted by estimate.
 */
@Composable
fun FxReportScreen(env: AppEnv) {
    val context = LocalContext.current
    val spends = remember(env.data) { env.data["expenses"].orEmpty().filter { Ledger.live(it) && !it.str("foreignCurrency").isNullOrBlank() } }
    val credits = remember(env.data) { env.data["expenses"].orEmpty().filter { Ledger.live(it) && !it.str("refundOf").isNullOrBlank() } }
    val report = remember(spends, credits) { ForeignMoney.report(spends, credits) }
    fun rs(p: Long) = inr(p / 100.0)
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Foreign currency", onBack = env.onBack)
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (report.lines.isEmpty()) item {
                Text("No foreign-currency spending yet. Add one from a transaction: choose \"Paid in another currency?\" in the entry form.",
                    style = MaterialTheme.typography.bodyMedium)
            }
            if (report.lines.isNotEmpty()) item {
                GlassCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("All currencies, in rupees", style = MaterialTheme.typography.labelMedium)
                        Text(rs(report.settledPaise), style = MaterialTheme.typography.headlineSmall)
                        Text("Only what your statements settled. " +
                            (if (report.missingRupee > 0) "${report.missingRupee} entr${if (report.missingRupee == 1) "y is" else "ies are"} still waiting for the rupee amount and ${if (report.missingRupee == 1) "is" else "are"} not included." else "Every entry has its rupee amount."),
                            style = MaterialTheme.typography.bodySmall)
                        if (report.refundedEntries > 0) Text("Totals are before refunds. ${report.refundedEntries} purchase${if (report.refundedEntries == 1) " was" else "s were"} refunded: ${rs(report.refundedPaise)} came back, so about ${rs(report.netSettledPaise)} is left.", style = MaterialTheme.typography.bodySmall)
                        if (report.feesPaise != 0L) Text("Bank fees you entered: ${rs(report.feesPaise)}", style = MaterialTheme.typography.bodySmall)
                        if (report.lines.any { it.markupEntries > 0 }) Text("Paid ${if (report.markupPaise >= 0) "above" else "below"} your own rates by ${rs(Math.abs(report.markupPaise))}", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            items(report.lines.size) { i ->
                val l = report.lines[i]
                GlassCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(l.currency, style = MaterialTheme.typography.titleMedium)
                        Text("Original total: ${String.format(java.util.Locale.US, "%,.2f", l.foreignTotal)} ${l.currency} in ${l.entries} entr${if (l.entries == 1) "y" else "ies"}", style = MaterialTheme.typography.bodyMedium)
                        Text("Rupees settled: ${rs(l.settledPaise)} (${l.settledEntries} with a rupee amount)", style = MaterialTheme.typography.bodyMedium)
                        if (l.missingRupee > 0) Text("${l.missingRupee} waiting for the rupee amount from your statement", style = MaterialTheme.typography.bodySmall)
                        if (l.withRate > 0) Text("${l.withRate} with a rate you entered" + if (l.markupEntries > 0) "; paid ${if (l.markupPaise >= 0) "above" else "below"} that rate by ${rs(Math.abs(l.markupPaise))}" else "", style = MaterialTheme.typography.bodySmall)
                        if (l.refundedEntries > 0) Text("${l.refundedEntries} refunded: ${rs(l.refundedPaise)} came back", style = MaterialTheme.typography.bodySmall)
                        if (l.feesPaise != 0L) Text("Fees: ${rs(l.feesPaise)}", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            if (report.lines.isNotEmpty()) item {
                OutlinedButton(onClick = {
                    val send = Intent(Intent.ACTION_SEND).apply { type = "text/csv"; putExtra(Intent.EXTRA_TEXT, ForeignMoney.csv(report)); putExtra(Intent.EXTRA_SUBJECT, "Foreign currency report") }
                    context.startActivity(Intent.createChooser(send, "Export report"))
                }, modifier = Modifier.fillMaxWidth()) { Text("Export as CSV") }
            }
        }
    }
}
