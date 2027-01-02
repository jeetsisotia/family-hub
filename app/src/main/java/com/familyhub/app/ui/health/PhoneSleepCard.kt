package com.familyhub.app.ui.health

import android.app.TimePickerDialog
import android.text.format.DateFormat
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.health.PhoneSleep
import com.familyhub.app.health.PhoneSleepStore
import com.familyhub.app.health.SleepTimes
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Sleep estimated from phone use: the switch, the question in the morning, and last night as the person agreed to it. */
@Composable
internal fun PhoneSleepCard(uid: String, counting: Boolean, now: Long, revision: Long, zone: ZoneId) {
    val ctx = LocalContext.current
    val changes by PhoneSleepStore.changes.collectAsState()
    val on = remember(uid, changes) { PhoneSleepStore.isOn(ctx, uid) }
    val window = remember(uid, changes) { PhoneSleepStore.window(ctx, uid) }
    val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
    val question = remember(uid, changes, now, revision, zone, counting) { PhoneSleepStore.question(ctx, uid, now, zone) }
    val night = remember(uid, changes, today) { PhoneSleepStore.night(ctx, uid, today) }
    var change by remember(uid, today) { mutableStateOf<PhoneSleep.Night?>(null) }
    var hours by remember(uid) { mutableStateOf(false) }
    fun clock(ms: Long) = SleepTimes.clock(PhoneSleep.minuteOfDay(ms, zone))

    GlassCard(modifier = Modifier.fillMaxWidth().padding(top = 12.dp)) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Sleep from phone use", fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Switch(checked = on, onCheckedChange = { PhoneSleepStore.setOn(ctx, uid, it) }, modifier = Modifier.semantics { contentDescription = "Sleep from phone use" })
            }
            if (question != null) {
                Text("Did you sleep from about ${clock(question.start)} to ${clock(question.end)}?", fontWeight = FontWeight.Medium)
                Text(SleepTimes.length(question.minutes) + "." + (if (question.away > 0) " ${SleepTimes.length(maxOf(1, (question.away / PhoneSleep.MINUTE).toInt()))} on the phone in between is not counted." else "") +
                    (if (question.unsure) " The counting was interrupted in this time, so please check it." else ""), style = MaterialTheme.typography.bodySmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val guess = PhoneSleep.Night(question.start, question.end, question.away)
                    Button(onClick = { PhoneSleepStore.answer(ctx, uid, question.date, guess) }) { Text("Yes, save") }
                    OutlinedButton(onClick = { change = guess }) { Text("Change") }
                    TextButton(onClick = { PhoneSleepStore.answer(ctx, uid, question.date, null) }) { Text("No") }
                }
            } else if (night != null) Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Last night: ${clock(night.start)} to ${clock(night.end)}, ${SleepTimes.length(night.minutes)}", modifier = Modifier.weight(1f))
                TextButton(onClick = { change = night }) { Text("Change") }
            }
            Text(
                if (!on) "Estimates your sleep from when you last used this phone at night and first unlocked it in the morning. Every morning you are asked before it is saved."
                else if (!counting) "Needs step counting. Turn it on further up on this page."
                else "Looks between ${SleepTimes.clock(window.from)} and ${SleepTimes.clock(window.to)}. An estimate: time without the phone is not always sleep.",
                style = MaterialTheme.typography.bodySmall, color = if (on && !counting) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface)
            Text("Only the times are kept, not what you use. Only on this phone; your family does not see it.", style = MaterialTheme.typography.bodySmall)
            if (on) TextButton(onClick = { hours = true }) { Text("Change the hours") }
        }
    }
    change?.let { n -> TwoTimes("Your sleep", "Fell asleep", "Woke up", PhoneSleep.minuteOfDay(n.start, zone), PhoneSleep.minuteOfDay(n.end, zone), { change = null },
        problem = { a, b -> PhoneSleep.problem(PhoneSleep.fromClock(today, a, b, zone, n.away), now) },
        onRemove = if (night == null) null else ({ PhoneSleepStore.answer(ctx, uid, today, null); change = null })) { a, b ->
        PhoneSleepStore.answer(ctx, uid, today, PhoneSleep.fromClock(today, a, b, zone, n.away)); change = null } }
    if (hours) TwoTimes("When do you usually sleep?", "Not before", "Not after", window.from, window.to, { hours = false }, problem = { a, b -> PhoneSleep.Window(a, b).problem }, onRemove = null) { a, b ->
        PhoneSleepStore.setWindow(ctx, uid, PhoneSleep.Window(a, b)); hours = false }
}

@Composable
private fun TwoTimes(title: String, first: String, second: String, a0: Int, b0: Int, onDismiss: () -> Unit, problem: (Int, Int) -> String?, onRemove: (() -> Unit)?, onSave: (Int, Int) -> Unit) {
    val ctx = LocalContext.current
    var a by remember { mutableIntStateOf(a0) }
    var b by remember { mutableIntStateOf(b0) }
    fun pick(minutes: Int, set: (Int) -> Unit) = TimePickerDialog(ctx, { _, h, m -> set(h * 60 + m) }, minutes / 60, minutes % 60, DateFormat.is24HourFormat(ctx)).show()
    val wrong = problem(a, b)
    GlassDialog(onDismissRequest = onDismiss, title = { Text(title) }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { pick(a) { a = it } }, modifier = Modifier.fillMaxWidth()) { Text("$first: ${SleepTimes.clock(a)}") }
            OutlinedButton(onClick = { pick(b) { b = it } }, modifier = Modifier.fillMaxWidth()) { Text("$second: ${SleepTimes.clock(b)}") }
            if (wrong != null) Text(wrong, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            if (onRemove != null) TextButton(onClick = onRemove) { Text("Remove this night", color = MaterialTheme.colorScheme.error) }
        }
    }, confirmButton = { TextButton(enabled = wrong == null, onClick = { onSave(a, b) }) { Text("Save") } }, dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } })
}
