package com.familyhub.app.ui.agent

import com.familyhub.app.ui.common.asciiDigits
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.agent.AgentLogic
import com.familyhub.app.core.agent.AgentLogic.Mode
import com.familyhub.app.core.agent.AgentLogic.StepKind
import com.familyhub.app.core.agent.AgentLogic.StepState
import com.familyhub.app.core.agent.AgentLogic.Task
import com.familyhub.app.core.agent.AgentLogic.TaskState
import com.familyhub.app.core.agent.AgentStore
import com.familyhub.app.core.agent.TaskSummarySync
import kotlinx.coroutines.launch
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.browser.installed
import com.familyhub.app.ui.browser.openApp
import com.familyhub.app.ui.common.ScreenTopBar
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

/**
 * The AI task centre: the agent's mode, what it is doing now, what waits for you, and the history.
 * The agent prepares, opens and fills; you always tap the final Book, Buy, Pay, Apply, Send or Share yourself,
 * and a task is only marked done after you say what the service showed.
 */
@Composable
fun AgentCentreScreen(env: AppEnv) {
    val ctx = LocalContext.current
    LaunchedEffect(env.uid) { AgentStore.load(ctx, env.uid) }
    val tasks by AgentStore.tasks(env.uid).collectAsState()
    var mode by remember(env.uid) { mutableStateOf(AgentStore.mode(ctx, env.uid)) }
    var statusFilter by remember { mutableStateOf<AgentLogic.TaskStatus?>(null) }
    val matching = tasks.filter { statusFilter == null || AgentLogic.status(it) == statusFilter }
    val shown = matching.filter { it.state !in setOf(TaskState.DONE, TaskState.CANCELLED) }
    val history = matching.filter { it.state in setOf(TaskState.DONE, TaskState.CANCELLED) }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("AI tasks", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                GlassCard {
                    Column(Modifier.padding(16.dp)) {
                        Text("Agent mode", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Mode.values().forEach { m ->
                            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 2.dp)) {
                                RadioButton(selected = mode == m, onClick = { mode = m; AgentStore.setMode(ctx, m, env.uid) })
                                Column { Text(m.label, fontWeight = FontWeight.SemiBold); Text(m.about, style = MaterialTheme.typography.bodySmall) }
                            }
                        }
                    }
                }
            }
            item { WebTasksCard(env) }
            item {
                Text("Start a task", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                    FilledTonalButton(onClick = { env.navigate("agent_cab") }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Icon(Icons.Outlined.LocalTaxi, null); Spacer(Modifier.width(6.dp)); Text("Cab", maxLines = 1, softWrap = false, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) }
                    FilledTonalButton(onClick = { env.navigate("agent_jobs") }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Icon(Icons.Outlined.Work, null); Spacer(Modifier.width(6.dp)); Text("Jobs", maxLines = 1, softWrap = false, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) }
                    FilledTonalButton(onClick = { env.navigate("agent_trip") }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Icon(Icons.Outlined.FlightTakeoff, null); Spacer(Modifier.width(6.dp)); Text("Trip", maxLines = 1, softWrap = false, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                    OutlinedButton(onClick = { env.navigate("assistant") }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Text("Ask the assistant", maxLines = 1, softWrap = false, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) }
                    OutlinedButton(onClick = { env.navigate("career_profile") }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Text("Career profile", maxLines = 1, softWrap = false, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) }
                }
            }
            item {
                // Task statuses (master spec §D.21): only statuses that have tasks are offered as filters.
                val counts = AgentLogic.counts(tasks)
                if (counts.isNotEmpty()) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FilterChip(selected = statusFilter == null, onClick = { statusFilter = null }, label = { Text("All (${tasks.size})") })
                    AgentLogic.TaskStatus.values().filter { (counts[it] ?: 0) > 0 }.forEach { st ->
                        FilterChip(selected = statusFilter == st, onClick = { statusFilter = if (statusFilter == st) null else st }, label = { Text("${st.label} (${counts[st]})") })
                    }
                }
            }
            item { Text(if (shown.isEmpty()) "Nothing running" else "Running and waiting for you", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
            items(shown, key = { it.id }) { t -> TaskCard(env, t, mode) }
            if (history.isNotEmpty()) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("History", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        TextButton(onClick = { AgentStore.clearFinished(ctx, env.uid) }) { Text("Clear") }
                    }
                }
                items(history, key = { it.id }) { t -> TaskCard(env, t, mode) }
            }
        }
    }
}

/** Opt-in: see these tasks on the web, encrypted with a passphrase only you know. Off by default. */
@Composable
private fun WebTasksCard(env: AppEnv) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var on by remember(env.uid) { mutableStateOf(TaskSummarySync.enabled(ctx, env.uid)) }
    var phrase by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    GlassCard {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Show tasks on the web", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(if (on) "On. Your task titles and statuses are locked with your passphrase before they leave this phone. Open SARAH on the web, then Assistant, and enter the same passphrase."
                else "Off. Tasks stay only on this phone. Turn this on to read them on the web. They are locked with a passphrase you choose, so nobody else can read them, including us.",
                style = MaterialTheme.typography.bodySmall)
            if (!on) OutlinedTextField(value = phrase, onValueChange = { phrase = it; message = "" }, label = { Text("Passphrase (10+ characters)") }, singleLine = true,
                visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
            if (message.isNotBlank()) Text(message, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            Button(enabled = !busy && (on || phrase.isNotBlank()), onClick = {
                busy = true; message = ""
                scope.launch {
                    if (on) { if (TaskSummarySync.disable(ctx, env.uid)) on = false else message = "Could not turn this off. Check your connection and try again." }
                    else { val problem = TaskSummarySync.enable(ctx, env.uid, phrase); if (problem == null) { on = true; phrase = "" } else message = problem }
                    busy = false
                }
            }) { Text(if (on) "Turn off and remove from the web" else "Turn on") }
            Text("Remember the passphrase: it cannot be recovered. If you forget it, turn this off and on again with a new one.", style = MaterialTheme.typography.labelSmall)
        }
    }
}

private val TIME = SimpleDateFormat("d MMM, h:mm a", Locale.getDefault())

@Composable
fun TaskCard(env: AppEnv, t: Task, mode: Mode) {
    val ctx = LocalContext.current
    fun save(n: Task) = AgentStore.upsert(ctx, n, env.uid)
    // Steps that need no input run as soon as they are allowed to.
    LaunchedEffect(env.uid, t.id, t.current, t.currentStep?.state, t.state) {
        val s = t.currentStep ?: return@LaunchedEffect
        if (t.state == TaskState.RUNNING && s.state == StepState.WAITING) save(AgentLogic.advance(t, mode, System.currentTimeMillis()))
        if (t.state == TaskState.RUNNING && s.state == StepState.RUNNING && (s.kind == StepKind.PREPARE || s.kind == StepKind.OPEN_PAGE || s.kind == StepKind.SAVE_RECORD)) {
            val r = runStep(ctx, env, t, s)
            val now = System.currentTimeMillis()
            save(when {
                r == null -> AgentLogic.advance(AgentLogic.complete(t, "", now), mode, now)
                // Something outside the task stops it (emergency stop, agent turned off): Blocked, not Failed.
                r in BLOCKING_REASONS -> AgentLogic.block(t, r, now)
                else -> AgentLogic.fail(t, r, now)
            })
        }
    }
    GlassCard {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(when (t.workflow) { "trip" -> Icons.Outlined.FlightTakeoff; "cab" -> Icons.Outlined.LocalTaxi; "job" -> Icons.Outlined.Work; "browser" -> Icons.Outlined.Language; else -> Icons.Outlined.AutoAwesome }, null)
                Spacer(Modifier.width(8.dp))
                Column(Modifier.weight(1f)) {
                    Text(t.title, fontWeight = FontWeight.Bold)
                    Text(stateLabel(t) + " · " + TIME.format(Date(t.updatedAt.takeIf { it > 0 } ?: t.createdAt)), style = MaterialTheme.typography.bodySmall)
                }
            }
            LinearProgressIndicator(progress = { t.progress }, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp))
            t.steps.forEachIndexed { i, s ->
                Row(verticalAlignment = Alignment.Top, modifier = Modifier.padding(vertical = 2.dp)) {
                    Icon(when (s.state) {
                        StepState.DONE -> Icons.Outlined.CheckCircle; StepState.FAILED -> Icons.Outlined.Error
                        StepState.NEEDS_APPROVAL -> Icons.Outlined.PanTool; StepState.RUNNING -> Icons.Outlined.Autorenew
                        StepState.SKIPPED -> Icons.Outlined.RemoveCircleOutline; else -> Icons.Outlined.RadioButtonUnchecked
                    }, s.state.name.lowercase(), Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Column {
                        AgentLogic.AgentRegistry.get(s.agentId)?.let { agent ->
                            Text(agent.name, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                        }
                        Text(s.title, fontWeight = if (i == t.current) FontWeight.SemiBold else FontWeight.Normal)
                        if (s.detail.isNotBlank()) Text(s.detail, style = MaterialTheme.typography.bodySmall)
                        if (s.note.isNotBlank()) Text(s.note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
            if (t.result.isNotBlank()) Text(t.result, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodyMedium)
            if (t.blocked.isNotBlank()) Text("Blocked: ${t.blocked}. Fix this, then tap Resume.", Modifier.padding(top = 6.dp),
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
            val s = t.currentStep
            if (t.state == TaskState.NEEDS_YOU && s != null) ApprovalCard(env, t, s, mode)
            if (t.state == TaskState.RUNNING && s?.state == StepState.RUNNING && s.kind.sensitive) DoneInServiceCard(env, t, s, mode)
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.padding(top = 6.dp)) {
                when (t.state) {
                    TaskState.RUNNING, TaskState.NEEDS_YOU -> { TextButton(onClick = { save(AgentLogic.pause(t, System.currentTimeMillis())) }) { Text("Pause") }
                        TextButton(onClick = { save(AgentLogic.cancel(t, System.currentTimeMillis())) }) { Text("Stop") } }
                    TaskState.PAUSED -> { TextButton(onClick = { save(AgentLogic.resume(t, System.currentTimeMillis())) }) { Text("Resume") }
                        TextButton(onClick = { save(AgentLogic.cancel(t, System.currentTimeMillis())) }) { Text("Stop") } }
                    TaskState.FAILED -> { TextButton(onClick = { save(AgentLogic.retry(t, System.currentTimeMillis())) }) { Text("Try again") }
                        TextButton(onClick = { save(AgentLogic.cancel(t, System.currentTimeMillis())) }) { Text("Stop") } }
                    else -> TextButton(onClick = { AgentStore.delete(ctx, t.id, env.uid) }) { Text("Delete") }
                }
            }
        }
    }
}

private val BLOCKING_REASONS = setOf("Paused by the emergency stop", "This agent is turned off in Optional features")

private fun stateLabel(t: Task) = AgentLogic.status(t).label

/** The approval card: what will happen, and Approve or Skip. */
@Composable
private fun ApprovalCard(env: AppEnv, t: Task, s: AgentLogic.Step, mode: Mode) {
    val ctx = LocalContext.current
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer), modifier = Modifier.padding(top = 8.dp).fillMaxWidth()) {
        Column(Modifier.padding(12.dp)) {
            Text("Needs your approval", fontWeight = FontWeight.Bold)
            Text(s.title + if (s.detail.isNotBlank()) "\n" + s.detail else "")
            if (t.workflow == "job" && s.kind == StepKind.PREPARE && s.title.startsWith("Draft")) CoverNote(env, t)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                Button(onClick = { AgentStore.upsert(ctx, AgentLogic.approve(t, System.currentTimeMillis()), env.uid) }) { Text(if (s.kind.sensitive) "I'll do it now" else "Approve") }
                OutlinedButton(onClick = {
                    val steps = t.steps.toMutableList().also { it[t.current] = s.copy(state = StepState.SKIPPED, note = "Skipped by you") }
                    AgentStore.upsert(ctx, AgentLogic.advance(t.copy(steps = steps, state = TaskState.RUNNING), mode, System.currentTimeMillis()), env.uid)
                }) { Text("Skip") }
            }
        }
    }
}

/** For sensitive steps: the person did it in the service and reports what it showed. Nothing is claimed until then. */
@Composable
private fun DoneInServiceCard(env: AppEnv, t: Task, s: AgentLogic.Step, mode: Mode) {
    val ctx = LocalContext.current
    var said by remember(env.uid, t.id) { mutableStateOf("") }
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer), modifier = Modifier.padding(top = 8.dp).fillMaxWidth()) {
        Column(Modifier.padding(12.dp)) {
            if (s.kind == StepKind.CONFIRM_RESULT) {
                Text("What did the ${if (t.workflow == "cab") "app" else "site"} show?", fontWeight = FontWeight.Bold)
                if (t.workflow == "trip") Text("For example: IndiGo 6E-123, 12 Dec, PNR ABC123. Save tickets in Documents.", style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(said, { said = it }, Modifier.fillMaxWidth(), placeholder = { Text(if (t.workflow == "cab") "For example: driver Ravi, 6 min away" else "For example: Application submitted") })
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                    Button(onClick = {
                        val note = "You confirmed: " + said.ifBlank { if (t.workflow == "cab") "ride booked" else if (t.workflow == "trip") "trip booked" else "application submitted" }
                        // A trip's own words about the booking go with it to the calendar entry made after booking.
                        if (t.workflow == "trip") AgentStore.saveMeta(ctx, t.id, AgentStore.meta(ctx, t.id, env.uid) + ("booked" to said.trim()), env.uid)
                        // Trips continue after booking (calendar, payment reminder, packing list), so the task moves on.
                        AgentStore.upsert(ctx, AgentLogic.advance(AgentLogic.complete(t, note, System.currentTimeMillis()), mode, System.currentTimeMillis()), env.uid)
                        if (t.workflow == "job") markJob(ctx, t, "Applied", env.uid)
                    }) { Text(when (t.workflow) { "cab", "trip" -> "It's booked"; else -> "It was submitted" }) }
                    OutlinedButton(onClick = {
                        AgentStore.upsert(ctx, AgentLogic.fail(t, "Not completed: " + said.ifBlank { "you said it did not go through" }, System.currentTimeMillis()), env.uid)
                    }) { Text("It didn't go through") }
                }
            } else {
                Text("Your turn in the ${if (t.workflow == "cab") "app" else "site"}", fontWeight = FontWeight.Bold)
                Text(s.detail)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                    Button(onClick = { AgentStore.upsert(ctx, AgentLogic.advance(AgentLogic.complete(t, "", System.currentTimeMillis()), mode, System.currentTimeMillis()), env.uid) }) { Text("I've done it") }
                    if (t.workflow == "cab" || t.workflow == "job" || t.workflow == "trip") OutlinedButton(onClick = { reopen(ctx, env, t) }) { Text("Open again") }
                }
            }
        }
    }
}

/** Runs a non-sensitive step. Returns null when it worked, or what went wrong. */
private suspend fun runStep(ctx: Context, env: AppEnv, t: Task, s: AgentLogic.Step): String? {
    if (com.familyhub.app.core.platform.EmergencyStop.on.value) return "Paused by the emergency stop"
    val plugin = when (t.workflow) { "cab" -> "cab_agent"; "job" -> "job_agent"; "trip" -> "trip_agent"; else -> null }
    if (plugin != null && !com.familyhub.app.core.platform.Plugins.enabled(ctx, plugin)) return "This agent is turned off in Optional features"
    return when {
        s.kind == StepKind.PREPARE -> null
        s.kind == StepKind.OPEN_PAGE -> reopen(ctx, env, t)
        s.kind == StepKind.SAVE_RECORD && t.workflow == "trip" -> saveTripStep(ctx, env, t, s)
        else -> null
    }
}

/** The calendar, finance and document agents' saves for a trip; each is recorded in the audit log. */
private suspend fun saveTripStep(ctx: Context, env: AppEnv, t: Task, s: AgentLogic.Step): String? {
    val m = AgentStore.meta(ctx, t.id, env.uid)
    val dest = m["dest"].orEmpty(); val start = m["start"]?.toLongOrNull() ?: return "Trip dates missing"; val end = m["end"]?.toLongOrNull() ?: start
    val now = System.currentTimeMillis()
    return try {
        when (s.detail) {
            "trip" -> env.repo.saveScoped(env.familyId, env.uid, "events", null, mapOf("title" to "Trip: $dest", "startTimeMillis" to start, "endTimeMillis" to end + 20 * 3_600_000L,
                "description" to "Planned with SARAH AI tasks", "uid" to env.uid, "createdByName" to env.profile.name, "isDeleted" to false, "createdAt" to now, "source" to "agent"), false)
            "budget" -> env.repo.saveScoped(env.familyId, env.uid, "items", null, mapOf("type" to "reminder", "title" to "Trip budget for $dest: ₹" + m["budget"].orEmpty(),
                "dateMillis" to (start - 3 * 86_400_000L).coerceAtLeast(now), "time" to "09:00", "repeat" to "Once", "createdAt" to now, "createdByUid" to env.uid, "source" to "agent"), true)
            "checklist" -> env.repo.saveScoped(env.familyId, env.uid, "items", null, mapOf("type" to "note", "title" to "Packing list: $dest", "category" to "Other",
                "notes" to AgentLogic.tripChecklist(AgentLogic.Trip(dest, start, end, null, m["people"]?.toIntOrNull() ?: 1), m["intl"] == "true").joinToString("\n") { "☐ $it" },
                "createdAt" to now, "createdByUid" to env.uid, "source" to "agent"), false)
            // D06 (UAT build 244): only after the person says what was booked: the booked trip on the family calendar,
            // a payment reminder (when a budget was given) and the packing list, in one approved step.
            "after_booking", "after_booking_no_budget" -> {
                val booked = m["booked"].orEmpty()
                env.repo.saveScoped(env.familyId, env.uid, "events", null, mapOf("title" to "Trip: $dest (booked)", "startTimeMillis" to start, "endTimeMillis" to end + 20 * 3_600_000L,
                    "description" to ("Booked: " + booked.ifBlank { "see your booking confirmation" }), "uid" to env.uid, "createdByName" to env.profile.name,
                    "isDeleted" to false, "createdAt" to now, "source" to "agent"), false)
                if (s.detail == "after_booking") env.repo.saveScoped(env.familyId, env.uid, "items", null, mapOf("type" to "reminder",
                    "title" to "Trip payments for $dest: check against the budget of ₹" + m["budget"].orEmpty(),
                    "dateMillis" to (start - 3 * 86_400_000L).coerceAtLeast(now), "time" to "09:00", "repeat" to "Once", "createdAt" to now, "createdByUid" to env.uid, "source" to "agent"), true)
                env.repo.saveScoped(env.familyId, env.uid, "items", null, mapOf("type" to "note", "title" to "Packing list: $dest", "category" to "Other",
                    "notes" to AgentLogic.tripChecklist(AgentLogic.Trip(dest, start, end, null, m["people"]?.toIntOrNull() ?: 1), m["intl"] == "true").joinToString("\n") { "☐ $it" },
                    "createdAt" to now, "createdByUid" to env.uid, "source" to "agent"), false)
            }
            else -> Unit
        }
        com.familyhub.app.core.platform.AuditLog.add(ctx, "Trip planner", s.title, if (s.detail == "skip") "Skipped" else "Saved")
        null
    } catch (e: Exception) { e.message ?: "Could not save" }
}

private fun reopen(ctx: Context, env: AppEnv, t: Task): String? {
    val meta = t.steps.firstOrNull()?.detail.orEmpty()
    return try {
        when (t.workflow) {
            "cab" -> {
                val service = t.title.substringAfter("Cab with ").substringBefore(" to ").lowercase()
                val drop = meta.substringAfter(" → ")
                val pickup = meta.substringBefore(" → ")
                val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("Drop", drop))
                when (service) {
                    "uber" -> {
                        val url = "https://m.uber.com/ul/?action=setPickup" +
                            (if (pickup.isBlank() || pickup.equals("current location", true)) "&pickup=my_location" else "&pickup[formatted_address]=" + enc(pickup)) +
                            "&dropoff[formatted_address]=" + enc(drop)
                        if (installed(ctx, "com.ubercab")) ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        else env.navigate("browser:$url")
                    }
                    "ola" -> if (!openApp(ctx, "com.olacabs.customer")) env.navigate("browser:https://book.olacabs.com/")
                    else -> if (!openApp(ctx, "com.rapido.passenger")) env.navigate("browser:https://www.rapido.bike/")
                }
                if (service != "uber") Toast.makeText(ctx, "The drop address is copied. Paste it into ${service.replaceFirstChar { it.uppercase() }}.", Toast.LENGTH_LONG).show()
                null
            }
            "trip" -> {
                val mm = AgentStore.meta(ctx, t.id, env.uid)
                val start = mm["start"]?.toLongOrNull() ?: return "This trip has no departure date. Edit the trip first."
                val end = mm["end"]?.toLongOrNull()
                val people = mm["people"]?.trim()?.toIntOrNull()
                val q = com.familyhub.app.core.agent.AgentLogic.flightQuery(mm["from"].orEmpty(), mm["dest"].orEmpty(), start, end, people)
                // Say exactly what was searched, so a site that ignores part of it is easy to spot.
                Toast.makeText(ctx, "Searching: " + com.familyhub.app.core.agent.AgentLogic.tripSummary(mm["from"].orEmpty(), mm["dest"].orEmpty(), start, end, people) +
                    ". Check the site shows the same.", Toast.LENGTH_LONG).show()
                env.navigate("browser:https://www.google.com/travel/flights?q=" + enc(q))
                null
            }
            "job" -> {
                val url = t.steps.getOrNull(2)?.detail.orEmpty()
                val target = if (url.startsWith("https://")) url else com.familyhub.app.core.agent.AgentLogic.jobSearchUrl("linkedin", t.title.removePrefix("Apply: "), "")
                    ?: return "This job has no link or role to search for."
                openOutside(ctx, target, if (target.contains("linkedin.com")) "com.linkedin.android" else "")
                null
            }
            else -> null
        }
    } catch (e: Exception) { e.message ?: "Could not open" }
}

private fun markJob(ctx: Context, t: Task, status: String, uid: String) {
    val key = t.title.removePrefix("Apply: ")
    AgentStore.saveJobs(ctx, AgentStore.jobs(ctx, uid).map {
        if ("${it.role} at ${it.company}" == key) it.copy(status = status, appliedAt = if (status == "Applied") System.currentTimeMillis() else it.appliedAt) else it
    }, uid)
}

@Composable
private fun CoverNote(env: AppEnv, t: Task) {
    val ctx = LocalContext.current
    val key = t.title.removePrefix("Apply: ")
    val job = remember(env.uid, t.id) { AgentStore.jobs(ctx, env.uid).firstOrNull { "${it.role} at ${it.company}" == key } }
    val profile = remember(env.uid) { AgentStore.profile(ctx, env.uid) }
    var text by remember(env.uid, t.id) { mutableStateOf(job?.let { AgentLogic.coverNote(profile, it) } ?: "") }
    OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth().heightIn(min = 120.dp, max = 260.dp).padding(top = 6.dp), label = { Text("Cover note (edit freely)") })
    if (text.contains("[add")) Text("Fill in the [add …] parts with your real details. SARAH AI never invents them.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
    TextButton(onClick = {
        (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Cover note", text))
        Toast.makeText(ctx, "Copied. Paste it on the job site.", Toast.LENGTH_SHORT).show()
    }) { Text("Copy") }
}

// ---------- Cab ----------

@Composable
fun CabAgentScreen(env: AppEnv, initialService: String = "uber", initialDrop: String = "") {
    val ctx = LocalContext.current
    var pickup by remember(env.uid) { mutableStateOf("") }
    var drop by remember(env.uid, initialDrop) { mutableStateOf(initialDrop) }
    var service by remember(env.uid, initialService) { mutableStateOf(initialService) }
    val problems = AgentLogic.cabProblems(AgentLogic.Cab(pickup, drop, service))
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Book a cab", env.onBack)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("SARAH AI fills in your trip and opens the app. You compare the fare and tap Book there. It is marked booked only after you tell us what the app showed.",
                style = MaterialTheme.typography.bodyMedium)
            OutlinedTextField(pickup, { pickup = it }, Modifier.fillMaxWidth(), label = { Text("Pickup (blank = current location)") }, singleLine = true)
            OutlinedTextField(drop, { drop = it }, Modifier.fillMaxWidth(), label = { Text("Drop") }, singleLine = true)
            val saved = remember { env.data["items"].orEmpty().filter { it["type"] == "place" && it["isDeleted"] != true } }
            if (saved.isNotEmpty()) {
                Text("Saved places", style = MaterialTheme.typography.labelLarge)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    saved.forEach { p -> val a = (p["address"] as? String).orEmpty().ifBlank { (p["title"] as? String).orEmpty() }
                        AssistChip(onClick = { drop = a }, label = { Text((p["title"] as? String).orEmpty()) }) }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("uber" to "Uber", "ola" to "Ola", "rapido" to "Rapido").forEach { (k, n) ->
                    FilterChip(selected = service == k, onClick = { service = k }, label = { Text(n + if (installed(ctx, pkgOf(k))) "" else " (web)") })
                }
            }
            problems.forEach { Text(it, color = MaterialTheme.colorScheme.error) }
            Button(enabled = problems.isEmpty(), modifier = Modifier.fillMaxWidth(), onClick = {
                val c = AgentLogic.Cab(pickup, drop, service)
                AgentStore.newTask(ctx, "Cab with ${service.replaceFirstChar { it.uppercase() }} to $drop", "cab", AgentLogic.cabSteps(c), env.uid)
                env.navigate("agent")
            }) { Text("Prepare the ride") }
            OutlinedButton(onClick = { env.navigate("browser:https://www.google.com/maps/dir/?api=1&destination=" + enc(drop)) }, enabled = drop.isNotBlank(), modifier = Modifier.fillMaxWidth()) {
                Text("Compare routes in Maps")
            }
        }
    }
}

private fun pkgOf(k: String) = when (k) { "uber" -> "com.ubercab"; "ola" -> "com.olacabs.customer"; else -> "com.rapido.passenger" }

// ---------- Jobs ----------

@OptIn(ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun JobsAgentScreen(env: AppEnv) {
    val ctx = LocalContext.current
    var jobs by remember(env.uid) { mutableStateOf(AgentStore.jobs(ctx, env.uid)) }
    var company by remember(env.uid) { mutableStateOf("") }
    var role by remember(env.uid) { mutableStateOf("") }
    var url by remember(env.uid) { mutableStateOf("") }
    var warn by remember(env.uid) { mutableStateOf("") }
    val profile = remember(env.uid) { AgentStore.profile(ctx, env.uid) }
    val gaps = AgentLogic.profileGaps(profile)
    var editing by remember { mutableStateOf<AgentLogic.Job?>(null) }
    var removing by remember { mutableStateOf<AgentLogic.Job?>(null) }
    editing?.let { orig ->
        var ec by remember(orig) { mutableStateOf(orig.company) }
        var er by remember(orig) { mutableStateOf(orig.role) }
        var eu by remember(orig) { mutableStateOf(orig.url) }
        val edited = orig.copy(company = ec.trim(), role = er.trim(), url = eu.trim())
        val problem = AgentLogic.editProblem(edited, orig, jobs)
        AlertDialog(onDismissRequest = { editing = null }, title = { Text("Edit job") },
            text = { Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(ec, { ec = it }, Modifier.fillMaxWidth(), label = { Text("Company") }, singleLine = true)
                OutlinedTextField(er, { er = it }, Modifier.fillMaxWidth(), label = { Text("Role") }, singleLine = true)
                OutlinedTextField(eu, { eu = it }, Modifier.fillMaxWidth(), label = { Text("Job link (optional)") }, singleLine = true)
                if (problem != null && edited != orig) Text(problem, color = MaterialTheme.colorScheme.error)
            } },
            confirmButton = { TextButton(enabled = problem == null, onClick = {
                jobs = jobs.map { if (it == orig) edited else it }; AgentStore.saveJobs(ctx, jobs, env.uid); editing = null
            }) { Text("Save") } },
            dismissButton = { TextButton(onClick = { editing = null }) { Text("Cancel") } })
    }
    removing?.let { j ->
        AlertDialog(onDismissRequest = { removing = null }, title = { Text("Remove this job?") },
            text = { Text("${j.role} at ${j.company} will no longer be tracked on this phone.") },
            confirmButton = { TextButton(onClick = { jobs = jobs - j; AgentStore.saveJobs(ctx, jobs, env.uid); removing = null }) { Text("Remove") } },
            dismissButton = { TextButton(onClick = { removing = null }) { Text("Cancel") } })
    }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Job applications", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                GlassCard(onClick = { env.navigate("career_profile") }) {
                    Column(Modifier.padding(16.dp)) {
                        Text("Career profile", fontWeight = FontWeight.Bold)
                        Text(if (gaps.isEmpty()) "Complete. Used for cover notes and form filling." else "Missing: " + gaps.joinToString(", "), style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            item {
                // D05 (UAT build 244): searches open in SARAH AI's browser, except LinkedIn (it refuses embedded browsers),
                // with keywords you can see and change. The last search is kept on this phone, so it is still here after
                // visiting a site and coming back.
                val saved = remember(env.uid) { AgentStore.meta(ctx, "job_search", env.uid) }
                var keywords by remember(env.uid) { mutableStateOf(saved["keywords"] ?: profile["roles"].orEmpty().ifBlank { profile["headline"].orEmpty() }) }
                var where by remember(env.uid) { mutableStateOf(saved["where"] ?: profile["locations"].orEmpty().ifBlank { profile["location"].orEmpty() }) }
                OutlinedTextField(keywords, { keywords = it }, Modifier.fillMaxWidth(), label = { Text("Role or keywords") }, singleLine = true)
                OutlinedTextField(where, { where = it }, Modifier.fillMaxWidth().padding(top = 6.dp), label = { Text("Location (optional)") }, singleLine = true)
                if (keywords.isBlank()) Text("Type a role or keywords to search.", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 6.dp)) {
                    com.familyhub.app.core.agent.AgentLogic.JOB_SITES.forEach { site ->
                        FilledTonalButton(enabled = keywords.isNotBlank(), onClick = {
                            val url = com.familyhub.app.core.agent.AgentLogic.jobSearchUrl(site.id, keywords, where) ?: return@FilledTonalButton
                            AgentStore.saveMeta(ctx, "job_search", mapOf("keywords" to keywords.trim(), "where" to where.trim()), env.uid)
                            if (site.embeds) env.navigate("browser:$url")
                            else {
                                Toast.makeText(ctx, "${site.label} does not work inside other apps' browsers, so it opens in the ${site.label} app or your browser.", Toast.LENGTH_LONG).show()
                                openOutside(ctx, url, site.pkg)
                            }
                        }) {
                            Icon(if (site.embeds) Icons.Outlined.Search else Icons.Outlined.OpenInNew, null); Spacer(Modifier.width(4.dp)); Text(site.label)
                        }
                    }
                }
                Text("Naukri, Indeed, Glassdoor, foundit and Google Jobs open here in SARAH AI's browser; Back brings you to this search. " +
                    "LinkedIn opens in its app or your browser because it blocks other apps' browsers. These are the sites' own search pages, " +
                    "not listings found or checked by SARAH AI. Sign in yourself; SARAH AI never applies by itself.",
                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 4.dp))
            }
            item {
                GlassCard {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Track a job", fontWeight = FontWeight.Bold)
                        OutlinedTextField(company, { company = it; warn = "" }, Modifier.fillMaxWidth(), label = { Text("Company") }, singleLine = true)
                        OutlinedTextField(role, { role = it; warn = "" }, Modifier.fillMaxWidth(), label = { Text("Role") }, singleLine = true)
                        OutlinedTextField(url, { url = it; warn = "" }, Modifier.fillMaxWidth(), label = { Text("Job link (optional)") }, singleLine = true)
                        if (warn.isNotBlank()) Text(warn, color = MaterialTheme.colorScheme.error)
                        Button(enabled = company.isNotBlank() && role.isNotBlank(), onClick = {
                            val j = AgentLogic.Job(company.trim(), role.trim(), url.trim())
                            if (AgentLogic.isDuplicate(j, jobs)) warn = "You are already tracking this job."
                            else { jobs = listOf(j) + jobs; AgentStore.saveJobs(ctx, jobs, env.uid); company = ""; role = ""; url = "" }
                        }) { Text("Add") }
                    }
                }
            }
            if (jobs.isEmpty()) item { Text("No jobs tracked yet.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            items(jobs, key = { AgentLogic.jobKey(it) }) { j ->
                var open by remember { mutableStateOf(false) }
                GlassCard {
                    Column(Modifier.padding(16.dp)) {
                        Text("${j.role} at ${j.company}", fontWeight = FontWeight.Bold)
                        Text(j.status + if (j.appliedAt > 0) " · " + TIME.format(Date(j.appliedAt)) else "", style = MaterialTheme.typography.bodySmall)
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            if (j.status in setOf("Saved", "Preparing", "Ready for review")) TextButton(onClick = {
                                // One application task per job: a second tap opens the one already being prepared.
                                if (AgentLogic.openApplication(j, AgentStore.tasks(env.uid).value) != null)
                                    Toast.makeText(ctx, "This application is already being prepared.", Toast.LENGTH_SHORT).show()
                                else AgentStore.newTask(ctx, AgentLogic.applicationTitle(j), "job", AgentLogic.jobSteps(j), env.uid)
                                if (j.status == "Saved") { jobs = jobs.map { if (it == j) it.copy(status = "Preparing") else it }; AgentStore.saveJobs(ctx, jobs, env.uid) }
                                env.navigate("agent")
                            }) { Text(if (j.status == "Saved") "Prepare application" else "Open application") }
                            Box {
                                TextButton(onClick = { open = true }) { Text("Status") }
                                DropdownMenu(open, { open = false }) {
                                    AgentLogic.JOB_STATUSES.forEach { st -> DropdownMenuItem(text = { Text(st) }, onClick = {
                                        open = false
                                        jobs = jobs.map { if (it == j) it.copy(status = st, appliedAt = if (st == "Applied" && it.appliedAt == 0L) System.currentTimeMillis() else it.appliedAt) else it }
                                        AgentStore.saveJobs(ctx, jobs, env.uid)
                                    }) }
                                    DropdownMenuItem(text = { Text("Edit details") }, onClick = { open = false; editing = j })
                                    DropdownMenuItem(text = { Text("Remove") }, onClick = { open = false; removing = j })
                                }
                            }
                            if (j.url.startsWith("http")) TextButton(onClick = { env.navigate("browser:" + j.url) }) { Text("Open") }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun CareerProfileScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val values = remember(env.uid) { mutableStateMapOf<String, String>().also { it.putAll(AgentStore.profile(ctx, env.uid)) } }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Career profile", env.onBack)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Only what you write here is used. It is encrypted on this phone, never shared with your family, and never sent anywhere unless you copy it yourself.",
                style = MaterialTheme.typography.bodySmall)
            AgentStore.PROFILE_FIELDS.forEach { (k, label) ->
                OutlinedTextField(values[k] ?: "", { values[k] = it }, Modifier.fillMaxWidth(), label = { Text(label) },
                    singleLine = k !in setOf("experience", "skills", "education"), minLines = if (k == "experience") 3 else 1)
            }
            Button(onClick = { AgentStore.saveProfile(ctx, env.uid, values.toMap()); Toast.makeText(ctx, "Saved on this phone", Toast.LENGTH_SHORT).show(); env.onBack() },
                modifier = Modifier.fillMaxWidth()) { Text("Save") }
            var confirmDelete by remember { mutableStateOf(false) }
            TextButton(onClick = { confirmDelete = true }) { Text("Delete my career profile", color = MaterialTheme.colorScheme.error) }
            if (confirmDelete) AlertDialog(onDismissRequest = { confirmDelete = false }, title = { Text("Delete your career profile?") },
                text = { Text("Everything on this page is removed from this phone. Tracked jobs are kept. This cannot be undone.") },
                confirmButton = { TextButton(onClick = {
                    AgentStore.saveProfile(ctx, env.uid, emptyMap()); values.clear(); confirmDelete = false
                    Toast.makeText(ctx, "Career profile deleted", Toast.LENGTH_SHORT).show()
                }) { Text("Delete", color = MaterialTheme.colorScheme.error) } },
                dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } })
        }
    }
}


// ---------- Trip planner (several agents) ----------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TripAgentScreen(env: AppEnv, initialDest: String = "") {
    val ctx = LocalContext.current
    var dest by remember(env.uid, initialDest) { mutableStateOf(initialDest) }
    var from by remember(env.uid) { mutableStateOf("") }
    var budget by remember(env.uid) { mutableStateOf("") }
    var people by remember(env.uid) { mutableStateOf("") } // no silent default (D06)
    var intl by remember(env.uid) { mutableStateOf(false) }
    val today = com.familyhub.app.ui.modules.noonToday()
    var start by remember(env.uid) { mutableLongStateOf(today + 7 * 86_400_000L) }
    var end by remember(env.uid) { mutableLongStateOf(today + 10 * 86_400_000L) }
    var picking by remember(env.uid) { mutableStateOf<String?>(null) }
    val df = remember { SimpleDateFormat("EEE d MMM yyyy", Locale.getDefault()) }
    val trip = AgentLogic.Trip(dest, start, end, budget.toDoubleOrNull(), people.toIntOrNull() ?: 0)
    val problems = AgentLogic.tripProblems(trip)
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Plan a trip", env.onBack)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("1. Tell SARAH AI about the trip. 2. Compare flights (they open here with your dates and travellers). 3. Book and pay on the site yourself. " +
                "4. Tell SARAH AI what was booked. Only then is the trip added to the calendar, with a payment reminder and a packing list.",
                style = MaterialTheme.typography.bodyMedium)
            OutlinedTextField(dest, { dest = it }, Modifier.fillMaxWidth(), label = { Text("Destination") }, singleLine = true)
            OutlinedTextField(from, { from = it }, Modifier.fillMaxWidth(), label = { Text("From (optional)") }, singleLine = true)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { picking = "start" }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Text("Leave " + df.format(Date(start))) }
                OutlinedButton(onClick = { picking = "end" }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Text("Back " + df.format(Date(end))) }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(people, { v -> people = v.asciiDigits().filter { it.isDigit() }.take(2) }, Modifier.weight(1f), label = { Text("Travellers") }, singleLine = true,
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Number))
                OutlinedTextField(budget, { budget = it }, Modifier.weight(1f), label = { Text("Budget ₹ (optional)") }, singleLine = true)
            }
            // Suggested from where the trip starts and ends; a tick by hand always wins.
            var intlTouched by remember(env.uid) { mutableStateOf(false) }
            LaunchedEffect(from, dest) { if (!intlTouched) AgentLogic.suggestInternational(from, dest)?.let { intl = it } }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(intl, { intl = it; intlTouched = true })
                Text(if (!intlTouched && AgentLogic.suggestInternational(from, dest) == true) "Outside India (suggested from the places)" else "Outside India")
            }
            problems.forEach { Text(it, color = MaterialTheme.colorScheme.error) }
            if (problems.isEmpty()) Text("You'll search: " + com.familyhub.app.core.agent.AgentLogic.tripSummary(from, dest, start, end, people.toIntOrNull()),
                style = MaterialTheme.typography.bodyMedium, fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold)
            Button(enabled = problems.isEmpty(), modifier = Modifier.fillMaxWidth(), onClick = {
                val place = dest.trim().split(Regex("\\s+")).joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } }
                val t = AgentStore.newTask(ctx, "Trip to $place", "trip", AgentLogic.tripSteps(trip.copy(destination = place)), env.uid)
                AgentStore.saveMeta(ctx, t.id, mapOf("dest" to dest.trim(), "from" to from.trim(), "start" to start.toString(), "end" to end.toString(),
                    "budget" to budget.trim(), "people" to people.trim(), "intl" to intl.toString()), env.uid)
                env.navigate("agent")
            }) { Text("Start planning") }
        }
    }
    picking?.let { which ->
        val st = rememberDatePickerState(initialSelectedDateMillis = if (which == "start") start else end)
        DatePickerDialog(onDismissRequest = { picking = null },
            confirmButton = { TextButton(onClick = {
                st.selectedDateMillis?.let { v -> val n = com.familyhub.app.ui.modules.localNoon(v); if (which == "start") { start = n; if (end < n) end = n } else end = n }
                picking = null }) { Text("OK") } },
            dismissButton = { TextButton(onClick = { picking = null }) { Text("Cancel") } }) { DatePicker(st) }
    }
}

/**
 * Opens [url] in the site's own app when it is installed ([pkg]), otherwise in the phone's browser. Job sites and
 * similar are not loaded in SARAH AI's browser: they block embedded browsers (D05: LinkedIn showed a blank page).
 */
fun openOutside(ctx: Context, url: String, pkg: String) {
    val uri = Uri.parse(url)
    if (uri.scheme != "https") { Toast.makeText(ctx, "That link is not secure, so it was not opened.", Toast.LENGTH_LONG).show(); return }
    val view = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
        if (pkg.isNotBlank() && installed(ctx, pkg)) { ctx.startActivity(Intent(view).setPackage(pkg)); return }
    } catch (_: Exception) { /* the app could not take this link: use the browser */ }
    try {
        // Make sure SARAH AI itself is not chosen, so the page opens in a real browser.
        val browsers = ctx.packageManager.queryIntentActivities(Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")), 0)
            .map { it.activityInfo.packageName }.filter { it != ctx.packageName }
        ctx.startActivity(if (browsers.isNotEmpty()) Intent(view).setPackage(browsers.first()) else view)
    } catch (e: Exception) {
        Toast.makeText(ctx, "No browser could open the page. Try again, or open $url yourself.", Toast.LENGTH_LONG).show()
    }
}
