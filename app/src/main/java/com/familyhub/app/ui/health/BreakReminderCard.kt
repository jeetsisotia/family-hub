package com.familyhub.app.ui.health

import android.Manifest
import android.app.TimePickerDialog
import android.os.Build
import android.text.format.DateFormat
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationManagerCompat
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.health.BreakPlan
import com.familyhub.app.health.BreakReminders
import com.familyhub.app.ui.common.ChoiceChips
import com.familyhub.app.work.ReminderRules
import java.time.DayOfWeek
import java.time.format.TextStyle
import java.util.Locale

private fun timeText(minutes: Int) = ReminderRules.timeText("%02d:%02d".format(Locale.US, minutes / 60, minutes % 60))
private fun dayName(d: DayOfWeek) = d.getDisplayName(TextStyle.SHORT, Locale.ENGLISH)
private fun dayText(days: Set<DayOfWeek>) = when (days) {
    BreakPlan.WEEKDAYS -> "Mon to Fri"
    DayOfWeek.entries.toSet() -> "every day"
    else -> days.sorted().joinToString(", ", transform = ::dayName)
}

/** Reminders to take a break, on this phone only. */
@Composable
internal fun BreakReminderCard(uid: String) {
    val ctx = LocalContext.current
    var plan by remember(uid) { mutableStateOf(BreakReminders.plan(ctx, uid)) }
    var skipped by remember(uid) { mutableStateOf(BreakReminders.skipped(ctx, uid)) }
    var allowed by remember { mutableStateOf(true) }
    var editing by remember(uid) { mutableStateOf(false) }
    // "Not today" and the phone's notification switch can change while the app is in the background.
    LifecycleResumeEffect(uid) {
        skipped = BreakReminders.skipped(ctx, uid)
        allowed = NotificationManagerCompat.from(ctx).areNotificationsEnabled()
        onPauseOrDispose { }
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed = NotificationManagerCompat.from(ctx).areNotificationsEnabled() }
    fun save(p: BreakPlan) {
        BreakReminders.save(ctx, uid, p); plan = p; skipped = null
        if (p.on && !allowed && Build.VERSION.SDK_INT >= 33) ask.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Break reminders", fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Switch(checked = plan.on, onCheckedChange = { save(plan.copy(on = it)) }, modifier = Modifier.semantics { contentDescription = "Break reminders" })
            }
            Text("Every ${plan.every} minutes, ${dayText(plan.days)}, ${timeText(plan.start)} to ${timeText(plan.end)}. Only on this phone.", style = MaterialTheme.typography.bodySmall)
            if (plan.on && !allowed) Text("Notifications are off for this app, so no reminder can appear. Allow them in the phone's settings.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            else if (plan.on && plan.paused(skipped, System.currentTimeMillis(), java.time.ZoneId.systemDefault())) Text("Paused for today.", style = MaterialTheme.typography.bodySmall)
            TextButton(onClick = { editing = true }) { Text("Change times") }
        }
    }
    if (editing) BreakDialog(plan, { editing = false }) { save(it.copy(on = true)); editing = false }
}

@Composable
private fun BreakDialog(saved: BreakPlan, onDismiss: () -> Unit, onSave: (BreakPlan) -> Unit) {
    val ctx = LocalContext.current
    var p by remember { mutableStateOf(saved) }
    fun pick(minutes: Int, set: (Int) -> Unit) =
        TimePickerDialog(ctx, { _, h, m -> set(h * 60 + m) }, minutes / 60, minutes % 60, DateFormat.is24HourFormat(ctx)).show()
    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text("Break reminders") },
        text = {
            Column(modifier = Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Every", fontWeight = FontWeight.SemiBold)
                ChoiceChips(BreakPlan.EVERY.map { "$it min" }, "${p.every} min", { v -> BreakPlan.EVERY.firstOrNull { "$it min" == v }?.let { p = p.copy(every = it) } })
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { pick(p.start) { p = p.copy(start = it) } }, modifier = Modifier.weight(1f)) { Text("From " + timeText(p.start)) }
                    OutlinedButton(onClick = { pick(p.end) { p = p.copy(end = it) } }, modifier = Modifier.weight(1f)) { Text("To " + timeText(p.end)) }
                }
                Text("Days", fontWeight = FontWeight.SemiBold)
                @OptIn(ExperimentalLayoutApi::class)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    DayOfWeek.entries.forEach { d ->
                        FilterChip(selected = d in p.days, onClick = { p = p.copy(days = if (d in p.days) p.days - d else p.days + d) }, label = { Text(dayName(d)) })
                    }
                }
                val problem = p.problem
                Text(problem ?: (if (p.perDay == 1) "1 reminder a day" else "${p.perDay} reminders a day") + if (p.end < p.start) ", until the next morning. The chosen days are the days it starts." else ".",
                    style = MaterialTheme.typography.bodySmall, color = if (problem != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface)
                Text("A reminder can come late when the phone is saving battery. A very late one is left out.", style = MaterialTheme.typography.bodySmall)
            }
        },
        confirmButton = { TextButton(enabled = p.problem == null, onClick = { onSave(p) }) { Text("Save and turn on") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
