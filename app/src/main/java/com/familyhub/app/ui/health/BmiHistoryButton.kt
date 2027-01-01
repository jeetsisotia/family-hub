package com.familyhub.app.ui.health

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.BmiHistory
import com.familyhub.app.health.HealthMath
import com.familyhub.app.health.VitalsTrend
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.TimeZone

/** The BMI of the person's own noted weights over time. Nothing is shown for fewer than two days with a weight. */
@Composable
internal fun BmiHistoryButton(vitals: List<Rec>, heightCm: Double?, now: Long, zone: ZoneId) {
    val points = remember(vitals, heightCm, zone) {
        BmiHistory.points(VitalsTrend.series(vitals, now, TimeZone.getTimeZone(zone)).filter { it.kind.equals("Weight (kg)", ignoreCase = true) }.flatMap { it.points }, heightCm)
    }
    if (points.size < 2) return
    var open by remember { mutableStateOf(false) }
    TextButton(onClick = { open = true }, contentPadding = PaddingValues(0.dp)) { Text("BMI over time") }
    if (!open) return
    val short = remember { DateTimeFormatter.ofPattern("d MMM", Locale.getDefault()) }
    val long = remember { DateTimeFormatter.ofPattern("d MMM yyyy", Locale.getDefault()) }
    fun date(at: Long, f: DateTimeFormatter) = Instant.ofEpochMilli(at).atZone(zone).format(f)
    GlassDialog(onDismissRequest = { open = false }, title = { Text("BMI over time") }, text = {
        Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val drawn = remember(points) { BmiHistory.drawn(points) }
            com.familyhub.app.ui.money.LineChart(values = drawn.map { it.bmi }, labels = drawn.map { date(it.atMillis, short) })
            Text("The last weight of each month", style = MaterialTheme.typography.labelLarge)
            BmiHistory.months(points).forEach { Text("${date(it.atMillis, long)}: BMI ${HealthMath.bmiText(it.bmi)}, ${HealthMath.bmiText(it.kg)} kg", style = MaterialTheme.typography.bodyMedium) }
            Text("Worked out from the weights you noted and the height in your profile as it is now. For someone who was still growing, older values are not right. A height-to-weight measure, not a diagnosis.", style = MaterialTheme.typography.bodySmall)
        }
    }, confirmButton = { TextButton(onClick = { open = false }) { Text("Close") } })
}
