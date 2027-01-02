package com.familyhub.app.ui.health

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.health.GoalWeek
import com.familyhub.app.health.HealthConnectSync
import com.familyhub.app.health.StepTracker
import com.familyhub.app.health.VitalsTrend
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.TextStyle
import java.util.Locale

/** The earlier days' glasses as last read completely, for one account and day. Main thread only. */
private var readWater: Pair<Pair<String, LocalDate>, List<Long?>>? = null

/** Which of the last seven days reached the step, the water and (if the person set one) the sleep goal; and the active minutes in these days. */
@Composable
internal fun GoalWeekCard(uid: String, stepGoal: Int, waterGoal: Int, waterToday: Int, now: Long, revision: Long, zone: ZoneId,
    vitals: List<Map<String, Any?>>, activeMinutes: Int, sleepGoal: Int?, activeGoal: Int?, onSleepGoal: () -> Unit, onActiveGoal: () -> Unit,
    moveGoal: Int?, exerciseGoal: Int?, onMoveGoal: () -> Unit, onExerciseGoal: () -> Unit) {
    val ctx = LocalContext.current
    val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
    val dates = remember(today) { (6 downTo 0).map { today.minusDays(it.toLong()) } }
    val steps = remember(uid, today, zone, revision) { StepTracker.recordedDays(ctx, 7, now, uid).map { it.second } }
    // Read once per day and account, also when the card is scrolled away and back; today's glasses come live from the counter above.
    var earlier by remember(uid, today) { mutableStateOf(readWater?.takeIf { it.first == uid to today }?.second) }
    var incomplete by remember(uid, today) { mutableStateOf(false) }
    LaunchedEffect(uid, today) {
        if (earlier != null) return@LaunchedEffect
        val result = StepTracker.waterOn(ctx, uid, dates.dropLast(1))
        earlier = result.glasses; incomplete = !result.complete
        if (result.complete) readWater = (uid to today) to result.glasses
    }
    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Goals, last 7 days", style = MaterialTheme.typography.titleMedium)
            WeekRow("Steps", GoalWeek(stepGoal.toLong(), steps), dates)
            earlier?.let { WeekRow("Water", GoalWeek(waterGoal.toLong(), it + waterToday.toLong().takeIf { n -> n > 0 }), dates) }
            if (sleepGoal != null) {
                val sleepChanges by com.familyhub.app.health.PhoneSleepStore.changes.collectAsState()
                val sleep = remember(uid, dates, revision, vitals, sleepChanges) {
                    val written = VitalsTrend.series(vitals, now, java.util.TimeZone.getTimeZone(zone)).filter { it.kind.equals("Sleep (hours)", ignoreCase = true) }
                        .flatMap { it.points }.filter { it.unit == null || it.unit.startsWith("h", ignoreCase = true) }
                    dates.map { d ->
                        val key = d.year * 10000 + d.monthValue * 100 + d.dayOfMonth
                        com.familyhub.app.health.PhoneSleepStore.entered(ctx, uid, key.toString())?.toLong() ?: GoalWeek.sleepMinutes(HealthConnectSync.day(ctx, key.toString(), uid).sleepMin, written.filter { it.dayKey == key }.maxByOrNull { it.atMillis }?.value)
                            ?: com.familyhub.app.health.PhoneSleepStore.minutes(ctx, uid, key.toString())?.toLong()
                    }
                }
                WeekRow("Sleep", GoalWeek(sleepGoal * 60L, sleep), dates)
                com.familyhub.app.health.SleepStages.besideGoal(sleepGoal * 60, sleep)?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            }
            if (activeGoal != null) Text("Active minutes: $activeMinutes of $activeGoal in these days", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
            if (incomplete) Text("Water from other devices could not be read now.", style = MaterialTheme.typography.labelSmall)
            Text("✓ reached   · below   – nothing recorded   ○ today. Compared with your goals as they are now.", style = MaterialTheme.typography.labelSmall)
            TextButton(onClick = onSleepGoal) { Text(sleepGoal?.let { "Sleep goal: $it h a night" } ?: "Set a sleep goal") }
            TextButton(onClick = onActiveGoal) { Text(activeGoal?.let { "Active minutes goal: $it a week" } ?: "Set a goal for active minutes") }
            Text("Rings, each day", style = MaterialTheme.typography.titleSmall)
            TextButton(onClick = onMoveGoal) { Text(moveGoal?.let { "Move goal: $it kcal" } ?: "Set your Move goal (now ${StepTracker.START_MOVE_KCAL} kcal)") }
            TextButton(onClick = onExerciseGoal) { Text(exerciseGoal?.let { "Exercise goal: $it minutes" } ?: "Set your Exercise goal (now ${StepTracker.START_EXERCISE_MINUTES} minutes)") }
        }
    }
}

@Composable
private fun WeekRow(name: String, week: GoalWeek, dates: List<LocalDate>) {
    if (week.days.size != dates.size) return
    Column(Modifier.clearAndSetSemantics { contentDescription = "$name goal reached on ${week.text()}" }) {
        Text("$name: ${week.text()}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
        Row(Modifier.fillMaxWidth().padding(top = 4.dp)) {
            dates.forEachIndexed { i, d ->
                val mark = week.marks[i]
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(d.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.ENGLISH), style = MaterialTheme.typography.labelSmall, maxLines = 1)
                    Text(
                        when (mark) { GoalWeek.Mark.REACHED -> "✓"; GoalWeek.Mark.BELOW -> "·"; GoalWeek.Mark.NONE -> "–"; GoalWeek.Mark.TODAY_OPEN -> "○" },
                        fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
                        color = if (mark == GoalWeek.Mark.REACHED) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface
                    )
                }
            }
        }
    }
}
