package com.familyhub.app.ui.health

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.HealthConnectSync
import com.familyhub.app.health.HealthDay
import com.familyhub.app.health.HealthMath
import com.familyhub.app.health.StepTracker
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.dayKey
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Everything the signed-in person recorded on one day, opened from the trends. Read only. */
@Composable
internal fun HealthDayDialog(env: AppEnv, records: List<Rec>, first: LocalDate, zone: ZoneId, now: Long, revision: Long, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
    var date by remember(env.uid) { mutableStateOf(minOf(first, today)) }
    val others = env.members.filter { it.uid != env.uid }.map { it.name }
    val day = remember(records, date, zone, now, env.uid, env.profile.name, others) {
        HealthDay.build(records, date, zone, now) {
            HealthMath.isPersonalMeasurement(it, env.uid, env.profile.name, others) || HealthMath.isOwnEntry(it, env.uid, env.profile.name, others)
        }
    }
    val activity = remember(env.uid, date, zone, revision) {
        val noon = date.atTime(12, 0).atZone(zone).toInstant().toEpochMilli()
        val read = HealthConnectSync.day(context, dayKey(noon), env.uid)
        listOfNotNull(
            StepTracker.recordedDays(context, 1, noon, env.uid).lastOrNull()?.second?.let { "${NumberFormat.getIntegerInstance().format(it)} steps" },
            com.familyhub.app.health.PhoneSleepStore.entered(context, env.uid, dayKey(noon))?.let { "Sleep: ${it / 60} h ${it % 60} min, entered by you" }
                ?: read.sleepMin?.let { "Sleep: ${it / 60} h ${it % 60} min" }
                ?: com.familyhub.app.health.PhoneSleepStore.minutes(context, env.uid, dayKey(noon))?.let { "Sleep: ${it / 60} h ${it % 60} min, from phone use" },
            read.activeKcal?.let { "${it.toInt()} active kcal" },
            read.exerciseMin?.let { "$it min of exercise" },
            read.restingHr?.let { "Resting heart rate: $it" },
            read.avgHr?.let { "Average heart rate: $it" },
        )
    }
    val hours = remember(env.uid, date, revision) { StepTracker.hours(context, env.uid, date)?.takeIf { it.known > 0 } }
    // A new state for each day, so the glasses of another day are never shown under this one.
    val water = remember(env.uid, date) { mutableStateOf<StepTracker.WaterDays?>(null) }
    LaunchedEffect(env.uid, date) { water.value = StepTracker.waterOn(context, env.uid, listOf(date)) }
    val glasses = water.value?.glasses?.singleOrNull()
    val drinks = rememberDrinks(env.uid, date, date)?.get(date).orEmpty()

    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text(date.format(DateTimeFormatter.ofPattern("EEE, d MMM yyyy", Locale.getDefault()))) },
        text = {
            Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row {
                    TextButton(onClick = { date = date.minusDays(1) }) { Text("Day before") }
                    TextButton(onClick = { date = date.plusDays(1) }, enabled = date.isBefore(today)) { Text("Day after") }
                }
                val body = activity + listOfNotNull(glasses?.let { if (it == 1L) "1 glass of water" else "$it glasses of water" }, com.familyhub.app.health.Drinks.day(drinks).ifEmpty { null })
                (listOf(HealthDay.Section("Activity", body)).filter { it.lines.isNotEmpty() } + day.sections).forEach { s ->
                    Text(s.title, fontWeight = FontWeight.SemiBold)
                    s.lines.forEach { Text(it, style = MaterialTheme.typography.bodyMedium) }
                    if (s.title == "Activity" && hours != null) StepHours(hours)
                }
                if (body.isEmpty() && day.sections.isEmpty() && water.value != null) Text("Nothing recorded on this day.")
                if (water.value?.complete == false) Text("Water could only be read from this phone just now.", style = MaterialTheme.typography.bodySmall)
                if (day.unnamed > 0) Text(
                    if (day.unnamed == 1) "1 shared record of this day does not say whose it is, so it is not shown." else "${day.unnamed} shared records of this day do not say whose they are, so they are not shown.",
                    style = MaterialTheme.typography.bodySmall
                )
                Text("Only your own records. Period records stay in their own screen.", style = MaterialTheme.typography.bodySmall)
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("Close") } }
    )
}

/** Steps by hour as this phone counted them. Steps of a watch come as one number for the day, so they are not in the chart. */
@Composable
private fun StepHours(day: com.familyhub.app.health.HourlySteps.Day) {
    val number = NumberFormat.getIntegerInstance()
    val clock = DateTimeFormatter.ofLocalizedTime(java.time.format.FormatStyle.SHORT)
    fun span(h: Int) = java.time.LocalTime.of(h, 0).format(clock) + " to " + java.time.LocalTime.of((h + 1) % 24, 0).format(clock)
    Text("Steps by hour", fontWeight = FontWeight.SemiBold)
    com.familyhub.app.ui.money.BarChart(
        labels = List(24) { if (it % 6 == 0) it.toString() else "" }, values = day.hours.map { it.toDouble() }, selected = day.busiest,
        height = 96.dp, color = MaterialTheme.colorScheme.primary,
        pointDescription = { "${span(it)}: ${number.format(day.hours[it])} steps" }, valueLabel = { "" }
    )
    day.busiest?.let { Text("Most steps: ${span(it)}, ${number.format(day.hours[it])}", style = MaterialTheme.typography.bodyMedium) }
    Text("Steps in ${day.walked} ${if (day.walked == 1) "hour" else "hours"} of the day.", style = MaterialTheme.typography.bodyMedium)
    if (day.unknown > 0) Text("${number.format(day.unknown)} steps without a known hour: the phone was not counting all the time.", style = MaterialTheme.typography.bodySmall)
    Text("Counted by this phone only, so it can be less than the day's total.", style = MaterialTheme.typography.bodySmall)
}
