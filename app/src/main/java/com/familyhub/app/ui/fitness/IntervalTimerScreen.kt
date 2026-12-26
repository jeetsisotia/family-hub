package com.familyhub.app.ui.fitness

import android.media.AudioManager
import android.media.ToneGenerator
import android.os.SystemClock
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.fitness.IntervalPlan
import com.familyhub.app.fitness.IntervalTimer
import com.familyhub.app.fitness.IntervalTimer.Phase
import com.familyhub.app.fitness.RunClock
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ChoiceChips
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.common.asciiDigits
import com.familyhub.app.ui.modules.noonToday
import com.familyhub.app.ui.tools.ToolMath
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** HIIT and Tabata timer. It runs only while it is on the screen: leaving the app pauses it. Nothing is stored unless the person saves it. */
@Composable
internal fun IntervalTimerScreen(env: AppEnv, onClose: () -> Unit) {
    val ctx = LocalContext.current
    var work by rememberSaveable { mutableStateOf("20") }
    var rest by rememberSaveable { mutableStateOf("10") }
    var rounds by rememberSaveable { mutableStateOf("8") }
    // 0 = not started; also the id of the saved workout, so saving twice writes one record.
    var session by rememberSaveable { mutableLongStateOf(0L) }
    var since by rememberSaveable { mutableStateOf<Long?>(null) }
    var banked by rememberSaveable { mutableLongStateOf(0L) }
    var now by remember { mutableLongStateOf(SystemClock.elapsedRealtime()) }
    var leaving by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }

    fun clock() = RunClock(since, banked)
    fun set(c: RunClock) { since = c.since; banked = c.banked; now = SystemClock.elapsedRealtime() }
    val plan = IntervalTimer.plan(work, rest, rounds)
    val state = if (session == 0L || plan == null) null else IntervalTimer.at(plan, clock().elapsed(now))
    val done = state?.phase == Phase.DONE

    // Also asked after the last round: a finished workout that was not saved would be gone.
    fun close() { if (saving) return; if (state != null) { set(clock().pause(SystemClock.elapsedRealtime())); leaving = true } else onClose() }
    BackHandler { close() }

    if (session != 0L && plan != null) {
        val tones = remember { Tones() }
        DisposableEffect(Unit) { onDispose { tones.release() } }
        LaunchedEffect(session, since) {
            if (since == null) return@LaunchedEffect
            var before = IntervalTimer.at(plan, clock().elapsed(SystemClock.elapsedRealtime()))
            // The first sound of a session is the countdown; nothing sounds on resume.
            while (before.phase != Phase.DONE) {
                delay(100)
                now = SystemClock.elapsedRealtime()
                val next = IntervalTimer.at(plan, clock().elapsed(now))
                IntervalTimer.cue(before, next)?.let(tones::play)
                before = next
            }
            set(clock().pause(SystemClock.elapsedRealtime()))
        }
        OnlyWhileVisible(running = since != null) { set(clock().pause(SystemClock.elapsedRealtime())) }
    }

    fun save(p: IntervalPlan) {
        val elapsed = clock().elapsed(SystemClock.elapsedRealtime())
        val minutes = IntervalTimer.minutes(p, elapsed) ?: return
        val data = mapOf(
            "type" to "workout", "activity" to "Gym", "minutes" to minutes.toDouble(), "minutesText" to "$minutes min",
            "dateMillis" to noonToday(), "memberName" to env.profile.name, "notes" to IntervalTimer.note(p, elapsed),
            "createdAt" to System.currentTimeMillis(), "createdByUid" to env.uid
        )
        saving = true
        env.scope.launch {
            try {
                env.repo.saveScoped(env.familyId, env.uid, "items", mapOf("id" to "hiit_$session", "_private" to true), data, private = true)
                Toast.makeText(ctx, "Workout saved", Toast.LENGTH_SHORT).show(); onClose()
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { Toast.makeText(ctx, "Not saved: ${e.message}", Toast.LENGTH_LONG).show() }
            finally { saving = false }
        }
    }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Interval timer", { close() })
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (state == null || plan == null) {
                val chosen = IntervalTimer.PRESETS.firstOrNull { it.plan == plan }?.name.orEmpty()
                ChoiceChips(IntervalTimer.PRESETS.map { it.name }, chosen, { name ->
                    IntervalTimer.PRESETS.firstOrNull { it.name == name }?.plan?.let { work = "${it.work}"; rest = "${it.rest}"; rounds = "${it.rounds}" }
                })
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NumberBox("Work, s", work, Modifier.weight(1f)) { work = it }
                    NumberBox("Rest, s", rest, Modifier.weight(1f)) { rest = it }
                    NumberBox("Rounds", rounds, Modifier.weight(1f)) { rounds = it }
                }
                val problem = IntervalTimer.problem(work, rest, rounds)
                Text(problem ?: ("Takes " + ToolMath.clock(plan!!.seconds * 1000L) + ", after ${IntervalTimer.READY_SECONDS} seconds to get ready"),
                    color = if (problem != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface)
                Button(enabled = problem == null, modifier = Modifier.fillMaxWidth(), onClick = {
                    session = System.currentTimeMillis(); set(RunClock().start(SystemClock.elapsedRealtime()))
                }) { Text("Start") }
                Text("Keep this page open: the timer pauses when you leave the app. Stop if you feel unwell.", style = MaterialTheme.typography.bodySmall)
            } else {
                val paused = since == null && !done
                val title = when (state.phase) { Phase.READY -> "Get ready"; Phase.WORK -> "Work"; Phase.REST -> "Rest"; Phase.DONE -> "Done" }
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        // Read out when the phase changes, not every second.
                        Text(if (paused) "$title (paused)" else title, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold,
                            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite; contentDescription = "$title, round ${state.round} of ${plan.rounds}" + if (paused) ", paused" else "" })
                        if (!done) Text(ToolMath.clock(state.left * 1000L), style = MaterialTheme.typography.displayLarge, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
                            modifier = Modifier.semantics { contentDescription = "${state.left} seconds left" })
                        Text(if (done) (if (plan.rounds == 1) "1 round" else "All ${plan.rounds} rounds") else "Round ${state.round} of ${plan.rounds}", modifier = if (done) Modifier else Modifier.clearAndSetSemantics { })
                    }
                }
                if (!done) Button(modifier = Modifier.fillMaxWidth(), onClick = {
                    val t = SystemClock.elapsedRealtime(); set(if (since != null) clock().pause(t) else clock().start(t))
                }) { Text(if (paused) "Resume" else "Pause") }
                if (since == null && state.finished > 0) Button(enabled = !saving, modifier = Modifier.fillMaxWidth(), onClick = { save(plan) }) {
                    Text(if (done) "Save to my workouts" else "Finish here and save")
                }
                if (since == null) OutlinedButton(enabled = !saving, modifier = Modifier.fillMaxWidth(), onClick = { session = 0L; set(RunClock()) }) { Text("Start again") }
            }
        }
    }
    if (leaving) GlassDialog(
        onDismissRequest = { leaving = false },
        title = { Text("Leave the timer?") },
        text = { Text("The rounds so far are not saved.") },
        confirmButton = { TextButton(onClick = { leaving = false; onClose() }) { Text("Leave") } },
        dismissButton = { TextButton(onClick = { leaving = false }) { Text("Stay") } }
    )
}

/** Keeps the screen on while a timer runs; leaving the app or locking the phone pauses it. Turning the phone does not. */
@Composable
internal fun OnlyWhileVisible(running: Boolean, pause: () -> Unit) {
    val view = LocalView.current
    val ctx = LocalContext.current
    val onStop by rememberUpdatedState(pause)
    DisposableEffect(running) { view.keepScreenOn = running; onDispose { view.keepScreenOn = false } }
    val owner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, e ->
            if (e == Lifecycle.Event.ON_STOP && (ctx as? android.app.Activity)?.isChangingConfigurations != true) onStop()
        }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
}

@Composable
private fun NumberBox(label: String, value: String, modifier: Modifier, onChange: (String) -> Unit) =
    OutlinedTextField(value, { t -> onChange(t.asciiDigits().filter { it in '0'..'9' }.take(3)) }, modifier, label = { Text(label) }, singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))

/** Short tones at the phone's notification volume. One generator is kept while the timer is open and given back afterwards; a phone without one stays silent. */
private class Tones {
    private val generator = runCatching { ToneGenerator(AudioManager.STREAM_NOTIFICATION, 90) }.getOrNull()
    fun play(cue: IntervalTimer.Cue) {
        val (tone, ms) = when (cue) {
            IntervalTimer.Cue.COUNT -> ToneGenerator.TONE_PROP_BEEP to 120
            IntervalTimer.Cue.WORK -> ToneGenerator.TONE_PROP_BEEP2 to 600
            IntervalTimer.Cue.REST -> ToneGenerator.TONE_PROP_ACK to 400
            IntervalTimer.Cue.DONE -> ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD to 900
        }
        runCatching { generator?.startTone(tone, ms) }
    }
    fun release() { runCatching { generator?.release() } }
}
