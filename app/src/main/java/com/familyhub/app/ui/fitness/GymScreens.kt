package com.familyhub.app.ui.fitness

import android.media.AudioManager
import android.media.ToneGenerator
import android.widget.Toast
import androidx.activity.compose.BackHandler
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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.fitness.GymDraft
import com.familyhub.app.fitness.GymDraftStore
import com.familyhub.app.ui.health.ownWorkouts
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.common.asciiDigits
import com.familyhub.app.ui.modules.startOfDay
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

data class Plan(val name: String, val about: String, val items: List<Pair<String, String>>, val joined: Set<String> = emptySet())

val PLANS: List<Plan> = listOf(
    Plan("Beginner full body", "3 days a week. Good first 8 weeks.", listOf("Goblet squat" to "3×10", "Push-up" to "3×8–12", "Lat pulldown" to "3×10", "Romanian deadlift" to "3×10", "Plank" to "3×30 s")),
    Plan("Push", "Chest, shoulders, triceps.", listOf("Bench press" to "4×6–8", "Overhead press" to "3×8", "Incline dumbbell press" to "3×10", "Lateral raise" to "3×12–15", "Triceps pushdown" to "3×12")),
    Plan("Pull", "Back and biceps.", listOf("Deadlift" to "3×5", "Pull-up" to "3×AMRAP", "Barbell row" to "3×8", "Face pull" to "3×15", "Biceps curl" to "3×12")),
    Plan("Legs", "Quads, hamstrings, glutes, calves.", listOf("Squat" to "4×6–8", "Romanian deadlift" to "3×8", "Leg press" to "3×10", "Leg curl" to "3×12", "Calf raise" to "4×15")),
    Plan("Home, no equipment", "Anywhere, 25 minutes.", listOf("Push-up" to "4×AMRAP", "Lunge" to "3×12 each", "Burpee" to "3×10", "Plank" to "3×45 s", "Crunch" to "3×15"))
)

private data class Waiting(val plan: Plan?)

/** Gym and fitness: plans, exercise library, a set-by-set logger with rest timer, and history with personal bests. */
@Composable
fun GymScreen(env: AppEnv) {
    var tab by remember { mutableIntStateOf(0) }
    var logging by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
    var intervals by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
    var breathing by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
    // A recording goes on while the app is closed, so the Gym page opens on it.
    var route by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(com.familyhub.app.fitness.RouteRecorder.running(env.uid)) }
    val gymContext = LocalContext.current
    // The workout going on. It is written to the phone after each change, so it is still here after a call, a restart or going back.
    var draft by remember(env.uid) { mutableStateOf(GymDraftStore.load(gymContext, env.uid)) }
    var kept by remember(env.uid) { mutableStateOf(true) }
    var waiting by remember { mutableStateOf<Waiting?>(null) }     // a plan to start while another workout is unfinished
    var discarding by remember { mutableStateOf(false) }
    fun change(d: GymDraft) { draft = d; kept = GymDraftStore.save(gymContext, env.uid, d) }
    fun begin(p: Plan?) { change(GymDraft.start(System.currentTimeMillis(), p?.name ?: "Workout", p?.items.orEmpty(), p?.joined.orEmpty())); logging = true }
    fun start(p: Plan?) { if (draft?.sets.isNullOrEmpty()) begin(p) else waiting = Waiting(p) }
    fun drop() { GymDraftStore.clear(gymContext, env.uid); draft = null }
    /** Leaves the page; the workout stays, unless nothing was logged. */
    fun leave() { logging = false; if (draft?.sets.isNullOrEmpty()) drop() }
    val cleared by GymDraftStore.cleared.collectAsState()
    LaunchedEffect(cleared) { if (!logging && draft != null && GymDraftStore.load(gymContext, env.uid) == null) draft = null }
    LaunchedEffect(env.uid) { com.familyhub.app.fitness.RouteRecorder.load(gymContext, env.uid) }
    val unfinished = com.familyhub.app.fitness.RouteRecorder.state.collectAsState().value?.uid == env.uid
    // A plan being made or changed, as text so that it survives a rebuilt page.
    var editing by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<String?>(null) }
    val edited = editing?.let { com.familyhub.app.fitness.GymPlan.read(it) }
    if (edited != null) { GymPlanEditor(env, edited) { editing = null; tab = 1 }; return }
    val mine = env.data["items"].orEmpty().filter { it[com.familyhub.app.data.remote.PRIVATE_FLAG] == true }
        .mapNotNull { com.familyhub.app.fitness.GymPlan.of(it) }.sortedBy { it.name.lowercase() }
    if (intervals) { IntervalTimerScreen(env) { intervals = false }; return }
    if (breathing) { BreathingScreen { breathing = false }; return }
    if (route) { RouteScreen(env) { route = false }; return }
    Column(Modifier.fillMaxSize()) {
        val going = draft
        val inWorkout = logging && going != null      // after a restart with nothing logged there is no workout to show
        ScreenTopBar(if (inWorkout) "Workout" else "Gym & fitness", { if (inWorkout) leave() else env.onBack() })
        if (logging && going != null) {
            BackHandler { leave() }
            SessionLogger(env, going, kept, ::change) {
                // Without signal a save ends much later. Sets logged since then, or another workout, stay.
                val close = going.mayClose(GymDraftStore.load(gymContext, env.uid), draft, kept)
                if (close) { drop(); logging = false; tab = 3 }
                close
            }
            return@Column
        }
        if (going != null && going.sets.isNotEmpty()) GlassCard(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)) {
            Column(Modifier.padding(14.dp)) {
                Text("Unfinished workout", fontWeight = FontWeight.Bold)
                Text("${going.name}, ${going.sets.size} ${if (going.sets.size == 1) "set" else "sets"}, started " + SimpleDateFormat("EEE d MMM, HH:mm", Locale.getDefault()).format(Date(going.started)), style = MaterialTheme.typography.bodySmall)
                Row { TextButton(onClick = { logging = true }) { Text("Go on with it") }; TextButton(onClick = { discarding = true }) { Text("Discard") } }
            }
        }
        TabRow(selectedTabIndex = tab) {
            listOf("Coach", "Plans", "Exercises", "History").forEachIndexed { i, t -> Tab(selected = tab == i, onClick = { tab = i }, text = { Text(t) }) }
        }
        when (tab) {
            0 -> FitnessCoachScreen(LocalContext.current, env.uid, onStart = { selected -> start(selected) }, onReminders = { env.navigate("reminders") })
            1 -> LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                item {
                    Button(onClick = { start(null) }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.PlayArrow, null); Spacer(Modifier.width(6.dp)); Text("Start an empty workout") }
                    OutlinedButton(onClick = { intervals = true }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.Timer, null); Spacer(Modifier.width(6.dp)); Text("Interval timer (HIIT, Tabata)") }
                    OutlinedButton(onClick = { route = true }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.Place, null); Spacer(Modifier.width(6.dp)); Text(if (unfinished) "Go on with your recording" else "Record a walk, run or ride") }
                    OutlinedButton(onClick = { breathing = true }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.SelfImprovement, null); Spacer(Modifier.width(6.dp)); Text("Guided breathing") }
                }
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Your plans", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        TextButton(onClick = { editing = com.familyhub.app.fitness.GymPlan("", "", emptyList()).write() }) { Text("New plan") }
                    }
                    if (mine.isEmpty()) Text("None yet. Make one, or save a past workout as a plan under History.", style = MaterialTheme.typography.bodySmall)
                }
                items(mine, key = { "own:" + it.id }) { p ->
                    GlassCard(onClick = { start(Plan(p.name, "", p.items, p.joined)) }) {
                        Column(Modifier.padding(16.dp)) {
                            Text(p.name, fontWeight = FontWeight.Bold)
                            p.items.forEach { (e, s) -> Text((if (e in p.joined) "   + " else "• ") + "$e  $s".trimEnd(), style = MaterialTheme.typography.bodyMedium) }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Tap to start", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary, modifier = Modifier.weight(1f))
                                TextButton(onClick = { editing = p.write() }, modifier = Modifier.semantics { contentDescription = "Change plan ${p.name}" }) { Text("Change") }
                            }
                        }
                    }
                }
                item { Text("Ready-made plans", fontWeight = FontWeight.Bold) }
                items(PLANS, key = { it.name }) { p ->
                    GlassCard(onClick = { start(p) }) {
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
            else -> GymHistory(env) { editing = it.write() }
        }
    }
    waiting?.let { (p) ->
        AlertDialog(onDismissRequest = { waiting = null }, title = { Text("You have an unfinished workout") },
            text = { Text("${draft?.name}: ${draft?.sets?.size} logged. Go on with it to save it, or discard it and start the new one.") },
            confirmButton = { TextButton(onClick = { waiting = null; logging = true }) { Text("Go on with it") } },
            dismissButton = { TextButton(onClick = { waiting = null; drop(); begin(p) }) { Text("Discard and start new") } })
    }
    if (discarding) AlertDialog(onDismissRequest = { discarding = false }, title = { Text("Discard this workout?") },
        text = { Text("The sets you logged in it are deleted. Saved workouts stay.") },
        confirmButton = { TextButton(onClick = { discarding = false; drop() }) { Text("Discard workout") } },
        dismissButton = { TextButton(onClick = { discarding = false }) { Text("Keep") } })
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
private fun SessionLogger(env: AppEnv, draft: GymDraft, kept: Boolean, onChange: (GymDraft) -> Unit, done: () -> Boolean) {
    val ctx = LocalContext.current
    val sets = draft.sets
    var saving by remember { mutableStateOf(false) }
    var noAnswer by remember { mutableStateOf(false) }
    var picking by remember { mutableStateOf(false) }
    // The rest ends at a point in time, so a sleeping phone cannot make it longer.
    var restEnds by androidx.compose.runtime.saveable.rememberSaveable { mutableLongStateOf(0L) }
    var tick by remember { mutableLongStateOf(android.os.SystemClock.elapsedRealtime()) }
    val restLeft = if (restEnds == 0L) 0L else (restEnds - tick).coerceIn(0L, 180_000L)
    fun rest(ms: Long) { tick = android.os.SystemClock.elapsedRealtime(); restEnds = if (ms == 0L) 0L else tick + ms }
    var restLength by remember { mutableLongStateOf(90_000L) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) { while (true) { delay(1000); now = System.currentTimeMillis(); tick = android.os.SystemClock.elapsedRealtime(); if (restEnds != 0L && tick >= restEnds) { restEnds = 0L; beep() } } }

    val past = remember(env.data["items"], env.uid, env.members) { env.ownWorkouts(gymRecords(env)) }
    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            GlassCard {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(draft.name, fontWeight = FontWeight.Bold)
                        Text("Time " + ToolMath.clock(draft.duration(now)) + " · volume " + ToolMath.format(ToolMath.volume(sets.map { it.weight to it.reps })) + " kg",
                            style = MaterialTheme.typography.bodySmall)
                        if (draft.leftOpen(now)) Text("Your last set was over an hour ago, so the time counts up to that set.", style = MaterialTheme.typography.bodySmall)
                        if (!kept) Text("This workout could not be kept on the phone. Save it before you leave this page.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                        if (draft.unreadable > 0) Text("${draft.unreadable} lines of this workout could not be read. Check the sets below.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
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
        items(draft.exercises, key = { it.name }) { ex ->
            val place = draft.exercises.indexOf(ex); val next = draft.straightAfter(ex.name)
            val last = com.familyhub.app.health.LastTime.of(past, ex.name, "gym_${draft.started}", startOfDay(now) + 24 * 3_600_000L)
            ExerciseCard(ex.name, ex.target.ifEmpty { null }, sets.filter { it.exercise == ex.name }, previousBest(env, ex.name), last, onRemove = { i -> onChange(draft.remove(ex.name, i)) }) { w, r ->
                onChange(draft.log(ex.name, w, r, System.currentTimeMillis())); rest(if (next == null) restLength else 0L)
            }
            if (next != null) Text("Then $next, without a rest.", style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(start = 14.dp, top = 4.dp))
            if (place > 0) FilterChip(selected = ex.joined, onClick = { onChange(draft.join(place)) }, label = { Text("Superset with ${draft.exercises[place - 1].name}") })
        }
        item {
            OutlinedButton(onClick = { picking = true }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.Add, null); Text("Add exercise") }
            Button(enabled = sets.isNotEmpty() && !saving, modifier = Modifier.fillMaxWidth().padding(top = 8.dp), onClick = {
                val minutes = draft.minutes(System.currentTimeMillis())
                val data = mapOf(
                    "type" to "workout", "activity" to "Gym", "minutes" to minutes.toDouble(), "minutesText" to "$minutes min",
                    "dateMillis" to startOfDay(draft.started) + 12 * 3_600_000L, "memberName" to env.profile.name,
                    "notes" to draft.name + ": " + sets.map { it.exercise }.distinct().joinToString(", "),
                    "gymSets" to sets.map { mapOf("exercise" to it.exercise, "weight" to it.weight, "reps" to it.reps.toLong()) },
                    "volumeKg" to ToolMath.volume(sets.map { it.weight to it.reps }),
                    "createdAt" to System.currentTimeMillis(), "createdByUid" to env.uid
                )
                // One record per session: its id comes from the start time, so a second tap or a retry after a
                // failure updates the same workout instead of adding another.
                saving = true; noAnswer = false
                env.scope.launch {
                    // The answer comes only with a connection. The workout stays here until then, and more sets can be logged.
                    val slow = launch { delay(8_000); noAnswer = true; saving = false }
                    try {
                        env.repo.saveScoped(env.familyId, env.uid, "items", mapOf("id" to "gym_${draft.started}", "_private" to true), data, private = true)
                        noAnswer = false
                        val closed = done()
                        Toast.makeText(ctx, if (closed) "Workout saved" else "Saved up to your last tap on Finish and save. Your workout is still open.", Toast.LENGTH_LONG).show()
                    } catch (e: kotlinx.coroutines.CancellationException) { throw e }
                    catch (e: Exception) { noAnswer = false; Toast.makeText(ctx, "Not saved: ${e.message}", Toast.LENGTH_LONG).show() }
                    finally { slow.cancel(); saving = false }
                }
            }) { Text(if (saving) "Saving…" else "Finish and save") }
            if (noAnswer) Text("No connection yet. The workout is kept on this phone and is sent when you are online. If you log more sets, tap Finish and save again.", style = MaterialTheme.typography.bodySmall)
        }
    }
    if (picking) ModalBottomSheet(onDismissRequest = { picking = false }) {
        LazyColumn(Modifier.heightIn(max = 520.dp)) {
            items(EXERCISES.filter { e -> draft.exercises.none { it.name == e.name } }, key = { it.name }) { e ->
                ListItem(headlineContent = { Text(e.name) }, supportingContent = { Text(e.muscle) }, modifier = Modifier.clickable { onChange(draft.add(e.name)); picking = false })
            }
        }
    }
}

@Composable
private fun ExerciseCard(name: String, target: String?, done: List<GymDraft.GymSet>, best: Double?, last: com.familyhub.app.health.LastTime.Sets?, onRemove: (Int) -> Unit, onAdd: (Double, Int) -> Unit) {
    var w by remember(name) { mutableStateOf(done.lastOrNull()?.weight?.let { ToolMath.format(it) } ?: "") }
    var r by remember(name) { mutableStateOf(done.lastOrNull()?.reps?.toString() ?: "") }
    val weight = GymDraft.weight(w); val reps = GymDraft.reps(r)
    GlassCard {
        Column(Modifier.padding(14.dp)) {
            Text(name, fontWeight = FontWeight.Bold)
            Text(listOfNotNull(target?.let { "Target $it" }, best?.let { "Best est. 1RM " + ToolMath.format(Math.round(it * 10) / 10.0) + " kg" }).joinToString(" · "),
                style = MaterialTheme.typography.labelMedium)
            last?.let { l ->
                Text("Last time, ${com.familyhub.app.ui.common.shortDate(l.atMillis)}: " + l.sets.joinToString(", ") { (w, r) -> if (w == 0.0) "$r reps" else ToolMath.format(w) + " kg × $r" },
                    style = MaterialTheme.typography.bodySmall)
            }
            done.forEachIndexed { i, s ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Set ${i + 1}: ${ToolMath.format(s.weight)} kg × ${s.reps}", Modifier.weight(1f))
                    TextButton(onClick = { onRemove(i) }, modifier = Modifier.semantics { contentDescription = "Remove set ${i + 1} of $name" }) { Text("Remove") }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(w, { w = it.asciiDigits().take(8) }, Modifier.weight(1f), isError = weight == null, label = { Text("kg") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                OutlinedTextField(r, { r = it.asciiDigits().take(4) }, Modifier.weight(1f), isError = r.isNotBlank() && reps == null, label = { Text("Reps") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                FilledTonalButton(enabled = weight != null && reps != null, onClick = { if (weight != null && reps != null) onAdd(weight, reps) }) { Text("Log set") }
            }
            if (weight == null) Text("Enter the weight as a number, for example 22.5.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            if (r.isNotBlank() && reps == null) Text("Enter whole reps from 1 to 1000.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
        }
    }
}

private fun gymRecords(env: AppEnv) = env.data["items"].orEmpty().filter { it.str("type") == "workout" && it["gymSets"] is List<*> && it["isDeleted"] != true }

private fun previousBest(env: AppEnv, exercise: String): Double? =
    env.ownWorkouts(gymRecords(env)).flatMap { (it["gymSets"] as List<*>).filterIsInstance<Map<*, *>>() }
        .filter { it["exercise"] == exercise }
        .maxOfOrNull { ToolMath.oneRepMax((it["weight"] as? Number)?.toDouble() ?: 0.0, (it["reps"] as? Number)?.toInt() ?: 0) }
        ?.takeIf { it > 0 }

@Composable
private fun GymHistory(env: AppEnv, onPlan: (com.familyhub.app.fitness.GymPlan) -> Unit) {
    val df = remember { SimpleDateFormat("EEE d MMM", Locale.getDefault()) }
    val recs = gymRecords(env).sortedByDescending { it.lng("dateMillis") ?: 0L }
    val own = env.ownWorkouts(recs)
    val records = remember(own) { com.familyhub.app.health.WorkoutRecords.compute(own) }
    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (recs.isEmpty()) item { Text("No gym workouts yet. Start one from Plans.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
        if (records.exercises.isNotEmpty()) item {
            GlassCard {
                Column(Modifier.padding(16.dp)) {
                    Text("Your personal records", fontWeight = FontWeight.Bold)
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
                    Text(df.format(Date(r.lng("dateMillis") ?: 0L)) + " · " + r.str("minutesText") + (if (r in own) "" else " · " + r.str("memberName").ifBlank { "Family" }), fontWeight = FontWeight.Bold)
                    Text("${s.size} sets · " + ToolMath.format((r["volumeKg"] as? Number)?.toDouble() ?: 0.0) + " kg moved" +
                        (if (r in own) com.familyhub.app.health.LastTime.volumeBefore(own, r)?.let { ". The one before: " + ToolMath.format(it) + " kg" }.orEmpty() else ""), style = MaterialTheme.typography.bodySmall)
                    s.groupBy { it["exercise"].toString() }.forEach { (e, l) ->
                        Text("$e: " + l.joinToString(", ") { ToolMath.format((it["weight"] as? Number)?.toDouble() ?: 0.0) + "×" + (it["reps"] as? Number)?.toInt() })
                    }
                    if (r in own) TextButton(onClick = { onPlan(com.familyhub.app.fitness.GymPlan.fromSets(r.str("notes").substringBefore(":").ifBlank { "My plan" }, s)) }) { Text("Save as a plan") }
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
