package com.familyhub.app.ui.health

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.health.Achievements
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** What the person reached with their own saved workouts, and how far the next ones are. Nothing is shown before the first workout. */
@Composable
internal fun AchievementsCard(workouts: List<Map<String, Any?>>, now: Long) {
    val r = remember(workouts, now / 3_600_000L) { Achievements.of(workouts, now) }
    if (r.got.isEmpty()) return
    var all by rememberSaveable { mutableStateOf(false) }
    val day = remember { SimpleDateFormat("d MMM yyyy", Locale.getDefault()) }
    GlassCard(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Your achievements", fontWeight = FontWeight.SemiBold)
            (if (all) r.got else r.got.take(3)).forEach { g -> Text("🏅 ${g.text} · ${day.format(Date(g.atMillis))}", style = MaterialTheme.typography.bodyMedium) }
            if (all) r.next.forEach { x ->
                Text("Next: ${x.text}", style = MaterialTheme.typography.bodySmall)
                LinearProgressIndicator(progress = { x.share }, modifier = Modifier.fillMaxWidth())
            }
            TextButton(onClick = { all = !all }) { Text(if (all) "Show less" else "Show all and what comes next") }
            if (all) Text("Counted from the workouts you saved in SARAH.", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f))
        }
    }
}
