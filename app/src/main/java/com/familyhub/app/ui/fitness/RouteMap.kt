package com.familyhub.app.ui.fitness

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.fitness.RouteKind
import com.familyhub.app.fitness.RouteLine
import com.familyhub.app.fitness.RouteStore
import com.familyhub.app.fitness.RouteTrack
import com.familyhub.app.ui.common.ScreenTopBar
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

private fun title(kept: RouteStore.Kept): String {
    val name = when (kept.line.kind) { RouteKind.WALK -> "Walk"; RouteKind.RUN -> "Run"; RouteKind.RIDE -> "Ride" }
    val day = Instant.ofEpochMilli(kept.id).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT))
    return "$name, $day"
}
private fun totals(line: RouteLine) = listOfNotNull(line.meters?.let(RouteTrack::km), line.ms?.let(RouteTrack::clock)).joinToString(" in ")

/** The switch, off by default, and the routes kept so far. */
@Composable
internal fun KeptRoutes(uid: String, onOpen: (Long) -> Unit) {
    val ctx = LocalContext.current
    var on by remember(uid) { mutableStateOf(RouteStore.on(ctx, uid)) }
    var kept by remember(uid) { mutableStateOf<List<RouteStore.Kept>>(emptyList()) }
    LaunchedEffect(uid) { kept = withContext(Dispatchers.IO) { RouteStore.all(ctx, uid) } }
    fun set(v: Boolean) { on = v; RouteStore.setOn(ctx, uid, v) }
    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Keep my route on this phone", Modifier.weight(1f), fontWeight = FontWeight.Bold)
                Switch(checked = on, onCheckedChange = { set(it) }, modifier = Modifier.semantics { contentDescription = "Keep my route on this phone" })
            }
            Text(if (on) "From the next recording on, you can see and replay the way you went. It stays on this phone: it is not sent to anyone, not backed up, and gone if you remove the app."
                else "Off: only the distance and times are kept, not where you were." + if (kept.isNotEmpty()) " The routes below stay until you delete them." else "", style = MaterialTheme.typography.bodySmall)
        }
    }
    if (kept.isNotEmpty()) GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(vertical = 12.dp)) {
            Text("Routes on this phone", Modifier.padding(horizontal = 16.dp), fontWeight = FontWeight.Bold)
            kept.forEach { k ->
                Column(Modifier.fillMaxWidth().clickable { onOpen(k.id) }.padding(horizontal = 16.dp, vertical = 10.dp)) {
                    Text(title(k)); totals(k.line).takeIf { it.isNotEmpty() }?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                }
            }
        }
    }
}

/** One kept route: its shape drawn on the phone (no map service is asked, that would tell it the place), and a replay. */
@Composable
internal fun RouteView(uid: String, id: Long, onClose: () -> Unit) {
    val ctx = LocalContext.current
    var loaded by remember(id) { mutableStateOf(false) }
    var kept by remember(id) { mutableStateOf<RouteStore.Kept?>(null) }
    var time by remember(id) { mutableLongStateOf(Long.MAX_VALUE) }
    var playing by remember(id) { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf(false) }
    LaunchedEffect(uid, id) { kept = withContext(Dispatchers.IO) { RouteStore.all(ctx, uid).firstOrNull { it.id == id } }; loaded = true }
    val line = kept?.line
    val end = line?.end ?: 0L
    LaunchedEffect(playing, end) {
        if (!playing || end <= 0L) return@LaunchedEffect
        if (time >= end) time = 0L
        // The whole way in 20 seconds.
        while (time < end) { delay(50); time = (time + maxOf(1L, end / 400)).coerceAtMost(end) }
        playing = false
    }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("My route", { onClose() })
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val k = kept
            if (k == null || line == null) { if (loaded) Text("This route is no longer on this phone."); return@Column }
            Text(title(k), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            totals(line).takeIf { it.isNotEmpty() }?.let { Text(it) }
            if (line.points.size < 2) Text("The GPS measured too few places to draw a route.")
            else {
                val shape = remember(line) { line.shape() }
                val shown = time.coerceAtMost(end)
                val done = MaterialTheme.colorScheme.primary; val rest = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.25f); val start = MaterialTheme.colorScheme.tertiary
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Canvas(Modifier.fillMaxWidth().aspectRatio(1f).padding(24.dp).semantics { contentDescription = "Shape of the route, north is up" }) {
                        fun at(i: Int) = Offset((shape[i].first * size.width).toFloat(), (shape[i].second * size.height).toFloat())
                        val (i, part) = line.reached(shown) ?: return@Canvas
                        val wide = 4.dp.toPx()
                        for (n in 1 until shape.size) if (line.points[n].joined) drawLine(if (n <= i) done else rest, at(n - 1), at(n), wide, StrokeCap.Round)
                        val here = if (part > 0) at(i) + (at(i + 1) - at(i)) * part.toFloat() else at(i)
                        if (part > 0) drawLine(done, at(i), here, wide, StrokeCap.Round)
                        drawCircle(start, 6.dp.toPx(), at(0)); drawCircle(done, 8.dp.toPx(), here)
                    }
                }
                Text("North is up. Parts without a line were not measured: a pause, or no GPS.", style = MaterialTheme.typography.bodySmall)
                if (end > 0L) {
                    Slider(value = shown.toFloat(), onValueChange = { playing = false; time = it.toLong() }, valueRange = 0f..end.toFloat(), modifier = Modifier.semantics { contentDescription = "Time on the route" })
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Button(onClick = { playing = !playing }) { Text(if (playing) "Stop" else "Replay") }
                        Spacer(Modifier.width(12.dp)); Text(RouteTrack.clock(shown))
                    }
                }
            }
            OutlinedButton(modifier = Modifier.fillMaxWidth(), onClick = { deleting = true }) { Text("Delete this route") }
            if (problem) Text("The route could not be deleted. Try again.", color = MaterialTheme.colorScheme.error)
        }
    }
    if (deleting) GlassDialog(
        onDismissRequest = { deleting = false },
        title = { Text("Delete this route?") },
        text = { Text("The workout with its distance and time stays.") },
        confirmButton = { TextButton(onClick = { deleting = false; if (RouteStore.delete(ctx, uid, id)) onClose() else problem = true }) { Text("Delete") } },
        dismissButton = { TextButton(onClick = { deleting = false }) { Text("Keep") } }
    )
}
