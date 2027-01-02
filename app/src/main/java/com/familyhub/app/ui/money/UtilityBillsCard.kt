package com.familyhub.app.ui.money

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.UtilityBills
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private fun rupees(v: Double) = "₹" + String.format(Locale("en", "IN"), if (v % 1.0 == 0.0) "%,.0f" else "%,.2f", v)

/** Electricity, gas, water, phone and internet: each biller's last payment beside the earlier ones. Shown only when there is something to compare. */
@Composable
internal fun UtilityBillsCard(entries: List<Rec>) {
    val zone = remember { ZoneId.systemDefault() }
    val billers = remember(entries, zone) { UtilityBills.billers(entries, LocalDate.now(zone), zone) }
    if (billers.isEmpty()) return
    val day = remember { DateTimeFormatter.ofPattern("d MMM yyyy", Locale.getDefault()) }
    fun date(t: Long) = Instant.ofEpochMilli(t).atZone(zone).format(day)
    var open by remember { mutableStateOf<String?>(null) }
    var all by remember { mutableStateOf(false) }
    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Utility bills", fontWeight = FontWeight.SemiBold)
            (if (all) billers else billers.take(4)).forEach { b ->
                Column(Modifier.fillMaxWidth().clickable(onClickLabel = "See all payments") { open = b.key }) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(b.name, Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(rupees(b.last.amount), fontWeight = FontWeight.SemiBold)
                    }
                    Text("${if (b.personal) "Only me" else "Family"} · ${date(b.last.at)} · " + when {
                        b.change > 0 -> "${rupees(b.change)} more than the one before"
                        b.change < 0 -> "${rupees(-b.change)} less than the one before"
                        else -> "the same as the one before"
                    }, style = MaterialTheme.typography.bodySmall)
                    b.yearAgo?.let { Text("Same month a year ago: ${rupees(it)}", style = MaterialTheme.typography.bodySmall) }
                }
            }
            if (billers.size > 4) TextButton(onClick = { all = !all }) { Text(if (all) "Show fewer" else "Show all ${billers.size}") }
            Text("From your entries in the category Utilities.", style = MaterialTheme.typography.labelSmall)
        }
    }
    billers.firstOrNull { it.key == open }?.let { b ->
        GlassDialog(onDismissRequest = { open = null }, title = { Text(b.name) }, text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Last 12 months: ${rupees(b.year)}", fontWeight = FontWeight.SemiBold)
                LazyColumn(Modifier.heightIn(max = 380.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(b.bills) { p -> Row { Text(date(p.at), Modifier.weight(1f)); Text(rupees(p.amount)) } }
                }
            }
        }, confirmButton = { TextButton(onClick = { open = null }) { Text("Close") } })
    }
}
