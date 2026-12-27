package com.familyhub.app.ui.fitness

import android.media.AudioManager
import android.media.ToneGenerator
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.modules.noonToday
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.str
import com.familyhub.app.ui.tools.ToolMath
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class Exercise(val name: String, val muscle: String, val equipment: String, val how: String)

val EXERCISES: List<Exercise> = listOf(
    Exercise("Bench press", "Chest", "Barbell", "Lie on the bench, lower the bar to mid-chest, press up with elbows about 45° from the body."),
    Exercise("Incline dumbbell press", "Chest", "Dumbbells", "Bench at 30°, press the dumbbells up and slightly together."),
    Exercise("Push-up", "Chest", "Body weight", "Hands under shoulders, body straight, lower the chest to just above the floor."),
    Exercise("Chest fly", "Chest", "Dumbbells or cable", "Soft elbows, open the arms wide, squeeze back together."),
    Exercise("Overhead press", "Shoulders", "Barbell or dumbbells", "Brace the core, press overhead until arms are straight, head through at the top."),
    Exercise("Lateral raise", "Shoulders", "Dumbbells", "Raise to shoulder height with a slight bend in the elbows."),
    Exercise("Face pull", "Shoulders", "Cable", "Pull the rope towards the face, elbows high, squeeze the shoulder blades."),
    Exercise("Pull-up", "Back", "Bar", "Hang with straight arms, pull until the chin passes the bar."),
    Exercise("Lat pulldown", "Back", "Cable", "Pull the bar to the upper chest, keep the chest up."),
    Exercise("Barbell row", "Back", "Barbell", "Hinge forward with a flat back, row the bar to the lower ribs."),
    Exercise("Seated cable row", "Back", "Cable", "Sit tall, pull the handle to the stomach, shoulders back."),
    Exercise("Deadlift", "Back", "Barbell", "Bar over mid-foot, flat back, push the floor away and stand tall."),
    Exercise("Squat", "Legs", "Barbell", "Bar on upper back, sit down between the heels, knees track over toes."),
    Exercise("Goblet squat", "Legs", "Dumbbell or kettlebell", "Hold the weight at the chest and squat deep with a tall chest."),
    Exercise("Leg press", "Legs", "Machine", "Lower until knees are near 90°, press through the whole foot."),
    Exercise("Romanian deadlift", "Legs", "Barbell or dumbbells", "Soft knees, push the hips back until hamstrings stretch, stand up."),
    Exercise("Lunge", "Legs", "Body weight or dumbbells", "Step forward, lower the back knee towards the floor, push back up."),
    Exercise("Leg curl", "Legs", "Machine", "Curl the pad towards you, control it back."),
    Exercise("Leg extension", "Legs", "Machine", "Straighten the knees fully, lower slowly."),
    Exercise("Calf raise", "Legs", "Machine or body weight", "Rise onto the toes, pause, lower below level."),
    Exercise("Hip thrust", "Glutes", "Barbell", "Upper back on a bench, drive the hips up, squeeze at the top."),
    Exercise("Biceps curl", "Arms", "Dumbbells or barbell", "Elbows at the sides, curl up, lower slowly."),
    Exercise("Hammer curl", "Arms", "Dumbbells", "Palms facing each other, curl without swinging."),
    Exercise("Triceps pushdown", "Arms", "Cable", "Elbows fixed at the sides, push down until arms are straight."),
    Exercise("Dips", "Arms", "Parallel bars", "Lower until upper arms are level, press back up."),
    Exercise("Plank", "Core", "Body weight", "Forearms down, body in a straight line, hold. Log seconds as reps."),
    Exercise("Hanging knee raise", "Core", "Bar", "Hang and lift the knees towards the chest without swinging."),
    Exercise("Crunch", "Core", "Body weight", "Curl the shoulders off the floor, lower slowly."),
    Exercise("Russian twist", "Core", "Body weight or plate", "Lean back slightly and rotate side to side."),
    Exercise("Kettlebell swing", "Full body", "Kettlebell", "Hinge and snap the hips forward to swing the bell to chest height."),
    Exercise("Burpee", "Full body", "Body weight", "Squat, jump the feet back, push-up, jump the feet in, jump up."),
    Exercise("Treadmill", "Cardio", "Machine", "Log minutes as reps and speed as weight if you like."),
    Exercise("Cycling (stationary)", "Cardio", "Machine", "Log minutes as reps."),
    Exercise("Rowing machine", "Cardio", "Machine", "Legs, then body, then arms; reverse on the way back.")
)

data class Plan(val name: String, val about: String, val items: List<Pair<String, String>>)

val PLANS: List<Plan> = listOf(
    Plan("Beginner full body", "3 days a week. Good first 8 weeks.", listOf("Goblet squat" to "3×10", "Push-up" to "3×8–12", "Lat pulldown" to "3×10", "Romanian deadlift" to "3×10", "Plank" to "3×30 s")),
    Plan("Push", "Chest, shoulders, triceps.", listOf("Bench press" to "4×6–8", "Overhead press" to "3×8", "Incline dumbbell press" to "3×10", "Lateral raise" to "3×12–15", "Triceps pushdown" to "3×12")),
    Plan("Pull", "Back and biceps.", listOf("Deadlift" to "3×5", "Pull-up" to "3×AMRAP", "Barbell row" to "3×8", "Face pull" to "3×15", "Biceps curl" to "3×12")),
    Plan("Legs", "Quads, hamstrings, glutes, calves.", listOf("Squat" to "4×6–8", "Romanian deadlift" to "3×8", "Leg press" to "3×10", "Leg curl" to "3×12", "Calf raise" to "4×15")),
    Plan("Home, no equipment", "Anywhere, 25 minutes.", listOf("Push-up" to "4×AMRAP", "Lunge" to "3×12 each", "Burpee" to "3×10", "Plank" to "3×45 s", "Crunch" to "3×15"))
)

private class LoggedSet(val exercise: String, val weight: Double, val reps: Int)

private val setsSaver = androidx.compose.runtime.saveable.listSaver<androidx.compose.runtime.snapshots.SnapshotStateList<LoggedSet>, Any>(
    save = { l -> l.flatMap { listOf(it.exercise, it.weight, it.reps) } },
    restore = { f -> mutableStateListOf<LoggedSet>().also { l -> f.chunked(3).forEach { (e, w, r) -> l.add(LoggedSet(e as String, w as Double, r as Int)) } } }
)
private val namesSaver = androidx.compose.runtime.saveable.listSaver<androidx.compose.runtime.snapshots.SnapshotStateList<String>, String>(
    save = { it.toList() }, restore = { mutableStateListOf<String>().also { l -> l.addAll(it) } }
)

/** Gym and fitness: plans, exercise library, a set-by-set logger with rest timer, and history with personal bests. */
@Composable
fun GymScreen(env: AppEnv) {
    var tab by remember { mutableIntStateOf(0) }
    var plan by remember { mutableStateOf<Plan?>(null) }
    var logging by remember { mutableStateOf(false) }
    var intervals by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
    var breathing by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
    // A recording goes on while the app is closed, so the Gym page opens on it.
    var route by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(com.familyhub.app.fitness.RouteRecorder.running(env.uid)) }
    val gymContext = LocalContext.current
    LaunchedEffect(env.uid) { com.familyhub.app.fitness.RouteRecorder.load(gymContext, env.uid) }
    val unfinished = com.familyhub.app.fitness.RouteRecorder.state.collectAsState().value?.uid == env.uid
    if (intervals) { IntervalTimerScreen(env) { intervals = false }; return }
    if (breathing) { BreathingScreen { breathing = false }; return }
    if (route) { RouteScreen(env) { route = false }; return }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(if (logging) "Workout" else "Gym & fitness", { if (logging) logging = false else env.onBack() })
        if (logging) { SessionLogger(env, plan) { logging = false; tab = 3 }; return@Column }
        TabRow(selectedTabIndex = tab) {
            listOf("Coach", "Plans", "Exercises", "History").forEachIndexed { i, t -> Tab(selected = tab == i, onClick = { tab = i }, text = { Text(t) }) }
        }
        when (tab) {
            0 -> FitnessCoachScreen(LocalContext.current, env.uid, onStart = { selected -> plan = selected; logging = true }, onReminders = { env.navigate("reminders") })
            1 -> LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                item {
                    Button(onClick = { plan = null; logging = true }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.PlayArrow, null); Spacer(Modifier.width(6.dp)); Text("Start an empty workout") }
                    OutlinedButton(onClick = { intervals = true }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.Timer, null); Spacer(Modifier.width(6.dp)); Text("Interval timer (HIIT, Tabata)") }
                    OutlinedButton(onClick = { route = true }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.Place, null); Spacer(Modifier.width(6.dp)); Text(if (unfinished) "Go on with your recording" else "Record a walk, run or ride") }
                    OutlinedButton(onClick = { breathing = true }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.SelfImprovement, null); Spacer(Modifier.width(6.dp)); Text("Guided breathing") }
                }
                items(PLANS, key = { it.name }) { p ->
                    GlassCard(onClick = { plan = p; logging = true }) {
                        Column(Modifier.padding(16.dp)) {
                            Text(p.name, fontWeight = FontWeight.Bold)
                            Text(p.about, style = MaterialTheme.typography.bodySmall)
                            p.items.forEach { (e, s) -> Text("• $e  $s", style = MaterialTheme.typography.bodyMedium) }
                            Text("Tap to start", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(top = 4.dp))
                        }
                    }
                }
                item {
                    OutlinedButton(onClick = { env.navigate("food") }, modifier = Modifier.fillMaxWidth()) { Text("Nutrition: food diary") }
                    OutlinedButton(onClick = { env.navigate("workouts") }, modifier = Modifier.fillMaxWidth()) { Text("Walks, runs, yoga and sports") }
                }
            }
            2 -> ExerciseLibrary()
            else -> GymHistory(env)
        }
    }
}

@Composable
private fun ExerciseLibrary() {
    var q by remember { mutableStateOf("") }
    var muscle by remember { mutableStateOf("All") }
    val muscles = listOf("All") + EXERCISES.map { it.muscle }.distinct()
    Column {
        OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth().padding(16.dp, 8.dp), singleLine = true, placeholder = { Text("Search exercises") },
            leadingIcon = { Icon(Icons.Outlined.Search, null) })
        androidx.compose.foundation.lazy.LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            items(muscles) { m -> FilterChip(selected = muscle == m, onClick = { muscle = m }, label = { Text(m) }) }
        }
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(EXERCISES.filter { (muscle == "All" || it.muscle == muscle) && (q.isBlank() || it.name.contains(q, true)) }, key = { it.name }) { e ->
                GlassCard {
                    Column(Modifier.padding(14.dp)) {
                        Text(e.name, fontWeight = FontWeight.Bold)
                        Text("${e.muscle} · ${e.equipment}", style = MaterialTheme.typography.labelMedium)
                        Text(e.how, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SessionLogger(env: AppEnv, plan: Plan?, done: () -> Unit) {
    val ctx = LocalContext.current
    // Kept across rotation and the app being recreated, so a workout in progress is not lost.
    val started = androidx.compose.runtime.saveable.rememberSaveable { System.currentTimeMillis() }
    val sets = androidx.compose.runtime.saveable.rememberSaveable(saver = setsSaver) { mutableStateListOf<LoggedSet>() }
    val exercises = androidx.compose.runtime.saveable.rememberSaveable(saver = namesSaver) {
        mutableStateListOf<String>().also { l -> plan?.items?.forEach { l.add(it.first) } }
    }
    var saving by remember { mutableStateOf(false) }
    var picking by remember { mutableStateOf(false) }
    // The rest ends at a point in time, so a sleeping phone cannot make it longer.
    var restEnds by androidx.compose.runtime.saveable.rememberSaveable { mutableLongStateOf(0L) }
    var tick by remember { mutableLongStateOf(android.os.SystemClock.elapsedRealtime()) }
    val restLeft = if (restEnds == 0L) 0L else (restEnds - tick).coerceIn(0L, 180_000L)
    fun rest(ms: Long) { tick = android.os.SystemClock.elapsedRealtime(); restEnds = if (ms == 0L) 0L else tick + ms }
    var restLength by remember { mutableLongStateOf(90_000L) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) { while (true) { delay(1000); now = System.currentTimeMillis(); tick = android.os.SystemClock.elapsedRealtime(); if (restEnds != 0L && tick >= restEnds) { restEnds = 0L; beep() } } }

    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            GlassCard {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(plan?.name ?: "Workout", fontWeight = FontWeight.Bold)
                        Text("Time " + ToolMath.clock(now - started) + " · volume " + ToolMath.format(ToolMath.volume(sets.map { it.weight to it.reps })) + " kg",
                            style = MaterialTheme.typography.bodySmall)
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(if (restLeft > 0) "Rest " + ToolMath.clock(restLeft) else "Rest timer", fontWeight = FontWeight.SemiBold)
                        Row {
                            listOf(60_000L, 90_000L, 120_000L, 180_000L).forEach { ms ->
                                TextButton(onClick = { restLength = ms; rest(ms) }, contentPadding = PaddingValues(4.dp)) { Text("${ms / 1000}s") }
                            }
                        }
                        if (restLeft > 0) TextButton(onClick = { rest(0L) }) { Text("Skip rest") }
                    }
                }
            }
        }
        items(exercises.toList(), key = { it }) { ex ->
            ExerciseCard(ex, plan?.items?.firstOrNull { it.first == ex }?.second, sets.filter { it.exercise == ex }, previousBest(env, ex)) { w, r ->
                sets.add(LoggedSet(ex, w, r)); rest(restLength)
            }
        }
        item {
            OutlinedButton(onClick = { picking = true }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.Add, null); Text("Add exercise") }
            Button(enabled = sets.isNotEmpty() && !saving, modifier = Modifier.fillMaxWidth().padding(top = 8.dp), onClick = {
                val minutes = ((System.currentTimeMillis() - started) / 60_000L).coerceAtLeast(1L).toInt()
                val data = mapOf(
                    "type" to "workout", "activity" to "Gym", "minutes" to minutes.toDouble(), "minutesText" to "$minutes min",
                    "dateMillis" to noonToday(), "memberName" to env.profile.name,
                    "notes" to (plan?.name ?: "Gym") + ": " + sets.map { it.exercise }.distinct().joinToString(", "),
                    "gymSets" to sets.map { mapOf("exercise" to it.exercise, "weight" to it.weight, "reps" to it.reps.toLong()) },
                    "volumeKg" to ToolMath.volume(sets.map { it.weight to it.reps }),
                    "createdAt" to System.currentTimeMillis(), "createdByUid" to env.uid
                )
                // One record per session: its id comes from the start time, so a second tap or a retry after a
                // failure updates the same workout instead of adding another.
                saving = true
                env.scope.launch {
                    try {
                        env.repo.saveScoped(env.familyId, env.uid, "items", mapOf("id" to "gym_$started", "_private" to true), data, private = true)
                        Toast.makeText(ctx, "Workout saved", Toast.LENGTH_SHORT).show(); done()
                    } catch (e: Exception) { Toast.makeText(ctx, "Not saved: ${e.message}", Toast.LENGTH_LONG).show() }
                    finally { saving = false }
                }
            }) { Text("Finish and save") }
        }
    }
    if (picking) ModalBottomSheet(onDismissRequest = { picking = false }) {
        LazyColumn(Modifier.heightIn(max = 520.dp)) {
            items(EXERCISES.filter { it.name !in exercises }, key = { it.name }) { e ->
                ListItem(headlineContent = { Text(e.name) }, supportingContent = { Text(e.muscle) }, modifier = Modifier.clickable { exercises.add(e.name); picking = false })
            }
        }
    }
}

@Composable
private fun ExerciseCard(name: String, target: String?, done: List<LoggedSet>, best: Double?, onAdd: (Double, Int) -> Unit) {
    var w by remember(name) { mutableStateOf(done.lastOrNull()?.weight?.let { ToolMath.format(it) } ?: "") }
    var r by remember(name) { mutableStateOf(done.lastOrNull()?.reps?.toString() ?: "") }
    GlassCard {
        Column(Modifier.padding(14.dp)) {
            Text(name, fontWeight = FontWeight.Bold)
            Text(listOfNotNull(target?.let { "Target $it" }, best?.let { "Best est. 1RM " + ToolMath.format(Math.round(it * 10) / 10.0) + " kg" }).joinToString(" · "),
                style = MaterialTheme.typography.labelMedium)
            done.forEachIndexed { i, s -> Text("Set ${i + 1}: ${ToolMath.format(s.weight)} kg × ${s.reps}") }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(w, { w = it }, Modifier.weight(1f), label = { Text("kg") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                OutlinedTextField(r, { r = it }, Modifier.weight(1f), label = { Text("Reps") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                FilledTonalButton(enabled = (r.toIntOrNull() ?: 0) > 0, onClick = { onAdd(w.toDoubleOrNull() ?: 0.0, r.toInt()) }) { Text("Log set") }
            }
        }
    }
}

private fun gymRecords(env: AppEnv) = env.data["items"].orEmpty().filter { it.str("type") == "workout" && it["gymSets"] is List<*> && it["isDeleted"] != true }

private fun previousBest(env: AppEnv, exercise: String): Double? =
    gymRecords(env).flatMap { (it["gymSets"] as List<*>).filterIsInstance<Map<*, *>>() }
        .filter { it["exercise"] == exercise }
        .maxOfOrNull { ToolMath.oneRepMax((it["weight"] as? Number)?.toDouble() ?: 0.0, (it["reps"] as? Number)?.toInt() ?: 0) }
        ?.takeIf { it > 0 }

@Composable
private fun GymHistory(env: AppEnv) {
    val df = remember { SimpleDateFormat("EEE d MMM", Locale.getDefault()) }
    val recs = gymRecords(env).sortedByDescending { it.lng("dateMillis") ?: 0L }
    val records = remember(recs) { com.familyhub.app.health.WorkoutRecords.compute(recs) }
    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (recs.isEmpty()) item { Text("No gym workouts yet. Start one from Plans.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
        if (records.exercises.isNotEmpty()) item {
            GlassCard {
                Column(Modifier.padding(16.dp)) {
                    Text("Personal records", fontWeight = FontWeight.Bold)
                    records.exercises.sortedByDescending { it.bestOneRepMax }.take(10).forEach { e ->
                        Text("${e.name}: heaviest ${ToolMath.format(e.heaviest.weight)} kg × ${e.heaviest.reps}, estimated 1-rep max " +
                            ToolMath.format(Math.round(e.bestOneRepMax * 10) / 10.0) + " kg" + if (e.newHeaviestInLatestWorkout) " · new heaviest" else "",
                            style = MaterialTheme.typography.bodySmall)
                    }
                    if (records.skippedSets > 0) Text("${records.skippedSets} saved sets were not counted (not valid numbers).", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        items(recs, key = { it.str("id") }) { r ->
            val s = (r["gymSets"] as List<*>).filterIsInstance<Map<*, *>>()
            GlassCard {
                Column(Modifier.padding(16.dp)) {
                    Text(df.format(Date(r.lng("dateMillis") ?: 0L)) + " · " + r.str("minutesText"), fontWeight = FontWeight.Bold)
                    Text("${s.size} sets · " + ToolMath.format((r["volumeKg"] as? Number)?.toDouble() ?: 0.0) + " kg moved", style = MaterialTheme.typography.bodySmall)
                    s.groupBy { it["exercise"].toString() }.forEach { (e, l) ->
                        Text("$e: " + l.joinToString(", ") { ToolMath.format((it["weight"] as? Number)?.toDouble() ?: 0.0) + "×" + (it["reps"] as? Number)?.toInt() })
                    }
                }
            }
        }
    }
}

/** One tone, then the generator is given back: a phone has only a few, and later sounds fail when they are all kept. */
private fun beep() = runCatching {
    val tone = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 90)
    tone.startTone(ToneGenerator.TONE_PROP_BEEP2, 600)
    android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ tone.release() }, 1_000L)
}
