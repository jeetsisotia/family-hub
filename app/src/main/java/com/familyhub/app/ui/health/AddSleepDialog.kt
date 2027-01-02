package com.familyhub.app.ui.health

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.text.format.DateFormat
import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.health.PhoneSleep
import com.familyhub.app.health.PhoneSleepStore
import com.familyhub.app.health.SleepTimes
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Sleep entered by hand: the day it ended on, when it started and when it ended. A night that is kept for that day is loaded and can be changed or removed. */
@Composable
internal fun AddSleepDialog(uid: String, first: LocalDate, today: LocalDate, now: Long, zone: ZoneId, onDismiss: () -> Unit) {
    val ctx = LocalContext.current
    var date by remember { mutableStateOf(first) }
    val kept = remember(date) { PhoneSleepStore.night(ctx, uid, date) }
    var a by remember(date) { mutableIntStateOf(kept?.let { PhoneSleep.minuteOfDay(it.start, zone) } ?: (23 * 60)) }
    var b by remember(date) { mutableIntStateOf(kept?.let { PhoneSleep.minuteOfDay(it.end, zone) } ?: (7 * 60)) }
    val night = PhoneSleep.fromClock(date, a, b, zone, kept?.away ?: 0)
    val wrong = PhoneSleep.problem(night, now)
    val day = remember { DateTimeFormatter.ofPattern("EEE d MMM yyyy", Locale.getDefault()) }
    fun pick(minutes: Int, set: (Int) -> Unit) = TimePickerDialog(ctx, { _, h, m -> set(h * 60 + m) }, minutes / 60, minutes % 60, DateFormat.is24HourFormat(ctx)).show()
    fun save(n: PhoneSleep.Night?) {
        if (PhoneSleepStore.enter(ctx, uid, date, n, today)) onDismiss() else Toast.makeText(ctx, "This could not be kept on the phone. Try again.", Toast.LENGTH_LONG).show()
    }
    GlassDialog(onDismissRequest = onDismiss, title = { Text(if (kept == null) "Add sleep" else "Change sleep") }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = {
                DatePickerDialog(ctx, { _, y, m, d -> date = LocalDate.of(y, m + 1, d) }, date.year, date.monthValue - 1, date.dayOfMonth).also {
                    it.datePicker.maxDate = now; it.datePicker.minDate = today.minusDays(365).atStartOfDay(zone).toInstant().toEpochMilli()
                }.show()
            }, modifier = Modifier.fillMaxWidth()) { Text("Woke up on: ${date.format(day)}") }
            if (date > today.minusDays(365)) TextButton(onClick = { date = date.minusDays(1) }) { Text("Day before") }
            OutlinedButton(onClick = { pick(a) { a = it } }, modifier = Modifier.fillMaxWidth()) { Text("Fell asleep: ${SleepTimes.clock(a)}") }
            OutlinedButton(onClick = { pick(b) { b = it } }, modifier = Modifier.fillMaxWidth()) { Text("Woke up: ${SleepTimes.clock(b)}") }
            if (wrong != null) Text(wrong, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) else Text(SleepTimes.length(night.minutes))
            Text("One sleep for each day. What you enter here is shown for that day, also if a watch or this phone says something else. Only on this phone; your family does not see it.", style = MaterialTheme.typography.bodySmall)
            if (kept != null) TextButton(onClick = { save(null) }) { Text("Remove this sleep", color = MaterialTheme.colorScheme.error) }
        }
    }, confirmButton = { TextButton(enabled = wrong == null, onClick = { save(night) }) { Text("Save") } }, dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } })
}
