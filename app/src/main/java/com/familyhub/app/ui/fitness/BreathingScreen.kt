package com.familyhub.app.ui.fitness

import android.os.SystemClock
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.fitness.Breathing
import com.familyhub.app.fitness.RunClock
import com.familyhub.app.ui.common.ChoiceChips
import com.familyhub.app.ui.common.ScreenTopBar
import kotlinx.coroutines.delay

/** A silent breathing pace. Nothing is measured or stored; leaving the app pauses it. */
@Composable
internal fun BreathingScreen(onClose: () -> Unit) {
    var name by rememberSaveable { mutableStateOf(Breathing.PATTERNS.first().name) }
    var minutes by rememberSaveable { mutableIntStateOf(Breathing.MINUTES.first()) }
    var started by rememberSaveable { mutableStateOf(false) }
    var since by rememberSaveable { mutableStateOf<Long?>(null) }
    var banked by rememberSaveable { mutableLongStateOf(0L) }
    var now by remember { mutableLongStateOf(SystemClock.elapsedRealtime()) }
    val pattern = Breathing.PATTERNS.firstOrNull { it.name == name } ?: Breathing.PATTERNS.first()
    val breaths = Breathing.breaths(pattern, minutes)

    fun clock() = RunClock(since, banked)
    fun set(c: RunClock) { since = c.since; banked = c.banked; now = SystemClock.elapsedRealtime() }
    val state = if (started) Breathing.at(pattern, breaths, clock().elapsed(now)) else null

    BackHandler { if (started) { started = false; set(RunClock()) } else onClose() }
    LaunchedEffect(started, since) {
        while (started && since != null) {
            now = SystemClock.elapsedRealtime()
            if (Breathing.at(pattern, breaths, clock().elapsed(now)).step == null) set(clock().pause(now))
            delay(50)
        }
    }
    if (started) OnlyWhileVisible(running = since != null) { set(clock().pause(SystemClock.elapsedRealtime())) }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Guided breathing", { if (started) { started = false; set(RunClock()) } else onClose() })
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            if (state == null) {
                ChoiceChips(Breathing.PATTERNS.map { it.name }, name, { if (it.isNotEmpty()) name = it })
                Text(pattern.about.replaceFirstChar { it.uppercaseChar() })
                ChoiceChips(Breathing.MINUTES.map { "$it min" }, "$minutes min", { v -> Breathing.MINUTES.firstOrNull { "$it min" == v }?.let { minutes = it } })
                Button(modifier = Modifier.fillMaxWidth(), onClick = { set(RunClock().start(SystemClock.elapsedRealtime())); started = true }) { Text("Start") }
                Text("A pace to follow, nothing is measured or saved. Breathe comfortably and stop if you feel dizzy or unwell. It is not a treatment.", style = MaterialTheme.typography.bodySmall)
            } else {
                val color = MaterialTheme.colorScheme.primary
                val done = state.step == null
                Box(Modifier.size(220.dp), contentAlignment = Alignment.Center) {
                    Canvas(Modifier.fillMaxSize()) {
                        drawCircle(color.copy(alpha = 0.12f))
                        drawCircle(color.copy(alpha = 0.35f), radius = size.minDimension / 2 * (0.45f + 0.55f * state.fill))
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        // The step is read out when it changes; the seconds are only for the eye.
                        Text(state.step?.label ?: "Done", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                        if (!done) Text("${state.left}", style = MaterialTheme.typography.headlineMedium, modifier = Modifier.clearAndSetSemantics { })
                    }
                }
                Text(if (done) "$breaths breaths" else "Breath ${state.breath} of $breaths" + if (since == null) " (paused)" else "")
                if (!done) Button(modifier = Modifier.fillMaxWidth(), onClick = {
                    val t = SystemClock.elapsedRealtime(); set(if (since != null) clock().pause(t) else clock().start(t))
                }) { Text(if (since == null) "Resume" else "Pause") }
                OutlinedButton(modifier = Modifier.fillMaxWidth(), onClick = { started = false; set(RunClock()) }) { Text(if (done) "Again" else "Stop") }
            }
        }
    }
}
