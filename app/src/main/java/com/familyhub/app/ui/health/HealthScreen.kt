package com.familyhub.app.ui.health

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
import androidx.compose.foundation.lazy.LazyRow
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.tileBrush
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
import com.familyhub.app.ui.money.BarChart
import com.familyhub.app.ui.money.HBar
import com.familyhub.app.ui.money.ProgressRing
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
private data class Dose(val med: Rec, val hour: Int, val minute: Int, val slot: String, val taken: Boolean)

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
    val items = env.data["items"].orEmpty()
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
    var inBar by remember(env.uid) { mutableStateOf(StepTracker.showInBar(context)) }
    var editSteps by remember(env.uid) { mutableStateOf(false) }
    var editWater by remember(env.uid) { mutableStateOf(false) }
    var hcStatus by remember { mutableStateOf(HealthConnectSync.status(context)) }
    var hcLinked by remember(env.uid) { mutableStateOf(false) }
    var hcToday by remember(env.uid, today, zone) { mutableStateOf<Long?>(null) }
    var hcBusy by remember(env.uid, today, zone) { mutableStateOf(false) }
    var hcMissing by remember(env.uid) { mutableStateOf(false) }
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
                hcMissing = missing
                if (linked) StepService.sync(context)
                com.familyhub.app.health.HealthNotification.refresh(context)
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            hcToday = null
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
    if (editWater) {
        GoalDialog(
            title = "Daily water goal", unit = "glasses", value = waterGoal, quick = listOf(6, 8, 10, 12), range = 1..20,
            onDismiss = { editWater = false },
            onSave = { g -> StepTracker.setWaterGoal(context, g); waterGoal = g; editWater = false; com.familyhub.app.health.HealthNotification.refresh(context) }
        )
    }
    val week = remember(env.uid, today, zone, activity.revision) { StepTracker.lastDays(context, 7, now, env.uid) }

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

    // Body numbers from the profile, for distance, calories and BMI.
    val heightCm = (env.userDoc["heightCm"] as? Number)?.toDouble()
    val weightKg = (env.userDoc["weightKg"] as? Number)?.toDouble()
    val strideM = (heightCm ?: 165.0) * 0.415 / 100.0
    val km = steps?.let { it * strideM / 1000.0 }
    val kcal = steps?.let { it * 0.04 * ((weightKg ?: 65.0) / 65.0) }

    // Medicines due today, for anyone in the family whose medicine you can see.
    val meds = items.filter { it.str("type") == "medicine" }
    val todayStart = startOfDay(now)
    val doses = meds.flatMap { m ->
        val start = m.lng("startMillis")?.let { startOfDay(it) }
        val end = m.lng("endMillis")?.let { startOfDay(it) }
        if ((start != null && todayStart < start) || (end != null && todayStart > end)) return@flatMap emptyList<Dose>()
        val taken = m["taken"] as? Map<*, *>
        parseTimes(m.str("times")).map { (h, mi) ->
            val slot = today + "_" + "%02d%02d".format(h, mi)
            Dose(m, h, mi, slot, taken?.get(slot) == true)
        }
    }.sortedBy { it.hour * 60 + it.minute }

    val periods = items.filter { it.str("type") == "period" && it["_private"] == true }
    val prediction = PeriodMath.predict(periods, now)
    val showPeriod = periods.isNotEmpty() || env.userDoc["gender"] == "Female"

    val vitals = env.personalMeasurements().filter { it.str("type") == "vital" }.sortedByDescending { it.lng("dateMillis") ?: 0L }
    val latestVitals = vitals.groupBy { it.str("kind") }.mapValues { it.value.first() }.toList().take(6)
    val weightSeries = vitals.filter { it.str("kind").startsWith("Weight") }
        .mapNotNull { r -> r.str("value").replace(",", ".").filter { it.isDigit() || it == '.' }.toDoubleOrNull()?.let { r to it } }
        .take(10).reversed()

    val habits = items.filter { it.str("type") == "habit" }
    val weekAgo = todayStart - 6 * DAY_MS
    val workouts = items.filter { it.str("type") == "workout" && (it.lng("dateMillis") ?: 0L) >= weekAgo }
    val activeMinutes = workouts.sumOf { (it.num("minutes") ?: 0.0) }.toInt()
    val healthMembers = env.members.filter {
        it.status == "ACTIVE" && (it.bloodGroup.isNotBlank() || (it.heightCm != null && it.weightKg != null) || (it.dailyStepDate == today && it.weeklyStepCount != null))
    }
    val board = env.members.filter { it.status == "ACTIVE" && it.dailyStepDate == today && (it.dailyStepCount ?: 0L) > 0 }
        .sortedByDescending { it.dailyStepCount ?: 0L }

    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Health & Fitness", onBack = if (showBack) env.onBack else null)
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            // Today at a glance: rings, sleep, heart, weight and BMI, then trends.
            item { HealthToday(env, steps, goal, now, activity.revision) }
            if (hcLinked && hcMissing) {
                item {
                    OutlinedButton(onClick = {
                        openHealthPermissions()
                    }, modifier = Modifier.fillMaxWidth()) { Text("Also read sleep, heart rate, weight and workouts") }
                }
            }
            item { HealthTrends(env.uid, goal, now, activity.revision) }
            // Everything health-related in one place.
            item {
                com.familyhub.app.ui.hub.HubTiles(com.familyhub.app.ui.hub.Hubs.health.items, env.navigate)
            }
            // Steps
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        if (!supported && steps == null) {
                            Text("This phone has no step sensor, so steps cannot be counted here.", style = MaterialTheme.typography.bodyMedium)
                        } else {
                            ProgressRing(fraction = (steps ?: 0).toFloat() / goal.coerceAtLeast(1)) {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    modifier = Modifier.clip(CircleShape).clickable { editSteps = true }.padding(8.dp)
                                ) {
                                    Icon(Icons.Outlined.DirectionsWalk, contentDescription = null, tint = Color(0xFF34C759))
                                    Text(steps?.let { fmt.format(it) } ?: "—", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                                    Text("of ${fmt.format(goal)} ✎", style = MaterialTheme.typography.labelSmall)
                                }
                            }
                            Spacer(modifier = Modifier.height(10.dp))
                            Row(horizontalArrangement = Arrangement.SpaceEvenly, modifier = Modifier.fillMaxWidth()) {
                                Metric(km?.let { "≈ %.1f km".format(it) } ?: "—", "Distance (est.)")
                                Metric(kcal?.let { "≈ %.0f".format(it) } ?: "—", "kcal (est.)")
                                Metric(fmt.format(week.sumOf { it.second }), "This week")
                            }
                            if (supported && !enabled) {
                                Spacer(modifier = Modifier.height(10.dp))
                                Button(onClick = { turnOnSteps() }) { Text("Turn on step counting") }
                                Text(
                                    "Uses the phone's own step sensor. A small notification shows while counting.",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                                    modifier = Modifier.padding(top = 4.dp)
                                )
                            }
                        }
                    }
                }
            }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Sync, contentDescription = null, tint = Color(0xFF34C759))
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Google Fit and watches", fontWeight = FontWeight.SemiBold)
                            Text(
                                when {
                                    hcStatus != androidx.health.connect.client.HealthConnectClient.SDK_AVAILABLE ->
                                        "Install Health Connect to bring in steps from Google Fit, your watch or other apps."
                                    hcOtherAccount -> "Health Connect on this device is linked to another account."
                                    hcLinked -> "Synced through Health Connect" + (hcToday?.let { " • ${fmt.format(it)} steps today" } ?: "")
                                    else -> "Connect Health Connect to bring in steps from Google Fit and other apps. Daily step totals sync privately to your account."
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f)
                            )
                        }
                        when {
                            hcBusy -> CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                            hcStatus != androidx.health.connect.client.HealthConnectClient.SDK_AVAILABLE -> TextButton(onClick = {
                                try {
                                    context.startActivity(com.familyhub.app.health.HealthConnectSync.installIntent())
                                } catch (e: Exception) {
                                    Toast.makeText(context, "Play Store is not available on this phone.", Toast.LENGTH_SHORT).show()
                                }
                                hcStatus = com.familyhub.app.health.HealthConnectSync.status(context)
                            }) { Text("Install") }
                            hcOtherAccount -> Unit
                            hcLinked -> TextButton(onClick = { hcSync() }, enabled = !hcBusy) { Text("Sync") }
                            else -> TextButton(onClick = {
                                openHealthPermissions()
                            }) { Text("Connect") }
                        }
                    }
                }
            }
            if (supported || hcLinked) {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Last 7 days", style = MaterialTheme.typography.labelLarge)
                            BarChart(
                                labels = week.map { shortDate(it.first).take(2) },
                                values = week.map { it.second.toDouble() },
                                selected = week.size - 1,
                                color = Color(0xFF34C759),
                                goal = goal.toDouble()
                            )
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
                item { SectionTitle("Family steps today") }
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
                    SectionTitle("Workouts this week", modifier = Modifier.weight(1f))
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
                                progress = { (activeMinutes / 150f).coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                                color = Color(0xFFFF9500)
                            )
                            Text(
                                "WHO suggests at least 150 minutes of activity a week.",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                                modifier = Modifier.padding(top = 4.dp)
                            )
                        }
                    }
                }
            }

            // Water
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.WaterDrop, contentDescription = null, tint = Color(0xFF0A84FF))
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                "Water: $water of $waterGoal glasses ✎", fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.clickable { editWater = true }
                            )
                            LinearProgressIndicator(
                                progress = { (water / waterGoal.toFloat()).coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                                color = Color(0xFF0A84FF)
                            )
                            if (waterPending) Text("Waiting to sync", style = MaterialTheme.typography.labelSmall)
                        }
                        IconButton(onClick = {
                            StepTracker.addWater(context, -1)
                            com.familyhub.app.health.HealthNotification.refresh(context)
                        }) {
                            Icon(Icons.Outlined.Remove, contentDescription = "One glass less")
                        }
                        FilledIconButton(onClick = {
                            StepTracker.addWater(context, 1)
                            com.familyhub.app.health.HealthNotification.refresh(context)
                        }) {
                            Icon(Icons.Outlined.Add, contentDescription = "One more glass")
                        }
                    }
                }
            }

            // Medicines
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionTitle("Medicines today", modifier = Modifier.weight(1f))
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
                                val late = !d.taken && atTime(todayStart, d.hour, d.minute) < System.currentTimeMillis() - 30 * 60_000L
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.fillMaxWidth().clickable {
                                        scope.launch {
                                            try {
                                                env.repo.setFieldScoped(env.familyId, env.uid, "items", d.med, "taken.${d.slot}", !d.taken)
                                                val stock = d.med.num("stock")
                                                if (stock != null) {
                                                    env.repo.setFieldScoped(env.familyId, env.uid, "items", d.med, "stock",
                                                        FieldValue.increment(if (d.taken) 1 else -1))
                                                }
                                            } catch (e: Exception) {
                                                Toast.makeText(context, "Could not save. Check the internet.", Toast.LENGTH_SHORT).show()
                                            }
                                        }
                                    }.padding(horizontal = 8.dp)
                                ) {
                                    Checkbox(checked = d.taken, onCheckedChange = null)
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(d.med.str("title"), fontWeight = FontWeight.SemiBold)
                                        Text(
                                            listOf(timeLabel(d.hour, d.minute), d.med.str("dose"), d.med.str("food"), d.med.str("memberName"))
                                                .filter { it.isNotBlank() }.joinToString(" • "),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = if (late) Color(0xFFFF3B30) else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                                        )
                                    }
                                    val stock = d.med.num("stock")
                                    if (stock != null && stock <= 5) {
                                        Text("${stock.toInt()} left", color = Color(0xFFFF9500), style = MaterialTheme.typography.labelSmall)
                                    } else if (late) {
                                        Text("Missed?", color = Color(0xFFFF3B30), style = MaterialTheme.typography.labelSmall)
                                    }
                                }
                            }
                        }
                    }
                }
            }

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
                    SectionTitle("Vitals", modifier = Modifier.weight(1f))
                    TextButton(onClick = { env.navigate("vitals") }) { Text("Log") }
                }
            }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (heightCm != null && weightKg != null && heightCm > 50) {
                            val bmi = weightKg / ((heightCm / 100) * (heightCm / 100))
                            val label = when {
                                bmi < 18.5 -> "underweight"
                                bmi < 23 -> "healthy for Asian adults"
                                bmi < 25 -> "overweight range for Asian adults"
                                else -> "obese range for Asian adults"
                            }
                            Text("BMI %.1f — %s".format(bmi, label), fontWeight = FontWeight.SemiBold)
                        }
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

            // Family health comparison (only what each person chose to share)
            if (healthMembers.size > 1) {
                item { SectionTitle("Family health") }
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row {
                                Text("Member", modifier = Modifier.weight(1.4f), style = MaterialTheme.typography.labelSmall)
                                Text("Blood", modifier = Modifier.weight(0.7f), style = MaterialTheme.typography.labelSmall)
                                Text("BMI", modifier = Modifier.weight(0.7f), style = MaterialTheme.typography.labelSmall)
                                Text("Steps (week)", modifier = Modifier.weight(1.1f), style = MaterialTheme.typography.labelSmall)
                            }
                            healthMembers.forEach { m ->
                                val h = m.heightCm
                                val w = m.weightKg
                                val bmi = if (h != null && w != null && h > 50) w / ((h / 100) * (h / 100)) else null
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(m.name.substringBefore(' ') + if (m.uid == env.uid) " (you)" else "",
                                        modifier = Modifier.weight(1.4f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(m.bloodGroup.ifBlank { "–" }, modifier = Modifier.weight(0.7f), fontWeight = FontWeight.SemiBold)
                                    Text(
                                        bmi?.let { "%.1f".format(it) } ?: "–",
                                        modifier = Modifier.weight(0.7f),
                                        color = when {
                                            bmi == null -> MaterialTheme.colorScheme.onSurface
                                            bmi < 18.5 || bmi >= 25 -> Color(0xFFFF3B30)
                                            bmi >= 23 -> Color(0xFFFF9500)
                                            else -> Color(0xFF34C759)
                                        }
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
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.fillMaxWidth().clickable {
                                        scope.launch {
                                            try {
                                                env.repo.setFieldScoped(
                                                    env.familyId, env.uid, "items", h, "doneDays",
                                                    if (done) FieldValue.arrayRemove(today) else FieldValue.arrayUnion(today)
                                                )
                                            } catch (e: Exception) {
                                                Toast.makeText(context, "Could not save. Check the internet.", Toast.LENGTH_SHORT).show()
                                            }
                                        }
                                    }.padding(horizontal = 8.dp)
                                ) {
                                    Checkbox(checked = done, onCheckedChange = null)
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

            // Shortcuts
            item { SectionTitle("More") }
            item {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    val links: List<Triple<String, String, ImageVector>> = listOf(
                        Triple("medicines", "Medicines", Icons.Outlined.Medication),
                        Triple("reminders", "Reminders", Icons.Outlined.Alarm),
                        Triple("vitals", "Vitals", Icons.Outlined.MonitorHeart),
                        Triple("workouts", "Workouts", Icons.Outlined.FitnessCenter),
                        Triple("habits", "Habits", Icons.Outlined.SelfImprovement),
                        Triple("periods", "Periods", Icons.Outlined.WaterDrop),
                        Triple("health", "Records", Icons.Outlined.MedicalServices),
                        Triple("emergency", "Emergency", Icons.Outlined.LocalHospital)
                    )
                    items(links) { (route, label, icon) ->
                        val i = links.indexOfFirst { it.first == route }
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier.width(72.dp).clickable { env.navigate(route) }
                        ) {
                            Box(
                                modifier = Modifier.size(52.dp).clip(RoundedCornerShape(14.dp)).background(tileBrush(i + 2)),
                                contentAlignment = Alignment.Center
                            ) { Icon(icon, contentDescription = null, tint = Color.White) }
                            Text(label, style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(top = 4.dp), maxLines = 1)
                        }
                    }
                }
            }
            item {
                Text(
                    "Health, medicine, period and vitals entries are \"Only me\" unless you choose Family. They are never sent to the AI assistant.",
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
    value: Int,
    quick: List<Int>,
    range: IntRange,
    onDismiss: () -> Unit,
    onSave: (Int) -> Unit
) {
    var text by remember { mutableStateOf(value.toString()) }
    val n = text.toIntOrNull()
    val ok = n != null && n in range
    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                GlassInputField(
                    value = text,
                    onValueChange = { s -> text = s.filter { it.isDigit() }.take(6) },
                    label = { Text(unit.replaceFirstChar { it.uppercaseChar() }) },
                    singleLine = true,
                    isError = !ok,
                    supportingText = { Text("Between ${range.first} and ${range.last}") },
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Number)
                )
                ChoiceChips(quick.map { it.toString() }, text, { s -> text = s })
            }
        },
        confirmButton = { TextButton(onClick = { n?.let(onSave) }, enabled = ok) { Text("Save") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
