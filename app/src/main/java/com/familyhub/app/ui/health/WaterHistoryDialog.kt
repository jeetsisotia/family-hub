package com.familyhub.app.ui.health

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.health.StepTracker
import com.familyhub.app.health.WaterHistory
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** The glasses of the last 30 days, read when it is opened. */
@Composable
internal fun WaterHistoryDialog(uid: String, goal: Int, today: LocalDate, onClose: () -> Unit) {
    val context = LocalContext.current
    val dates = remember(today) { (WaterHistory.DAYS downTo 1).map { today.minusDays(it.toLong()) } }
    var read by remember(uid, today) { mutableStateOf<StepTracker.WaterDays?>(null) }
    LaunchedEffect(uid, today) { read = StepTracker.waterBetween(context, uid, dates) }
    val day = remember { DateTimeFormatter.ofPattern("EEE d MMM", Locale.getDefault()) }
    GlassDialog(onDismissRequest = onClose, title = { Text("Water, last ${WaterHistory.DAYS} days") },
        text = {
            Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val r = read
                if (r == null) Text("Reading your notes…") else {
                    val h = WaterHistory(goal, r.glasses)
                    if (h.days.any { it != null }) {
                        val none = h.days.indices.filter { h.days[it] == null }.toSet()
                        com.familyhub.app.ui.money.BarChart(
                            labels = dates.mapIndexed { i, d -> if (i % 7 == 1) d.dayOfMonth.toString() else "" }, values = h.days.map { (it ?: 0L).toDouble() }, selected = null,
                            height = 110.dp, color = Color(0xFF0A84FF), goal = goal.toDouble(), missing = none, valueLabel = { "" },
                            pointDescription = { i -> dates[i].format(day) + ": " + (h.days[i]?.let { "$it ${if (it == 1L) "glass" else "glasses"}" } ?: "nothing noted") })
                    }
                    Text(h.text(), style = MaterialTheme.typography.bodyMedium)
                    h.compare()?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                    if (!r.complete) Text("Not everything could be read now. Days noted on other devices may be missing.", style = MaterialTheme.typography.bodySmall)
                    Text("Up to yesterday. A day without a note has no bar.", style = MaterialTheme.typography.bodySmall)
                }
            }
        },
        confirmButton = { TextButton(onClick = onClose) { Text("Close") } })
}
