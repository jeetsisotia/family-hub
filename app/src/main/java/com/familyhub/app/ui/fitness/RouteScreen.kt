package com.familyhub.app.ui.fitness

import android.Manifest
import android.os.Build
import android.os.SystemClock
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.fitness.RouteKind
import com.familyhub.app.fitness.RouteRecorder
import com.familyhub.app.fitness.RouteRecording
import com.familyhub.app.fitness.RouteStore
import com.familyhub.app.fitness.RouteTrack
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ChoiceChips
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.modules.noonToday
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneId

private val KINDS = listOf("Walk" to RouteKind.WALK, "Run" to RouteKind.RUN, "Ride" to RouteKind.RIDE)

/** Records a walk, run or ride with the phone's GPS. It goes on with the screen off; leaving the page does not stop it. */
@Composable
internal fun RouteScreen(env: AppEnv, onClose: () -> Unit) {
    val ctx = LocalContext.current
    var kind by rememberSaveable { mutableStateOf("Walk") }
    var problem by rememberSaveable { mutableStateOf<String?>(null) }
    var deleting by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var now by remember { mutableLongStateOf(SystemClock.elapsedRealtime()) }
    LaunchedEffect(env.uid) { RouteRecorder.load(ctx, env.uid) }
    val recording by RouteRecorder.state.collectAsState()
    val r = recording?.takeIf { it.uid == env.uid }
    val running = r?.clock?.running == true
    LaunchedEffect(running) { now = SystemClock.elapsedRealtime(); while (running) { delay(500); now = SystemClock.elapsedRealtime() } }
    var opened by rememberSaveable { mutableStateOf<Long?>(null) }
    BackHandler { if (opened != null) opened = null else onClose() }
    opened?.let { id -> RouteView(env.uid, id) { opened = null }; return }

    fun begin() {
        problem = if (!RouteRecorder.precise(ctx)) "Recording needs the precise location. You can allow it in the phone's Settings → Apps → Sarah AI → Permissions → Location."
        else if (!RouteRecorder.start(ctx, env.uid, KINDS.first { it.first == kind }.second)) "Android did not allow the recording to start. Open the app and try again." else null
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { begin() }
    fun startOrAsk() {
        if (!RouteRecorder.hasGps(ctx)) problem = "This device has no GPS receiver, so it cannot measure a way."
        else if (RouteRecorder.precise(ctx)) begin()
        else ask.launch((listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION) +
            if (Build.VERSION.SDK_INT >= 33) listOf(Manifest.permission.POST_NOTIFICATIONS) else emptyList()).toTypedArray())
    }

    fun save(r: RouteRecording) {
        val time = r.clock.banked
        val minutes = ((time + 30_000) / 60_000).coerceAtLeast(1L).toInt()
        val zone = ZoneId.systemDefault()
        val data = mapOf(
            "type" to "workout", "activity" to r.track.kind.stored, "minutes" to minutes.toDouble(), "minutesText" to "$minutes min",
            // The day it began, also when it is saved after midnight.
            "dateMillis" to (runCatching { Instant.ofEpochMilli(r.id).atZone(zone).toLocalDate().atTime(12, 0).atZone(zone).toInstant().toEpochMilli() }.getOrNull() ?: noonToday()),
            "memberName" to env.profile.name, "notes" to r.track.note(time), "createdAt" to System.currentTimeMillis(), "createdByUid" to env.uid
        )
        saving = true
        RouteRecorder.saving(ctx, r)
        env.scope.launch {
            try {
                env.repo.saveScoped(env.familyId, env.uid, "items", mapOf("id" to "route_${r.id}", "_private" to true), data, private = true)
                val done = RouteRecorder.saved(ctx, r)
                // Deleted meanwhile, or saved again: this answer is no news.
                val goesOn = RouteRecorder.state.value?.let { it.uid == r.uid && it.id == r.id } == true
                if (done || goesOn && RouteRecorder.newest(r)) Toast.makeText(ctx, if (done) "Workout saved" else "Workout saved up to your pause", Toast.LENGTH_SHORT).show()
                if (done) onClose()
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { Toast.makeText(ctx, "Not saved: ${e.message}", Toast.LENGTH_LONG).show() }
            finally { saving = false }
        }
    }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Walk, run or ride", { onClose() })
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (r == null) {
                ChoiceChips(KINDS.map { it.first }, kind, { kind = it })
                Button(modifier = Modifier.fillMaxWidth(), onClick = { startOrAsk() }) { Text("Start") }
                Text("The phone's GPS measures the distance, also with the screen off. That uses more battery. A notification stays while it records.", style = MaterialTheme.typography.bodySmall)
                Text("The distance and times are saved in your own workouts. Metres up and down are shown only if this phone has an air pressure sensor. Stop if you feel unwell.", style = MaterialTheme.typography.bodySmall)
                if (RouteStore.ALLOWED) KeptRoutes(env.uid) { opened = it }
                else Text("Only the distance and times are kept, not where you were.", style = MaterialTheme.typography.bodySmall)
            } else {
                val time = r.clock.elapsed(now)
                val waiting = running && r.track.lastFixAt.let { it == null || now - it > RouteTrack.GAP_MS }
                val name = KINDS.first { it.second == r.track.kind }.first
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(if (running) name else "$name (paused)", style = MaterialTheme.typography.titleLarge)
                        Text(RouteTrack.km(r.track.meters), style = MaterialTheme.typography.displayMedium, fontWeight = FontWeight.Bold)
                        Text(RouteTrack.clock(time), style = MaterialTheme.typography.headlineMedium, modifier = Modifier.clearAndSetSemantics { contentDescription = "Time " + RouteTrack.clock(time) })
                        r.track.paceText(time)?.let { Text("Average $it") }
                        r.track.climb?.let { Text(it.text) }
                    }
                }
                if (running && r.gpsOff) Text("Location is switched off on this phone. The distance does not count until you switch it on.", color = MaterialTheme.colorScheme.error)
                else if (waiting) Text("Waiting for the GPS. Outdoors it usually takes less than a minute; the way until then is not counted.")
                if (!running && r.stopped) Text("The phone stopped this recording by itself, for example to save battery. What came after that is not counted. You can go on, or save what is there.", color = MaterialTheme.colorScheme.error)
                if (r.routeLost) Text("Part of the route could not be kept on this phone. The distance and time are not affected.", color = MaterialTheme.colorScheme.error)
                else if (r.keep) Text("The route is kept on this phone only.", style = MaterialTheme.typography.bodySmall)
                if (r.track.splits.isNotEmpty()) GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text("Each kilometre", fontWeight = FontWeight.Bold)
                        r.track.splits.forEachIndexed { i, t -> Text("${i + 1} km: " + RouteTrack.clock(t - (if (i == 0) 0L else r.track.splits[i - 1]))) }
                    }
                }
                Button(modifier = Modifier.fillMaxWidth(), enabled = !saving, onClick = { if (running) RouteRecorder.pause(ctx) else startOrAsk() }) { Text(if (running) "Pause" else "Go on") }
                if (!running) {
                    Button(modifier = Modifier.fillMaxWidth(), enabled = !saving, onClick = { save(r) }) { Text("Finish and save") }
                    OutlinedButton(modifier = Modifier.fillMaxWidth(), enabled = !saving, onClick = { deleting = true }) { Text("Delete this recording") }
                }
                if (saving) {
                    var slow by remember { mutableStateOf(false) }
                    LaunchedEffect(Unit) { delay(5_000); slow = true }
                    if (slow) Text("No answer yet, perhaps there is no connection. The recording stays on this phone until the workout is saved. You can leave this page.")
                }
                if (r.track.lostMs >= 60_000) Text("No GPS for ${r.track.lostMs / 60_000} min; that part is not in the distance.", style = MaterialTheme.typography.bodySmall)
            }
            problem?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
    }
    // Taken out of the log too, if a save has been started. The phone sends both in this order, so a save still waiting cannot bring it back.
    fun delete() {
        val logged = r?.takeIf { RouteRecorder.inLog(ctx, it) }
        if (!RouteRecorder.delete(ctx, env.uid)) { problem = "The route could not be deleted. Try again."; return }
        if (logged != null) env.scope.launch {
            try { env.repo.deleteScoped(env.familyId, env.uid, "items", mapOf("id" to "route_${logged.id}", "_private" to true), keep = false) }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { Toast.makeText(ctx, "It is still in your workouts: ${e.message}", Toast.LENGTH_LONG).show() }
        }
    }
    if (deleting) GlassDialog(
        onDismissRequest = { deleting = false },
        title = { Text("Delete this recording?") },
        text = { Text((if (r?.keep == true) "The distance, time and route are deleted." else "The distance and time are deleted.") + if (r != null && RouteRecorder.inLog(ctx, r)) " It is also taken out of your workouts." else "") },
        confirmButton = { TextButton(onClick = { deleting = false; delete() }) { Text("Delete") } },
        dismissButton = { TextButton(onClick = { deleting = false }) { Text("Keep") } }
    )
}
