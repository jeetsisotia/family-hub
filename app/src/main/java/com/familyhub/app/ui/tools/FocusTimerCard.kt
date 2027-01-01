package com.familyhub.app.ui.tools

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.platform.FocusAlarm
import com.familyhub.app.core.platform.FocusTimer
import com.familyhub.app.core.platform.FocusTimer.Phase
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.ui.common.ChoiceChips
import com.familyhub.app.work.ReminderRules
import kotlinx.coroutines.delay

/** One stretch of work and a break, on today's page of the planner. Kept on this phone for the signed-in account. */
@Composable
fun FocusTimerCard(uid: String) {
    val ctx = LocalContext.current
    val changes by FocusAlarm.changes.collectAsState()
    val state = remember(uid, changes) { FocusAlarm.state(ctx, uid) }
    val log = remember(uid, changes) { FocusAlarm.log(ctx, uid) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var length by remember { mutableIntStateOf(25) }
    LaunchedEffect(uid, state) {
        now = System.currentTimeMillis()
        while (state.phase != Phase.NONE && !state.paused) {
            now = System.currentTimeMillis()
            if (state.over(now)) { FocusAlarm.settle(ctx, uid); break }
            delay(500)
        }
    }
    fun begin(phase: Phase, minutes: Int) { FocusAlarm.clearNote(ctx); FocusAlarm.change(ctx, uid) { FocusTimer.Step(FocusTimer.start(phase, minutes, System.currentTimeMillis())) } }

    GlassCard {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Focus timer", fontWeight = FontWeight.Bold)
            if (state.phase == Phase.NONE) {
                ChoiceChips(FocusTimer.LENGTHS.map { "$it min" }, "$length min", onSelect = { v -> length = v.substringBefore(' ').toInt() })
                Button(onClick = { begin(Phase.FOCUS, length) }, modifier = Modifier.fillMaxWidth()) { Text("Start $length minutes of focus") }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FocusTimer.BREAKS.forEach { b -> OutlinedButton(onClick = { begin(Phase.BREAK, b) }, modifier = Modifier.weight(1f)) { Text("$b min break", maxLines = 1) } }
                }
            } else {
                val left = state.left(now)
                Text((if (state.phase == Phase.FOCUS) "Focus" else "Break") + (if (state.paused) ", paused" else ""), style = MaterialTheme.typography.bodyMedium)
                Text(FocusTimer.clock(left), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold)
                LinearProgressIndicator(progress = { 1f - left.toFloat() / (state.plannedMin * FocusTimer.MIN) }, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = {
                        FocusAlarm.change(ctx, uid) { s -> val t = System.currentTimeMillis(); FocusTimer.Step(if (s.paused) FocusTimer.resume(s, t) else FocusTimer.pause(s, t)) }
                    }, modifier = Modifier.weight(1f)) { Text(if (state.paused) "Go on" else "Pause") }
                    TextButton(onClick = { FocusAlarm.change(ctx, uid) { FocusTimer.stop(it, System.currentTimeMillis()) } }, modifier = Modifier.weight(1f)) { Text("Stop") }
                }
            }
            val (minutes, done) = log[ReminderRules.dayKey(System.currentTimeMillis())] ?: (0 to 0)
            Text(if (minutes == 0) "No focus time today yet." else "Today: $minutes min of focus" + (if (done > 0) ", $done finished" else ""), style = MaterialTheme.typography.bodySmall)
            Text("Rings at the end, also when the app is closed. Kept on this phone.", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f))
        }
    }
}
