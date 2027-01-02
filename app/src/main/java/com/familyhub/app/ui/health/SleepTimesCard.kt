package com.familyhub.app.ui.health

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.health.HealthConnectSync
import com.familyhub.app.health.PhoneSleepStore
import com.familyhub.app.health.SleepTimes
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** When sleep started and ended lately, from Health Connect and, for days it does not have, from phone use. Sleep can be entered by hand here as well. */
@Composable
internal fun SleepTimesCard(uid: String, now: Long, revision: Long, zone: ZoneId) {
    val ctx = LocalContext.current
    val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
    val changes by PhoneSleepStore.changes.collectAsState()
    val s = remember(uid, today, zone, revision, changes) { SleepTimes.summary(SleepTimes.joined(
        HealthConnectSync.nights(ctx, uid, today, zone, SleepTimes.DAYS), PhoneSleepStore.nights(ctx, uid, today, zone, SleepTimes.DAYS))) }
    var adding by remember(uid) { mutableStateOf<java.time.LocalDate?>(null) }
    var open by remember(uid) { mutableStateOf(false) }
    val day = remember { DateTimeFormatter.ofPattern("EEE d MMM", Locale.getDefault()) }
    fun line(what: String, t: SleepTimes.Times) = "$what: usually about ${SleepTimes.clock(t.usual)}" +
        if (t.spread == 0) "" else ", between ${SleepTimes.clock(t.earliest)} and ${SleepTimes.clock(t.latest)} (${SleepTimes.length(t.spread)} apart)"
    GlassCard(modifier = Modifier.fillMaxWidth().padding(top = 12.dp)) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Sleep times, last ${SleepTimes.DAYS} days", fontWeight = FontWeight.SemiBold)
            TextButton(onClick = { adding = today }, contentPadding = PaddingValues(0.dp)) { Text("Add sleep") }
            if (s.nights.isEmpty()) { Text("No sleep with times yet. Add it yourself, or let a watch or this phone help.", style = MaterialTheme.typography.bodySmall); return@Column }
            s.start?.let { Text(line("Start", it), style = MaterialTheme.typography.bodyMedium) }
            s.end?.let { Text(line("End", it), style = MaterialTheme.typography.bodyMedium) }
            if (s.start == null) Text("Times were recorded on ${s.nights.size} ${if (s.nights.size == 1) "day" else "days"}. From ${SleepTimes.ENOUGH} days on, your usual times are shown.", style = MaterialTheme.typography.bodyMedium)
            val staged = s.nights.mapNotNull { it.stages }
            com.familyhub.app.health.SleepStages.average(staged)?.let { Text("Stages, average of ${staged.size} nights: ${it.text()}", style = MaterialTheme.typography.bodyMedium) }
            if (open) s.nights.forEach { Text(modifier = if (it.own) Modifier.fillMaxWidth().clickable(onClickLabel = "Change") { adding = it.date } else Modifier, text = "${it.date.format(day)}: ${SleepTimes.clock(it.start)} to ${SleepTimes.clock(it.end)}" + (if (it.own) ", entered by you" else if (it.phone) ", from phone use" else "") + (it.stages?.let { g -> "\n" + g.text() } ?: ""), style = MaterialTheme.typography.bodySmall) }
            TextButton(onClick = { open = !open }) { Text(if (open) "Hide the days" else "Show the days") }
            val phone = s.nights.count { it.phone }
            val own = s.nights.count { it.own }; val recorded = s.nights.size - phone - own
            Text(listOfNotNull("from Health Connect, the longest sleep of each day".takeIf { recorded > 0 }, "$phone estimated from phone use, as you agreed".takeIf { phone > 0 },
                "$own entered by you".takeIf { own > 0 }).joinToString("; ").replaceFirstChar { it.uppercase() } + "." + " Recorded on ${s.nights.size} of ${SleepTimes.DAYS} days." + if (staged.isEmpty()) "" else " Stages are as your watch or app recorded them; devices estimate them differently.", style = MaterialTheme.typography.bodySmall)
        }
    }
    adding?.let { AddSleepDialog(uid, it, today, now, zone) { adding = null } }
}
