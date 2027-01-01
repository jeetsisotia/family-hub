package com.familyhub.app.ui.health

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.health.HealthConnectSync
import com.familyhub.app.health.SleepTimes
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** When sleep started and ended lately, from Health Connect. Nothing is shown while no sleep with times is known. */
@Composable
internal fun SleepTimesCard(uid: String, now: Long, revision: Long, zone: ZoneId) {
    val ctx = LocalContext.current
    val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
    val s = remember(uid, today, zone, revision) { SleepTimes.summary(HealthConnectSync.nights(ctx, uid, today, zone, SleepTimes.DAYS)) }
    if (s.nights.isEmpty()) return
    var open by remember(uid) { mutableStateOf(false) }
    val day = remember { DateTimeFormatter.ofPattern("EEE d MMM", Locale.getDefault()) }
    fun line(what: String, t: SleepTimes.Times) = "$what: usually about ${SleepTimes.clock(t.usual)}" +
        if (t.spread == 0) "" else ", between ${SleepTimes.clock(t.earliest)} and ${SleepTimes.clock(t.latest)} (${SleepTimes.length(t.spread)} apart)"
    GlassCard(modifier = Modifier.fillMaxWidth().padding(top = 12.dp)) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Sleep times, last ${SleepTimes.DAYS} days", fontWeight = FontWeight.SemiBold)
            s.start?.let { Text(line("Start", it), style = MaterialTheme.typography.bodyMedium) }
            s.end?.let { Text(line("End", it), style = MaterialTheme.typography.bodyMedium) }
            if (s.start == null) Text("Times were recorded on ${s.nights.size} ${if (s.nights.size == 1) "day" else "days"}. From ${SleepTimes.ENOUGH} days on, your usual times are shown.", style = MaterialTheme.typography.bodyMedium)
            if (open) s.nights.forEach { Text("${it.date.format(day)}: ${SleepTimes.clock(it.start)} to ${SleepTimes.clock(it.end)}", style = MaterialTheme.typography.bodySmall) }
            TextButton(onClick = { open = !open }) { Text(if (open) "Hide the days" else "Show the days") }
            Text("From Health Connect, the longest sleep of each day. Recorded on ${s.nights.size} of ${SleepTimes.DAYS} days.", style = MaterialTheme.typography.bodySmall)
        }
    }
}
