package com.familyhub.app.ui.health

import com.familyhub.app.ui.common.asciiDigits
import com.familyhub.app.ui.hub.spaceFilter
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import android.Manifest
import android.os.Build
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.StepService
import com.familyhub.app.health.StepTracker
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.*
import com.familyhub.app.ui.modules.DAY_MS
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.num
import com.familyhub.app.ui.modules.startOfDay
import com.familyhub.app.ui.modules.str
import com.familyhub.app.ui.money.HBar
import com.familyhub.app.ui.money.chartColor
import com.familyhub.app.ui.stringList
import com.google.firebase.firestore.FieldValue
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import com.familyhub.app.health.HealthConnectSync
import java.text.NumberFormat

private val GOALS = listOf(5000, 8000, 10000, 12000)

/** One dose time of one medicine today. */
private data class Dose(val med: Rec, val hour: Int, val minute: Int, val slot: String, val taken: Boolean, val skipped: Boolean = false, val row: com.familyhub.app.health.MedicineModel.Row? = null)

private fun habitStreak(days: List<String>, now: Long = System.currentTimeMillis()): Int {
    val set = days.toSet()
    var d = startOfDay(now)
    if (dayKey(d) !in set) d -= DAY_MS // today not ticked yet: count up to yesterday
    var n = 0
    while (dayKey(d) in set) {
        n++
        d -= DAY_MS
    }
    return n
}

@Composable
fun HealthScreen(env: AppEnv, showBack: Boolean = true) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val fmt = remember { NumberFormat.getIntegerInstance() }
    // My Health shows my own records (Only me plus what I added), never another member's shared ones.
    val items = remember(env.data["items"], env.uid, env.profile.name, env.members) { env.data["items"].orEmpty().filter(env.spaceFilter(false)) }
    val activity by StepTracker.activity.collectAsState()
    var now by remember(env.uid) { mutableStateOf(System.currentTimeMillis()) }
    var zone by remember(env.uid) { mutableStateOf(java.time.ZoneId.systemDefault()) }
    var today by remember(env.uid) { mutableStateOf(dayKey(now)) }
    LaunchedEffect(env.uid) {
        while (true) {
            val current = System.currentTimeMillis()
            val currentDay = dayKey(current)
            val currentZone = java.time.ZoneId.systemDefault()
            if (today != currentDay || zone != currentZone) {
                now = current
                today = currentDay
                zone = currentZone
            }
            delay(15_000)
        }
    }

    val supported = remember { StepTracker.isSupported(context) }
    var enabled by remember(env.uid) { mutableStateOf(StepTracker.isEnabled(context)) }
    var goal by remember(env.uid) { mutableStateOf(StepTracker.goal(context)) }
    var share by remember(env.uid, env.familyId) { mutableStateOf(StepTracker.shareWithFamily(context, env.uid, env.familyId)) }
    val steps = activity.steps?.takeIf { activity.uid == env.uid && activity.day == today }
    val waterCount by StepTracker.waterFlow.collectAsState()
    val waterOwner by StepTracker.waterOwnerFlow.collectAsState()
    val waterWaiting by StepTracker.waterPendingFlow.collectAsState()
    val water = if (waterOwner == env.uid) waterCount else 0
    val waterPending = waterOwner == env.uid && waterWaiting
    var waterGoal by remember(env.uid) { mutableStateOf(StepTracker.waterGoal(context)) }
    var sleepGoal by remember(env.uid) { mutableStateOf(StepTracker.sleepGoal(context)) }
    var activeGoal by remember(env.uid) { mutableStateOf(StepTracker.activeGoal(context)) }
    var moveGoal by remember(env.uid) { mutableStateOf(StepTracker.moveGoal(context)) }
    var exerciseGoal by remember(env.uid) { mutableStateOf(StepTracker.exerciseGoal(context)) }
    var editMove by remember(env.uid) { mutableStateOf(false) }
    var editExercise by remember(env.uid) { mutableStateOf(false) }
    var editSleep by remember(env.uid) { mutableStateOf(false) }
    var editActive by remember(env.uid) { mutableStateOf(false) }
    var inBar by remember(env.uid) { mutableStateOf(StepTracker.showInBar(context)) }
    var editSteps by remember(env.uid) { mutableStateOf(false) }
    var editWater by remember(env.uid) { mutableStateOf(false) }
    var waterDays by remember(env.uid) { mutableStateOf(false) }
    var hcStatus by remember { mutableStateOf(HealthConnectSync.status(context)) }
    var hcLinked by remember(env.uid) { mutableStateOf(false) }
    var hcToday by remember(env.uid, today, zone) { mutableStateOf<Long?>(null) }
    var hcBusy by remember(env.uid, today, zone) { mutableStateOf(false) }
    var hcMissing by remember(env.uid) { mutableStateOf(false) }
    var hcLastRead by remember(env.uid, zone) { mutableStateOf<Long?>(null) }
    var hcSources by remember(env.uid, zone) { mutableStateOf<List<String>>(emptyList()) }
    var hcReadFailed by remember(env.uid) { mutableStateOf(false) }
    val hcOtherAccount = HealthConnectSync.isLinkedElsewhere(context)
    suspend fun refreshConnect() {
        val session = StepTracker.session(context) ?: return
        if (session.uid != env.uid) return
        hcBusy = true
        try {
            val result = HealthConnectSync.sync(context)
            val linked = HealthConnectSync.hasPermission(context)
            val missing = linked && HealthConnectSync.missingExtras(context)
            StepTracker.forSession(context, session) {
                hcToday = result
                hcLinked = linked
                hcLastRead = HealthConnectSync.lastSuccessfulRead(context, env.uid)
                hcSources = HealthConnectSync.sources(context, env.uid)
                hcReadFailed = false
                hcMissing = missing
                if (linked) StepService.sync(context)
                com.familyhub.app.health.HealthNotification.refresh(context)
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            val linked = HealthConnectSync.hasPermission(context)
            StepTracker.forSession(context, session) {
                hcToday = null
                hcLinked = linked
                hcReadFailed = linked
            }
        } finally {
            hcBusy = false
        }
    }
    fun hcSync() {
        scope.launch { refreshConnect() }
    }
    var requestOwner by remember { mutableStateOf<com.familyhub.app.health.DailySteps.Session?>(null) }
    val hcPermission = rememberLauncherForActivityResult(
        androidx.health.connect.client.PermissionController.createRequestPermissionResultContract()
    ) { granted ->
        val request = requestOwner
        requestOwner = null
        if (request == null || StepTracker.session(context) != request) return@rememberLauncherForActivityResult
        if (granted.containsAll(HealthConnectSync.PERMISSIONS) && HealthConnectSync.connect(context, env.uid)) hcSync()
        else Toast.makeText(context, "Allow Steps in Health Connect to sync with Google Fit.", Toast.LENGTH_LONG).show()
    }
    fun openHealthPermissions() {
        val session = StepTracker.session(context) ?: return
        if (session.uid != env.uid || hcOtherAccount) return
        requestOwner = session
        try {
            hcPermission.launch(HealthConnectSync.ALL_PERMISSIONS)
        } catch (_: Exception) {
            requestOwner = null
            Toast.makeText(context, "Health Connect could not open.", Toast.LENGTH_SHORT).show()
        }
    }
    LaunchedEffect(env.uid, today, zone) {
        StepTracker.refresh(context)
        StepTracker.syncWater(context)
        if (HealthConnectSync.isConnected(context)) refreshConnect()
        com.familyhub.app.health.HealthNotification.refresh(context)
    }
    if (editSteps) {
        GoalDialog(
            title = "Daily step goal", unit = "steps", value = goal, quick = GOALS, range = 1000..50000,
            onDismiss = { editSteps = false },
            onSave = { g -> StepTracker.setGoal(context, g); goal = g; editSteps = false; com.familyhub.app.health.HealthNotification.refresh(context) }
        )
    }
    if (waterDays) WaterHistoryDialog(env.uid, waterGoal, java.time.Instant.ofEpochMilli(now).atZone(zone).toLocalDate()) { waterDays = false }
    if (editWater) {
        GoalDialog(
            title = "Daily water goal", unit = "glasses", value = waterGoal, quick = listOf(6, 8, 10, 12), range = 1..20,
            onDismiss = { editWater = false },
            onSave = { g -> StepTracker.setWaterGoal(context, g); waterGoal = g; editWater = false; com.familyhub.app.health.HealthNotification.refresh(context) }
        )
    }
    if (editSleep) {
        GoalDialog(
            title = "Sleep goal", unit = "hours a night", value = sleepGoal, quick = listOf(6, 7, 8, 9), range = 1..16,
            onDismiss = { editSleep = false }, onRemove = { StepTracker.setSleepGoal(context, null); sleepGoal = null; editSleep = false },
            onSave = { g -> StepTracker.setSleepGoal(context, g); sleepGoal = g; editSleep = false }
        )
    }
    if (editMove) {
        GoalDialog(
            title = "Move goal", unit = "active kcal a day", value = moveGoal, quick = listOf(200, 300, 400, 500), range = 10..5000,
            onDismiss = { editMove = false }, onRemove = { StepTracker.setMoveGoal(context, null); moveGoal = null; editMove = false },
            onSave = { g -> StepTracker.setMoveGoal(context, g); moveGoal = g; editMove = false }
        )
    }
    if (editExercise) {
        GoalDialog(
            title = "Exercise goal", unit = "minutes a day", value = exerciseGoal, quick = listOf(15, 30, 45, 60), range = 1..600,
            onDismiss = { editExercise = false }, onRemove = { StepTracker.setExerciseGoal(context, null); exerciseGoal = null; editExercise = false },
            onSave = { g -> StepTracker.setExerciseGoal(context, g); exerciseGoal = g; editExercise = false }
        )
    }
    if (editActive) {
        GoalDialog(
            title = "Active minutes goal", unit = "minutes a week", value = activeGoal, quick = listOf(60, 100, 150, 300), range = 10..5000,
            onDismiss = { editActive = false }, onRemove = { StepTracker.setActiveGoal(context, null); activeGoal = null; editActive = false },
            onSave = { g -> StepTracker.setActiveGoal(context, g); activeGoal = g; editActive = false }
        )
    }
    val week = remember(env.uid, today, zone, activity.revision) {
        StepTracker.recordedDays(context, 7, now, env.uid).mapNotNull { it.second }
    }

    var phonePermissionOwner by remember { mutableStateOf<com.familyhub.app.health.DailySteps.Session?>(null) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        val requested = phonePermissionOwner
        phonePermissionOwner = null
        if (requested == null || StepTracker.session(context) != requested) return@rememberLauncherForActivityResult
        if (ok) {
            enabled = StepTracker.setEnabled(context, requested.uid, true)
        } else {
            Toast.makeText(context, "Allow \"Physical activity\" to count steps.", Toast.LENGTH_LONG).show()
        }
    }

    fun turnOnSteps() {
        val session = StepTracker.session(context) ?: return
        if (session.uid != env.uid) return
        if (Build.VERSION.SDK_INT >= 29 && !StepTracker.hasPermission(context)) {
            phonePermissionOwner = session
            permission.launch(Manifest.permission.ACTIVITY_RECOGNITION)
        } else {
            enabled = StepTracker.setEnabled(context, env.uid, true)
        }
    }

    // Height from the profile and the newest weight, for distance, calories and BMI.
    val heightCm = (env.userDoc["heightCm"] as? Number)?.toDouble()
    val weightKg = env.currentWeight(env.personalMeasurements(), remember(env.uid, now, activity.revision) { HealthConnectSync.latestWeight(context, env.uid) }, now)?.first
    val km = com.familyhub.app.health.StepEstimates.km(steps, heightCm)
    val kcal = com.familyhub.app.health.StepEstimates.kcal(steps, weightKg)

    // Medicines due today, for anyone in the family whose medicine you can see.
    val meds = items.filter { it.str("type") == "medicine" }
    val todayStart = startOfDay(now)
    val todayDate = java.time.Instant.ofEpochMilli(todayStart).atZone(zone).toLocalDate()
    val doses = meds.filter { it["isDeleted"] != true }.flatMap { m ->
        // Same answer as the reminders: status, start and last day and the repeat pattern decide what is due today.
        val taken = m["taken"] as? Map<*, *>
        val skipped = m["skipped"] as? Map<*, *>
        com.familyhub.app.health.MedicineModel.dueOn(m, zone, todayDate).map { row ->
            val slot = today + "_" + "%02d%02d".format(row.time.hour, row.time.minute)
            Dose(m, row.time.hour, row.time.minute, slot, taken?.get(slot) == true, skipped?.get(slot) == true, row)
        }
    }.sortedBy { it.hour * 60 + it.minute }

    val access by com.familyhub.app.family.AccessState.flow.collectAsState()
    // Packs that are past or near the date the person copied from them, including as-needed medicines, which have no dose row above.
    val activeMeds = meds.filter { it["isDeleted"] != true && com.familyhub.app.health.MedicineModel.isActive(it) }
    val doseHistory = remember(items, zone, today) { com.familyhub.app.health.DoseHistory.build(items, zone, now) }
    val expiring = activeMeds.flatMap { m -> com.familyhub.app.health.MedicinePacks.warnings(m, todayDate).map { Triple(m.str("title"), it.expiry, it.text) } }
    val labLines = remember(items, zone) { com.familyhub.app.health.labs.LabRecords.lines(items, zone) }

    val periods = items.filter { it.str("type") == "period" && it["_private"] == true }
    val prediction = PeriodMath.predict(periods, now)
    val showPeriod = periods.isNotEmpty() || env.userDoc["gender"] == "Female"

    val vitals = env.personalMeasurements().filter { it.str("type") == "vital" }.sortedByDescending { it.lng("dateMillis") ?: 0L }
    // A reading dated in the future is not the latest one (same limit as OwnReadings); it stays in the Vitals list.
    val latestVitals = vitals.filter { (it.lng("dateMillis") ?: 0L) <= now + DAY_MS }.groupBy { it.str("kind") }.mapValues { it.value.first() }.toList().take(6)
    val weightSeries = com.familyhub.app.health.OwnReadings.all(vitals, com.familyhub.app.health.OwnReadings.Kind.WEIGHT_KG, now)
        .map { it.record to it.number }
        .take(10).reversed()

    val habits = items.filter { it.str("type") == "habit" }
    val workouts = env.ownWorkouts(items).filter { com.familyhub.app.health.HealthMath.inLastDays(it.lng("dateMillis"), now) }
    val activeMinutes = workouts.sumOf { (it.num("minutes") ?: 0.0) }.toInt()
    val healthMembers = env.members.filter {
        it.status == "ACTIVE" && (it.bloodGroup.isNotBlank() || (it.heightCm != null && it.weightKg != null) || (it.dailyStepDate == today && it.weeklyStepCount != null))
    }
    val board = env.members.filter { it.status == "ACTIVE" && it.dailyStepDate == today && (it.dailyStepCount ?: 0L) > 0 }
        .sortedByDescending { it.dailyStepCount ?: 0L }

    var readingReport by reportWork(env.uid).active
    if (readingReport) { ReportCaptureScreen(env, items, zone) { readingReport = false }; return }

    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Health & Fitness", onBack = if (showBack) env.onBack else null)
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            // Today at a glance: rings, sleep, heart, weight and BMI, then trends.
            item { HealthToday(env, steps, goal, now, activity.revision, moveGoal ?: StepTracker.START_MOVE_KCAL, exerciseGoal ?: StepTracker.START_EXERCISE_MINUTES) }
            if (hcLinked && hcMissing) {
                item {
                    OutlinedButton(onClick = {
                        openHealthPermissions()
                    }, modifier = Modifier.fillMaxWidth()) { Text("Also read sleep, heart rate, weight and workouts") }
                }
            }
            item { HealthTrends(env, items, goal, now, activity.revision) }
            // Use Explore to discover health tools; this is the health dashboard.
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Steps today", style = MaterialTheme.typography.titleMedium)
                        Row(horizontalArrangement = Arrangement.SpaceEvenly, modifier = Modifier.fillMaxWidth()) {
                            Metric(km?.let { "≈ %.1f km".format(it) } ?: "—", "Distance (est.)")
                            Metric(kcal?.let { "≈ %.0f".format(it) } ?: "—", "Calories (est.)")
                            Metric(week.takeIf { it.isNotEmpty() }?.let { fmt.format(it.sum()) } ?: "—", "Last 7 days")
                        }
                        com.familyhub.app.health.StepEstimates.missing(steps, heightCm, weightKg)?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                        if (!supported && steps == null) {
                            Text("No step sensor on this phone. You can import steps from Health Connect.",
                                style = MaterialTheme.typography.bodyMedium)
                        } else if (supported && !enabled) {
                            Button(onClick = { turnOnSteps() }) { Text("Turn on step counting") }
                            Text("Step counting uses the phone’s sensor and shows a notification.",
                                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Sync, contentDescription = null, tint = Color(0xFF34C759))
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Apps and devices", fontWeight = FontWeight.SemiBold)
                            val reading = hcToday
                            Text(
                                when {
                                    hcStatus == androidx.health.connect.client.HealthConnectClient.SDK_UNAVAILABLE ->
                                        "Health Connect is unavailable on this device."
                                    hcStatus != androidx.health.connect.client.HealthConnectClient.SDK_AVAILABLE ->
                                        "Install or update Health Connect to read activity from supported apps and wearables."
                                    hcOtherAccount -> "Health Connect on this device is linked to another SARAH account."
                                    hcReadFailed -> "Health Connect could not refresh. Last saved activity remains available."
                                    hcLinked && reading != null -> "Connected to Health Connect · ${fmt.format(reading)} steps counted today"
                                    hcLinked -> "Connected, but no steps were sent today."
                                    else -> "Connect Health Connect to bring steps in from supported apps and watches."
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            if (hcLinked && hcSources.isNotEmpty()) Text(
                                "Steps came from ${hcSources.joinToString(", ")}. Health Connect avoids counting the same steps twice.",
                                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            hcLastRead?.takeIf { hcLinked }?.let {
                                Text("Last read ${java.text.DateFormat.getDateTimeInstance().format(java.util.Date(it))}",
                                    style = MaterialTheme.typography.labelSmall)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                when {
                                    hcBusy -> CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                                    hcStatus == androidx.health.connect.client.HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ->
                                        TextButton(onClick = {
                                            try { context.startActivity(HealthConnectSync.installIntent()) }
                                            catch (_: Exception) { Toast.makeText(context, "The Play Store could not open.", Toast.LENGTH_SHORT).show() }
                                            hcStatus = HealthConnectSync.status(context)
                                        }) { Text("Install or update") }
                                    hcOtherAccount || hcStatus != androidx.health.connect.client.HealthConnectClient.SDK_AVAILABLE -> Unit
                                    hcLinked -> {
                                        TextButton(onClick = { hcSync() }) { Text("Sync") }
                                        TextButton(onClick = {
                                            try { context.startActivity(HealthConnectSync.settingsIntent()) }
                                            catch (_: Exception) { Toast.makeText(context, "Health Connect settings could not open.", Toast.LENGTH_SHORT).show() }
                                        }) { Text("Manage sources") }
                                    }
                                    else -> TextButton(onClick = { openHealthPermissions() }) { Text("Connect") }
                                }
                            }
                        }
                    }
                }
            }
            if (supported || hcLinked) {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Step counting settings", style = MaterialTheme.typography.titleMedium)
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Daily goal: ${fmt.format(goal)} steps", style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f))
                                TextButton(onClick = { editSteps = true }) { Text("Change") }
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Show in notification bar", fontWeight = FontWeight.Medium)
                                    Text("Steps and water, with a +1 glass button.", style = MaterialTheme.typography.labelSmall)
                                }
                                Switch(checked = inBar, onCheckedChange = {
                                    inBar = it
                                    StepTracker.setShowInBar(context, it)
                                    if (it) com.familyhub.app.health.HealthNotification.refresh(context)
                                    else com.familyhub.app.health.HealthNotification.hide(context)
                                })
                            }
                            if (env.members.any { it.uid == env.uid && it.status == "ACTIVE" }) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("Share steps with this family", fontWeight = FontWeight.Medium)
                                        Text("Only today's and this week's step totals are shared.", style = MaterialTheme.typography.labelSmall)
                                    }
                                    Switch(checked = share, onCheckedChange = {
                                        if (StepTracker.setShare(context, env.uid, env.familyId, it)) {
                                            share = it
                                            if (it) StepService.sync(context)
                                        }
                                    })
                                }
                            }
                            if (enabled) {
                                TextButton(onClick = { if (StepTracker.setEnabled(context, env.uid, false)) enabled = false }) {
                                    Text("Pause step counting")
                                }
                            }
                        }
                    }
                }
            }

            // Family comparison
            if (board.isNotEmpty()) {
                item {
                    Column {
                        SectionTitle("Family steps today")
                        Text("Only members who choose to share their steps appear here.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            val max = (board.first().dailyStepCount ?: 1L).toDouble()
                            board.forEachIndexed { i, m ->
                                val medal = when (i) { 0 -> "🥇 "; 1 -> "🥈 "; 2 -> "🥉 "; else -> "" }
                                HBar(
                                    medal + m.name + if (m.uid == env.uid) " (you)" else "",
                                    (m.dailyStepCount ?: 0L).toDouble(), max,
                                    fmt.format(m.dailyStepCount ?: 0L) + (m.weeklyStepCount?.let { " • week " + fmt.format(it) } ?: ""),
                                    chartColor(i + 1)
                                )
                            }
                        }
                    }
                }
            }

            // Workouts
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionTitle("Your workouts this week", modifier = Modifier.weight(1f))
                    TextButton(onClick = { env.navigate("workouts") }) { Text("Log") }
                }
            }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth(), onClick = { env.navigate("workouts") }) {
                    Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.FitnessCenter, contentDescription = null, tint = Color(0xFFFF9500))
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text("$activeMinutes active minutes • " + com.familyhub.app.ui.common.plural(workouts.size, "workout"), fontWeight = FontWeight.SemiBold)
                            LinearProgressIndicator(
                                progress = { (activeMinutes / (activeGoal ?: 150).toFloat()).coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                                color = Color(0xFFFF9500)
                            )
                            Text(
                                activeGoal?.let { "Your goal: $it minutes a week." } ?: "WHO suggests at least 150 minutes of activity a week.",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                                modifier = Modifier.padding(top = 4.dp)
                            )
                        }
                    }
                }
            }

            item { AchievementsCard(remember(items, env.uid) { env.ownWorkouts(items) }, now) }

            // Water
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        val touchTarget = com.familyhub.app.core.theme.physicalMinTouchTarget()
                        Icon(Icons.Outlined.WaterDrop, contentDescription = null, tint = Color(0xFF0A84FF))
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            // The edit action is independent of the adjacent add/remove-glass controls.
                            Box(
                                modifier = Modifier.fillMaxWidth().heightIn(min = touchTarget)
                                    .semantics {
                                        contentDescription = "Edit daily water goal"
                                        stateDescription = "$water of $waterGoal glasses"
                                    }
                                    .clickable(
                                        onClickLabel = "Edit daily water goal",
                                        role = androidx.compose.ui.semantics.Role.Button
                                    ) { editWater = true },
                                contentAlignment = Alignment.CenterStart
                            ) {
                                Text("Water: $water of $waterGoal glasses ✎", fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.clearAndSetSemantics { })
                            }
                            // Keep the progress indicator's expanded accessibility bounds clear of the edit action.
                            Spacer(modifier = Modifier.height(12.dp))
                            LinearProgressIndicator(
                                progress = { (water / waterGoal.toFloat()).coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                                color = Color(0xFF0A84FF)
                            )
                            if (waterPending) Text("Waiting to sync", style = MaterialTheme.typography.labelSmall)
                            TextButton(onClick = { waterDays = true }, contentPadding = PaddingValues(0.dp)) { Text("Water, last 30 days") }
                            DrinksLine(env.uid, java.time.Instant.ofEpochMilli(now).atZone(zone).toLocalDate(), zone)
                        }
                        IconButton(onClick = {
                            StepTracker.addWater(context, -1)
                            com.familyhub.app.health.HealthNotification.refresh(context)
                        }, modifier = Modifier.size(touchTarget)) {
                            Icon(Icons.Outlined.Remove, contentDescription = "One glass less")
                        }
                        FilledIconButton(onClick = {
                            StepTracker.addWater(context, 1)
                            com.familyhub.app.health.HealthNotification.refresh(context)
                        }, modifier = Modifier.size(touchTarget)) {
                            Icon(Icons.Outlined.Add, contentDescription = "One more glass")
                        }
                    }
                }
            }

            item {
                GoalWeekCard(env.uid, goal, waterGoal, water, now, activity.revision, zone, env.personalMeasurements(), activeMinutes, sleepGoal, activeGoal,
                    onSleepGoal = { editSleep = true }, onActiveGoal = { editActive = true },
                    moveGoal = moveGoal, exerciseGoal = exerciseGoal, onMoveGoal = { editMove = true }, onExerciseGoal = { editExercise = true })
                PhoneSleepCard(env.uid, enabled, now, activity.revision, zone)
                SleepTimesCard(env.uid, now, activity.revision, zone)
            }

            // Medicines
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    // With the date: after midnight the same times stand here for the new day.
                    SectionTitle("Medicines today, " + shortDate(todayStart), modifier = Modifier.weight(1f))
                    TextButton(onClick = { env.navigate("medicines") }) { Text(if (meds.isEmpty()) "Add" else "Manage") }
                }
            }
            if (doses.isEmpty()) {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            if (meds.isEmpty()) "Add medicines with their times and you'll get a reminder at each time, with a Taken button."
                            else "No doses due today.",
                            modifier = Modifier.padding(14.dp), style = MaterialTheme.typography.bodyMedium
                        )
                    }
                }
            } else {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(vertical = 6.dp)) {
                            doses.forEach { d ->
                                val mayMark = com.familyhub.app.health.DoseRights.mayChange(d.med[com.familyhub.app.data.remote.PRIVATE_FLAG] == true, access.canEdit("health"))
                                val late = !d.taken && atTime(todayStart, d.hour, d.minute) < System.currentTimeMillis() - 30 * 60_000L
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.fillMaxWidth().clickable(enabled = mayMark) {
                                        scope.launch {
                                            try {
                                                // One shared, idempotent dose operation (same as notifications and SARAH).
                                                val ref = env.repo.docRef(env.familyId, env.uid, "items", d.med) ?: error("This medicine has no saved record.")
                                                val out = com.familyhub.app.health.MedicineDoses.set(ref, d.slot, !d.taken)
                                                if (out == com.familyhub.app.health.MedicineDoses.Outcome.QUEUED_OFFLINE)
                                                    Toast.makeText(context, "Saved on this phone; it syncs when you are online.", Toast.LENGTH_SHORT).show()
                                            } catch (e: kotlinx.coroutines.CancellationException) {
                                                throw e      // the screen closed; the dose is still being saved
                                            } catch (e: Exception) {
                                                Toast.makeText(context, "Could not save: " + (e.message ?: "check the internet"), Toast.LENGTH_SHORT).show()
                                            }
                                        }
                                    }.padding(horizontal = 8.dp)
                                ) {
                                    Checkbox(checked = d.taken, onCheckedChange = null, enabled = mayMark)
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(d.med.str("title"), fontWeight = FontWeight.SemiBold)
                                        val unit = com.familyhub.app.health.MedicineModel.unit(d.med)
                                        val amount = d.row?.qty?.let { com.familyhub.app.health.inventory.Qty.text(it) + " " + unit }.orEmpty()
                                        val food = d.row?.food.orEmpty().ifBlank { d.med.str("food") }
                                        Text(
                                            listOf(timeLabel(d.hour, d.minute), d.med.str("dose").ifBlank { amount }, food, d.med.str("memberName"))
                                                .filter { it.isNotBlank() }.joinToString(" • "),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = if (late && !d.skipped) Color(0xFFFF3B30) else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                                        )
                                        if (d.skipped) Text("Skipped", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f))
                                    }
                                    val supplyLabel = com.familyhub.app.health.MedicineModel.supply(d.med, zone, System.currentTimeMillis()).label
                                    if (supplyLabel != null) {
                                        Text(supplyLabel, color = Color(0xFFFF9500), style = MaterialTheme.typography.labelSmall)
                                    } else if (late && !d.skipped) {
                                        Text("Missed?", color = Color(0xFFFF3B30), style = MaterialTheme.typography.labelSmall)
                                    }
                                    if (!d.taken && !d.skipped && mayMark) {
                                        TextButton(onClick = {
                                            scope.launch {
                                                try {
                                                    val ref = env.repo.docRef(env.familyId, env.uid, "items", d.med) ?: error("This medicine has no saved record.")
                                                    com.familyhub.app.health.MedicineDoses.skip(ref, d.slot)
                                                } catch (e: kotlinx.coroutines.CancellationException) {
                                                    throw e      // the screen closed; the dose is still being saved
                                                } catch (e: Exception) {
                                                    Toast.makeText(context, "Could not save: " + (e.message ?: "check the internet"), Toast.LENGTH_SHORT).show()
                                                }
                                            }
                                        }) { Text("Skip", style = MaterialTheme.typography.labelSmall) }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            val whenNeeded = activeMeds.filter { com.familyhub.app.health.MedicineModel.isAsNeeded(it) }
            if (whenNeeded.isNotEmpty()) item { AsNeededCard(env, whenNeeded, zone) }

            if (expiring.isNotEmpty()) {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth(), onClick = { env.navigate("medicines") }) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Check the pack", fontWeight = FontWeight.SemiBold)
                            expiring.forEach { (title, date, message) ->
                                Column {
                                    Text("$title • expiry $date", style = MaterialTheme.typography.bodyMedium)
                                    Text(message, style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                    }
                }
            }

            if (doseHistory.isNotEmpty()) item { DoseHistoryCard(doseHistory) }

            if (activeMeds.isNotEmpty()) item { MedicinePacksCard(env, activeMeds) }

            // Period
            if (showPeriod) {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth(), onClick = { env.navigate("periods") }) {
                        Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier.size(40.dp).clip(CircleShape).background(Color(0xFFFF2D55).copy(alpha = 0.15f)),
                                contentAlignment = Alignment.Center
                            ) { Icon(Icons.Outlined.WaterDrop, contentDescription = null, tint = Color(0xFFFF2D55)) }
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Period tracker", fontWeight = FontWeight.SemiBold)
                                Text(
                                    if (prediction == null) "Log your last period to see predictions."
                                    else {
                                        val inDays = ((prediction.nextStart - todayStart) / DAY_MS).toInt()
                                        when {
                                            inDays > 1 -> "Next period in $inDays days (${shortDate(prediction.nextStart)})"
                                            inDays == 1 -> "Next period expected tomorrow"
                                            inDays == 0 -> "Period expected today"
                                            else -> "Period is " + com.familyhub.app.ui.common.plural(-inDays, "day") + " late"
                                        }
                                    },
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                            Icon(Icons.Outlined.ChevronRight, contentDescription = null)
                        }
                    }
                }
            }

            // Vitals
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionTitle("Health readings", modifier = Modifier.weight(1f))
                    TextButton(onClick = { env.navigate("vitals") }) { Text("Log") }
                }
            }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        com.familyhub.app.health.HealthMath.bmi(heightCm, env.currentWeight(vitals, HealthConnectSync.latestWeight(context, env.uid), now)?.first)?.let { b ->
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text("Body mass index (BMI): " + com.familyhub.app.health.HealthMath.bmiText(b), fontWeight = FontWeight.SemiBold)
                                Text("A height-to-weight measure, not a diagnosis.", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        BmiHistoryButton(vitals, heightCm, now, zone)
                        if (latestVitals.isEmpty()) {
                            Text("No readings yet. Log weight, blood pressure, sugar and more.", style = MaterialTheme.typography.bodyMedium)
                        }
                        latestVitals.forEach { (kind, r) ->
                            Row {
                                Text(kind, modifier = Modifier.weight(1f))
                                Text(r.str("value"), fontWeight = FontWeight.SemiBold)
                                Text("  " + shortDate(r.lng("dateMillis") ?: 0L), style = MaterialTheme.typography.labelSmall)
                            }
                        }
                        // Plain changes between your own readings (one per day, the latest). No labels, no advice.
                        val trendLines = com.familyhub.app.health.VitalsTrend.series(vitals, System.currentTimeMillis()).mapNotNull { sr ->
                            val w = listOf(sr.w7, sr.w30, sr.w90).firstOrNull { it.count >= 2 && it.change != null } ?: return@mapNotNull null
                            fun f(v: Double) = (if (v > 0) "+" else if (v < 0) "−" else "") + "%.1f".format(kotlin.math.abs(v))
                            val delta = if (w.changeSecond != null) f(w.change!!) + "/" + f(w.changeSecond) else f(w.change!!)
                            val unit = w.last?.unit?.let { " $it" }.orEmpty()
                            sr.kind to "$delta$unit over ${w.days} days (${w.count} days with readings)"
                        }
                        if (trendLines.isNotEmpty()) {
                            Text("Changes between your readings", style = MaterialTheme.typography.labelLarge)
                            trendLines.forEach { (k, t) ->
                                Row {
                                    Text(k, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                                    Text(t, style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                        if (weightSeries.size >= 2) {
                            Text("Weight trend", style = MaterialTheme.typography.labelLarge)
                            com.familyhub.app.ui.money.LineChart(
                                values = weightSeries.map { it.second },
                                labels = weightSeries.map { shortDate(it.first.lng("dateMillis") ?: 0L) }
                            )
                            val change = weightSeries.last().second - weightSeries.first().second
                            Text(
                                (if (change <= 0) "▼ %.1f kg" else "▲ %.1f kg").format(kotlin.math.abs(change)) + " since " +
                                    shortDate(weightSeries.first().first.lng("dateMillis") ?: 0L),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                            )
                        }
                    }
                }
            }

            item { HealthDiaryCard(env, items, zone) }

            // Lab results: each value beside the range printed on its own report. No built-in "normal" ranges and no advice.
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionTitle("Lab results", modifier = Modifier.weight(1f))
                    TextButton(onClick = { env.navigate("health") }) { Text(if (labLines.isEmpty()) "Add" else "Manage") }
                }
            }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (labLines.isEmpty()) {
                            Text("Add a record of type Medical report with the result, unit and range printed on it to compare your results over time.",
                                style = MaterialTheme.typography.bodyMedium)
                        }
                        labLines.take(8).forEach { l ->
                            val labs = com.familyhub.app.health.labs.LabRecords
                            val outside = l.flag == com.familyhub.app.health.labs.LabFlag.LOW || l.flag == com.familyhub.app.health.labs.LabFlag.HIGH
                            Column {
                                Row {
                                    Text(l.latest.test, modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
                                    Text("${l.latest.value.toPlainString()} ${l.latest.unit}", fontWeight = FontWeight.SemiBold)
                                }
                                Text(
                                    listOfNotNull(
                                        l.person.takeIf { it.isNotBlank() },
                                        shortDate(l.latest.on.atTime(12, 0).atZone(zone).toInstant().toEpochMilli()),
                                        labs.range(l.latest)?.let { "report range $it" },
                                        labs.change(l)
                                    ).joinToString(" • "),
                                    style = MaterialTheme.typography.bodySmall
                                )
                                if (outside) Text(com.familyhub.app.health.labs.LabResults.message(l.flag), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                        TextButton(onClick = { readingReport = true }) { Text("Read a report (PDF)") }
                        if (labLines.size > 8) Text("${labLines.size - 8} more in your health records", style = MaterialTheme.typography.labelSmall)
                    }
                }
            }

            item { VisitCard(env, items, zone, now) }
            item { HealthSummaryCard(env, items, zone) }

            // Family health comparison (only what each person chose to share)
            if (healthMembers.size > 1) {
                item { SectionTitle("Family health") }
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row {
                                Text("Member", modifier = Modifier.weight(1.4f), style = MaterialTheme.typography.labelSmall)
                                Text("Blood group", modifier = Modifier.weight(0.7f), style = MaterialTheme.typography.labelSmall)
                                Text("BMI", modifier = Modifier.weight(0.7f), style = MaterialTheme.typography.labelSmall)
                                Text("Steps (week)", modifier = Modifier.weight(1.1f), style = MaterialTheme.typography.labelSmall)
                            }
                            healthMembers.forEach { m ->
                                val h = m.heightCm
                                val w = m.weightKg
                                val bmi = com.familyhub.app.health.HealthMath.bmi(h, w)
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(m.name.substringBefore(' ') + if (m.uid == env.uid) " (you)" else "",
                                        modifier = Modifier.weight(1.4f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(m.bloodGroup.ifBlank { "–" }, modifier = Modifier.weight(0.7f), fontWeight = FontWeight.SemiBold)
                                    Text(
                                        if (bmi == null) "–" else com.familyhub.app.health.HealthMath.bmiText(bmi),
                                        modifier = Modifier.weight(0.7f)
                                    )
                                    Text(m.weeklyStepCount?.takeIf { m.dailyStepDate == today }?.let { fmt.format(it) } ?: "–", modifier = Modifier.weight(1.1f))
                                }
                            }
                            Text(
                                "Each person chooses what to share in My Profile.",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                            )
                        }
                    }
                }
            }

            item { BreakReminderCard(env.uid) }

            // Habits
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionTitle("Daily habits", modifier = Modifier.weight(1f))
                    TextButton(onClick = { env.navigate("habits") }) { Text(if (habits.isEmpty()) "Add" else "Manage") }
                }
            }
            if (habits.isEmpty()) {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Text("Add habits like a morning walk, 8 glasses of water or no sugar, then tick them off each day.",
                            modifier = Modifier.padding(14.dp), style = MaterialTheme.typography.bodyMedium)
                    }
                }
            } else {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(vertical = 6.dp)) {
                            habits.forEach { h ->
                                val days = h.stringList("doneDays")
                                val done = today in days
                                // The family's habits belong to Tasks: with view access they can be seen, not ticked.
                                val mayTick = h[com.familyhub.app.data.remote.PRIVATE_FLAG] == true || access.canEditItem("items", "habit")
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.fillMaxWidth().clickable(enabled = mayTick) {
                                        scope.launch {
                                            try {
                                                env.repo.setFieldScoped(
                                                    env.familyId, env.uid, "items", h, "doneDays",
                                                    if (done) FieldValue.arrayRemove(today) else FieldValue.arrayUnion(today)
                                                )
                                            } catch (e: kotlinx.coroutines.CancellationException) {
                                                throw e      // the screen closed; the tick is still being saved
                                            } catch (e: Exception) {
                                                val refused = (e as? com.google.firebase.firestore.FirebaseFirestoreException)?.code ==
                                                    com.google.firebase.firestore.FirebaseFirestoreException.Code.PERMISSION_DENIED
                                                Toast.makeText(context, if (refused) "You don't have permission to change this habit. Nothing was saved."
                                                    else "Could not save. Check the internet.", Toast.LENGTH_SHORT).show()
                                            }
                                        }
                                    }.padding(horizontal = 8.dp)
                                ) {
                                    Checkbox(checked = done, onCheckedChange = null, enabled = mayTick)
                                    Text(h.str("title"), modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    val streak = habitStreak(days)
                                    if (streak > 0) Text("🔥 $streak", fontWeight = FontWeight.SemiBold)
                                    Spacer(modifier = Modifier.width(8.dp))
                                }
                            }
                        }
                    }
                }
            }

            item {
                Text(
                    "Health, medicine and period entries and health readings are \"Only me\" unless you choose Family. They are never sent to the AI assistant.",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f)
                )
            }
        }
    }
}

@Composable
private fun Metric(value: String, label: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, fontWeight = FontWeight.Bold)
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f))
    }
}


/** Edit a daily goal: type any number or pick a common one. */
@Composable
private fun GoalDialog(
    title: String,
    unit: String,
    /** Null = no goal set yet. */
    value: Int?,
    quick: List<Int>,
    range: IntRange,
    onDismiss: () -> Unit,
    /** For a goal that may also be taken away. */
    onRemove: (() -> Unit)? = null,
    onSave: (Int) -> Unit
) {
    var text by remember { mutableStateOf(value?.toString().orEmpty()) }
    val n = text.toIntOrNull()
    val ok = n != null && n in range
    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                GlassInputField(
                    value = text,
                    onValueChange = { s -> text = s.asciiDigits().filter { it.isDigit() }.take(6) },
                    label = { Text(unit.replaceFirstChar { it.uppercaseChar() }) },
                    singleLine = true,
                    isError = !ok && text.isNotEmpty(),
                    supportingText = { Text("Between ${range.first} and ${range.last}") },
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Number)
                )
                ChoiceChips(quick.map { it.toString() }, text, { s -> text = s })
            }
        },
        confirmButton = { TextButton(onClick = { n?.let(onSave) }, enabled = ok) { Text("Save") } },
        dismissButton = {
            if (onRemove != null && value != null) TextButton(onClick = onRemove) { Text("Remove goal") }
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
