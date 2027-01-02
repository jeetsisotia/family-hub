package com.familyhub.app.ui.health

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.HealthConnectSync
import com.familyhub.app.health.HealthMath
import com.familyhub.app.health.OwnReadings
import com.familyhub.app.health.PhoneSleepStore
import com.familyhub.app.health.StepTracker
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ChoiceChips
import com.familyhub.app.ui.common.DatePickField
import com.familyhub.app.ui.common.dayKey
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.modules.DAY_MS
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.num
import com.familyhub.app.ui.modules.str
import com.familyhub.app.ui.money.BarChart
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val MoveRed = Color(0xFFFA114F)
private val StepGreen = Color(0xFF34C759)
private val ExerciseBlue = Color(0xFF0A84FF)
private val SleepIndigo = Color(0xFF5E5CE6)

/** A value from Health Connect, else from what the person typed in; never made up. */
private data class Reading(val text: String, val source: String)

/** "your log", with the date when the reading is not from today. */
private fun logged(at: Long, now: Long) = if (dayKey(at) == dayKey(now)) "your log" else "your log, " + formatDate(at)

/** The newest weight in kg from Health Connect or typed in, else the one in the profile (time 0). Every BMI of the person uses this one. */
internal fun AppEnv.currentWeight(items: List<Rec>, connected: Pair<Double, Long>?, now: Long): Pair<Double, Long>? =
    listOfNotNull(connected, OwnReadings.latest(items, OwnReadings.Kind.WEIGHT_KG, now)?.let { it.number to it.atMillis }).maxByOrNull { it.second }
        ?: (userDoc["weightKg"] as? Number)?.toDouble()?.let { it to 0L }

internal fun AppEnv.personalMeasurements(): List<Rec> {
    val otherNames = members.filter { it.uid != uid }.map { it.name }
    return data["items"].orEmpty().filter { HealthMath.isPersonalMeasurement(it, uid, profile.name, otherNames) }
}

/** The person's own workouts, for the Exercise ring, the week and the weekly goal alike. */
internal fun AppEnv.ownWorkouts(records: List<Rec>): List<Rec> {
    val otherNames = members.filter { it.uid != uid }.map { it.name }
    return records.filter { it.str("type") == "workout" && HealthMath.isOwnEntry(it, uid, profile.name, otherNames) }
}

/** Three rings like a fitness watch: Move (active calories), Steps and Exercise minutes, plus today's numbers. */
@Composable
fun HealthToday(env: AppEnv, steps: Long?, stepGoal: Int, now: Long, revision: Long, moveGoal: Int, exerciseGoal: Int) {
    val context = LocalContext.current
    val waterCount by StepTracker.waterFlow.collectAsState()
    val waterOwner by StepTracker.waterOwnerFlow.collectAsState()
    val water = if (waterOwner == env.uid) waterCount else 0
    val fmt = remember { NumberFormat.getIntegerInstance() }
    val items = env.personalMeasurements()
    val today = remember(env.uid, now, revision) { HealthConnectSync.day(context, dayKey(now), env.uid) }
    val manualExercise = env.ownWorkouts(env.data["items"].orEmpty()).filter { it.lng("dateMillis")?.let(::dayKey) == dayKey(now) }
        .sumOf { (it.num("minutes") ?: 0.0) }.toInt()
    val exercise = today.exerciseMin ?: manualExercise.takeIf { it > 0 }
    val kcal = today.activeKcal

    // Sleep last night, heart rate, weight and BMI.
    val sleepChanges by PhoneSleepStore.changes.collectAsState()
    val phoneSleep = remember(env.uid, now, sleepChanges) { PhoneSleepStore.minutes(context, env.uid, dayKey(now)) }
    val enteredSleep = remember(env.uid, now, sleepChanges) { PhoneSleepStore.entered(context, env.uid, dayKey(now)) }
    val typedSleep = OwnReadings.latest(items, OwnReadings.Kind.SLEEP_HOURS, now, now - 2 * DAY_MS)
    // What was typed in today comes before the estimate, and the estimate of today before what was typed in yesterday.
    val sleep: Reading? = enteredSleep?.let { Reading("${it / 60}h ${it % 60}m", "entered by you") }
        ?: today.sleepMin?.let { Reading("${it / 60}h ${it % 60}m", "Health Connect") }
        ?: phoneSleep?.takeIf { typedSleep == null || dayKey(typedSleep.atMillis) != dayKey(now) }?.let { Reading("${it / 60}h ${it % 60}m", "from phone use") }
        ?: typedSleep?.let { Reading("%.1f h".format(it.number), logged(it.atMillis, now)) }
    val heart: Reading? = (today.restingHr ?: today.avgHr)?.let { Reading("$it bpm", if (today.restingHr != null) "resting" else "average") }
        ?: OwnReadings.latest(items, OwnReadings.Kind.HEART_RATE, now, now - 7 * DAY_MS)?.let { Reading("${it.number.toInt()} bpm", logged(it.atMillis, now)) }
    val hcWeight = remember(env.uid, now, revision) { HealthConnectSync.latestWeight(context, env.uid) }
    val weight = env.currentWeight(items, hcWeight, now)
    val heightCm = (env.userDoc["heightCm"] as? Number)?.toDouble()
    val bmi = com.familyhub.app.health.HealthMath.bmi(heightCm, weight?.first)

    GlassCard(modifier = Modifier.fillMaxWidth(), strong = true) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Today", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Rings(
                    listOf(
                        (kcal ?: 0.0) / moveGoal to MoveRed,
                        (steps ?: 0).toDouble() / stepGoal.coerceAtLeast(1) to StepGreen,
                        (exercise ?: 0).toDouble() / exerciseGoal to ExerciseBlue
                    ),
                    Modifier.size(120.dp)
                )
                Spacer(Modifier.width(16.dp))
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    RingLegend(MoveRed, "Move", kcal?.let { "${it.toInt()} / $moveGoal kcal" } ?: "— no data")
                    RingLegend(StepGreen, "Steps", steps?.let { "${fmt.format(it)} / ${fmt.format(stepGoal)}" } ?: "— no reading")
                    RingLegend(ExerciseBlue, "Exercise", exercise?.let { "$it / $exerciseGoal min" } ?: "— none yet")
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Tile("Distance", today.distanceM?.let { "%.2f km".format(it / 1000) } ?: "—", today.distanceM?.let { "Health Connect" } ?: "no data", Modifier.weight(1f))
                Tile("Sleep", sleep?.text ?: "—", sleep?.source ?: "no data", Modifier.weight(1f))
                Tile("Heart", heart?.text ?: "—", heart?.source ?: "no data", Modifier.weight(1f))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Tile(
                    "Weight", weight?.let { "%.1f kg".format(it.first) } ?: "—",
                    weight?.let { if (it.second > 0) formatDate(it.second) else "profile" } ?: "no data", Modifier.weight(1f)
                )
                Tile(
                    "BMI", com.familyhub.app.health.HealthMath.bmiText(bmi),
                    if (bmi != null) "from height and weight" else if (heightCm == null) "add height" else "no weight",
                    Modifier.weight(1f)
                )
                Tile("Water", "$water / ${StepTracker.waterGoal(context)}", "glasses", Modifier.weight(1f))
            }
            Text(
                "Numbers come from Health Connect (Google Fit, watches) or what you log here. BMI is a general guide, not a diagnosis.",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
            )
        }
    }
}

@Composable
private fun RingLegend(color: Color, label: String, value: String) {
    Column {
        Text(label, color = color, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge)
        Text(value, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun Tile(label: String, value: String, note: String, modifier: Modifier) {
    Surface(shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.05f), modifier = modifier) {
        Column(Modifier.padding(10.dp)) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f), maxLines = 1)
            Text(value, fontWeight = FontWeight.Bold, maxLines = 1)
            Text(note, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.5f), maxLines = 1)
        }
    }
}

/** Concentric progress rings, outermost first. A ring past 100% keeps going round. */
@Composable
fun Rings(rings: List<Pair<Double, Color>>, modifier: Modifier = Modifier) {
    val still = com.familyhub.app.core.theme.reducedMotion()
    val progress = remember { Animatable(if (still) 1f else 0f) }
    LaunchedEffect(rings.map { it.first }) {
        if (still) progress.snapTo(1f) else { progress.snapTo(0f); progress.animateTo(1f, tween(700)) }
    }
    Canvas(modifier) {
        val stroke = size.minDimension / 9f
        rings.forEachIndexed { i, (fraction, color) ->
            val inset = stroke / 2 + i * (stroke + stroke * 0.18f)
            val arcSize = Size(size.width - 2 * inset, size.height - 2 * inset)
            val topLeft = Offset(inset, inset)
            drawArc(color.copy(alpha = 0.18f), 0f, 360f, false, topLeft, arcSize, style = Stroke(stroke))
            val sweep = (360f * fraction.toFloat().coerceIn(0f, 2f) * progress.value)
            if (sweep > 0f) drawArc(color, -90f, sweep, false, topLeft, arcSize, style = Stroke(stroke, cap = StrokeCap.Round))
        }
    }
}

/** [day] = the day shown, or the last day of the month shown. */
private data class TrendPoint(val label: String, val date: String, val value: Double?, val day: LocalDate)

/** Personal readings only. Missing readings stay distinct from recorded zeros. */
@Composable
fun HealthTrends(env: AppEnv, records: List<Rec>, stepGoal: Int, now: Long, revision: Long) {
    val uid = env.uid
    val context = LocalContext.current
    val zone = ZoneId.systemDefault()
    var pickedEnd by rememberSaveable(uid, zone.id) { mutableStateOf<Long?>(null) }
    val ending = pickedEnd?.coerceAtMost(now) ?: now
    val endDate = Instant.ofEpochMilli(ending).atZone(zone).toLocalDate()
    var span by rememberSaveable(uid) { mutableStateOf("Week") }
    var metric by rememberSaveable(uid) { mutableStateOf("Steps") }
    var selected by rememberSaveable(uid, zone.id, endDate.toString(), span, metric) { mutableIntStateOf(-1) }
    val dayFormat = remember { DateTimeFormatter.ofPattern("d MMM yyyy", Locale.getDefault()) }
    val monthFormat = remember { DateTimeFormatter.ofPattern("MMM yyyy", Locale.getDefault()) }
    val shortMonth = remember { DateTimeFormatter.ofPattern("MMM", Locale.getDefault()) }
    val weekday = remember { DateTimeFormatter.ofPattern("EE", Locale.getDefault()) }
    val sleepChanges by PhoneSleepStore.changes.collectAsState()
    val data = remember(uid, endDate, zone, span, metric, revision, sleepChanges) {
        val length = when (span) { "Day" -> 1; "Month" -> 30; "Year" -> 366; else -> 7 }
        val steps = StepTracker.recordedDays(context, length, ending, uid)
        if (span == "Year") {
            val month = YearMonth.from(endDate)
            val readings = steps.groupBy { (time, _) -> YearMonth.from(Instant.ofEpochMilli(time).atZone(zone)) }
            (11 downTo 0).map { offset ->
                val period = month.minusMonths(offset.toLong())
                val valid = readings[period].orEmpty().mapNotNull { it.second }
                TrendPoint(period.format(shortMonth), period.format(monthFormat), valid.takeIf { it.isNotEmpty() }?.sum()?.toDouble(), period.atEndOfMonth())
            }
        } else {
            steps.map { (time, recorded) ->
                val day = Instant.ofEpochMilli(time).atZone(zone).toLocalDate()
                val label = when (span) {
                    "Day", "Week" -> day.format(weekday)
                    else -> day.dayOfMonth.takeIf { it == 1 || it % 5 == 0 }?.toString().orEmpty()
                }
                val value = when (metric) {
                    "Sleep" -> PhoneSleepStore.best(context, uid, dayKey(time), HealthConnectSync.day(context, dayKey(time), uid).sleepMin)?.div(60.0)
                    "Calories" -> HealthConnectSync.day(context, dayKey(time), uid).activeKcal
                    else -> recorded?.toDouble()
                }
                TrendPoint(label, day.format(dayFormat), value, day)
            }
        }
    }
    val active = selected.takeIf { it in data.indices } ?: data.indexOfLast { it.value != null }.coerceAtLeast(0)
    val count = data.count { it.value != null }
    // Without any reading there is no chart to choose from; the day is then the one the period ends on.
    val shownDay = if (count == 0) endDate else data[active].day
    var openDay by remember(uid) { mutableStateOf<LocalDate?>(null) }
    openDay?.let { HealthDayDialog(env, records, it, zone, now, revision) { openDay = null } }
    fun valueLabel(value: Double): String = when (metric) {
        "Sleep" -> "%.1f h of sleep".format(value)
        "Calories" -> "${value.toInt()} active kcal"
        else -> "${NumberFormat.getIntegerInstance().format(value.toLong())} steps"
    }
    fun description(point: TrendPoint): String = "${point.date} · ${point.value?.let(::valueLabel) ?: "No reading"}"
    GlassCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Activity trends", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            ChoiceChips(listOf("Day", "Week", "Month", "Year"), span, {
                span = it.ifBlank { "Week" }
                if (span == "Year") metric = "Steps"
            }, scroll = true)
            DatePickField("Ending on", ending, { pickedEnd = it }, latest = now)
            if (span != "Year") ChoiceChips(listOf("Steps", "Sleep", "Calories"), metric, { metric = it.ifBlank { "Steps" } }, scroll = true)
            if (count == 0) Text("No ${metric.lowercase()} readings for this period.", style = MaterialTheme.typography.bodyMedium)
            else {
                BarChart(
                    labels = data.map { it.label }, values = data.map { it.value ?: 0.0 }, selected = active,
                    height = 128.dp,
                    color = when (metric) { "Sleep" -> SleepIndigo; "Calories" -> MoveRed; else -> StepGreen },
                    goal = stepGoal.toDouble().takeIf { metric == "Steps" && span != "Year" },
                    pointDescription = { description(data[it]) }, valueLabel = ::valueLabel,
                    missing = data.indices.filter { data[it].value == null }.toSet(),
                    onClick = { selected = it }
                )
                Text(description(data[active]), style = MaterialTheme.typography.bodyMedium)
                if (data.size > 1) Row {
                    TextButton(onClick = { selected = active - 1 }, enabled = active > 0) { Text("Previous") }
                    TextButton(onClick = { selected = active + 1 }, enabled = active < data.lastIndex) { Text("Next") }
                }
                Text("$count of ${data.size} ${if (span == "Year") "months" else "days"} with readings",
                    style = MaterialTheme.typography.labelMedium)
            }
            if (span != "Year") TextButton(onClick = { openDay = shownDay }) { Text("Everything on ${shownDay.format(dayFormat)}") }
            else if (count > 0) TextButton(onClick = {
                pickedEnd = shownDay.atTime(12, 0).atZone(zone).toInstant().toEpochMilli().coerceAtMost(now); span = "Month"
            }) { Text("Show 30 days up to ${minOf(shownDay, Instant.ofEpochMilli(now).atZone(zone).toLocalDate()).format(dayFormat)}") }
        }
    }
}
