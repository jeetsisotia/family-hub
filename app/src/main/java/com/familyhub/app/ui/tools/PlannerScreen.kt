package com.familyhub.app.ui.tools

import android.content.Context
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.modules.DAY_MS
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.startOfDay
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** One day on one page: events, tasks due, reminders, meeting follow-ups, habits and your focus for the day. */
@Composable
fun PlannerScreen(env: AppEnv) {
    val ctx = LocalContext.current
    var day by remember { mutableLongStateOf(startOfDay(System.currentTimeMillis())) }
    val end = day + DAY_MS
    val today = startOfDay(System.currentTimeMillis())
    fun inDay(t: Long?) = t != null && t >= day && t < end
    val events = env.data["events"].orEmpty().filter { !it.bool("isDeleted") && inDay(it.lng("startTimeMillis")) }.sortedBy { it.lng("startTimeMillis") }
    val tasks = env.data["tasks"].orEmpty().filter {
        it.str("type") != "SHOPPING" && !it.bool("isDeleted") && it.lng("dueDateMillis")?.let { d -> d < end && (d >= day || (day == today)) } == true
    }.sortedBy { it.bool("isCompleted") }
    val items = env.data["items"].orEmpty().filter { !it.bool("isDeleted") }
    val reminders = items.filter { it.str("type") == "reminder" && inDay(it.lng("dateMillis")) }
    val followUps = items.filter { it.str("type") == "meeting_note" && inDay(it.lng("followUpMillis")) }
    val habits = items.filter { it.str("type") == "habit" }
    val prefs = remember { ctx.getSharedPreferences("fh_planner", Context.MODE_PRIVATE) }
    val focusKey = com.familyhub.app.core.platform.ApprovalExecutionRules.focusKey(env.uid, day)
    var focus by remember(env.uid, day) { mutableStateOf(prefs.getString(focusKey, "") ?: "") }
    val df = remember { SimpleDateFormat("EEEE, d MMMM", Locale.getDefault()) }
    val tf = remember { SimpleDateFormat("h:mm a", Locale.getDefault()) }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Daily planner", env.onBack)
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { day -= DAY_MS }) { Text("‹ Previous") }
            Text(if (day == today) "Today" else df.format(Date(day)), Modifier.weight(1f), fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
            TextButton(onClick = { day += DAY_MS }) { Text("Next ›") }
        }
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                OutlinedTextField(focus, {
                    if (com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.uid == env.uid) {
                        focus = it; prefs.edit().putString(focusKey, it).apply()
                    }
                }, Modifier.fillMaxWidth(), label = { Text("Focus for the day (this account on this phone)") }, minLines = 2)
            }
            section("Calendar", events, "Nothing on the calendar.") { e ->
                Text((e.lng("startTimeMillis")?.let { tf.format(Date(it)) } ?: "") + "  " + e.str("title"))
            }
            section("Tasks", tasks, "No tasks due.") { t ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(t.bool("isCompleted"), { v -> env.scope.launch { runCatching { env.repo.setFieldScoped(env.familyId, env.uid, "tasks", t, "isCompleted", v) } } })
                    Text(t.str("title") + (if ((t.lng("dueDateMillis") ?: day) < day) "  (overdue)" else ""),
                        textDecoration = if (t.bool("isCompleted")) TextDecoration.LineThrough else null)
                }
            }
            section("Reminders", reminders, "No reminders.") { r -> Text(r.str("time").let { if (it.isBlank()) "" else "$it  " } + r.str("title")) }
            if (followUps.isNotEmpty()) section("Meeting follow-ups", followUps, "") { m -> Text(m.str("title") + ": " + m.str("actions").lines().firstOrNull().orEmpty()) }
            section("Habits", habits, "No habits yet.") { h -> Text(h.str("title")) }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { env.navigate("calendar") }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Text("Calendar", maxLines = 1, softWrap = false, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) }
                    OutlinedButton(onClick = { env.navigate("reminders") }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Text("Reminders", maxLines = 1, softWrap = false, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) }
                    OutlinedButton(onClick = { env.navigate("meeting_notes") }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Text("Meetings", maxLines = 1, softWrap = false, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) }
                }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.section(title: String, rows: List<Rec>, empty: String, row: @Composable (Rec) -> Unit) {
    item {
        GlassCard {
            Column(Modifier.padding(14.dp)) {
                Text(title, fontWeight = FontWeight.Bold)
                if (rows.isEmpty()) Text(empty, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                rows.forEach { row(it) }
            }
        }
    }
}
