package com.familyhub.app.ui.agent

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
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
    LaunchedEffect(Unit) { AgentStore.load(ctx) }
    val tasks by AgentStore.tasks.collectAsState()
    var mode by remember { mutableStateOf(AgentStore.mode(ctx)) }
    val active = tasks.filter { it.state !in setOf(TaskState.DONE, TaskState.CANCELLED) }
    val history = tasks.filter { it.state in setOf(TaskState.DONE, TaskState.CANCELLED) }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("AI tasks", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                GlassCard {
                    Column(Modifier.padding(16.dp)) {
                        Text("Agent mode", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Mode.values().forEach { m ->
                            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 2.dp)) {
                                RadioButton(selected = mode == m, onClick = { mode = m; AgentStore.setMode(ctx, m) })
                                Column { Text(m.label, fontWeight = FontWeight.SemiBold); Text(m.about, style = MaterialTheme.typography.bodySmall) }
                            }
                        }
                    }
                }
            }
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
            item { Text(if (active.isEmpty()) "Nothing running" else "Running and waiting for you", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
            items(active, key = { it.id }) { t -> TaskCard(env, t, mode) }
            if (history.isNotEmpty()) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("History", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        TextButton(onClick = { AgentStore.clearFinished(ctx) }) { Text("Clear") }
                    }
                }
                items(history, key = { it.id }) { t -> TaskCard(env, t, mode) }
            }
        }
    }
}

private val TIME = SimpleDateFormat("d MMM, h:mm a", Locale.getDefault())

@Composable
fun TaskCard(env: AppEnv, t: Task, mode: Mode) {
    val ctx = LocalContext.current
    fun save(n: Task) = AgentStore.upsert(ctx, n)
    // Steps that need no input run as soon as they are allowed to.
    LaunchedEffect(t.id, t.current, t.currentStep?.state, t.state) {
        val s = t.currentStep ?: return@LaunchedEffect
        if (t.state == TaskState.RUNNING && s.state == StepState.WAITING) save(AgentLogic.advance(t, mode, System.currentTimeMillis()))
        if (t.state == TaskState.RUNNING && s.state == StepState.RUNNING && (s.kind == StepKind.PREPARE || s.kind == StepKind.OPEN_PAGE || s.kind == StepKind.SAVE_RECORD)) {
            val r = runStep(ctx, env, t, s)
            save(if (r == null) AgentLogic.advance(AgentLogic.complete(t, "", System.currentTimeMillis()), mode, System.currentTimeMillis())
                 else AgentLogic.fail(t, r, System.currentTimeMillis()))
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
                        Text(s.title, fontWeight = if (i == t.current) FontWeight.SemiBold else FontWeight.Normal)
                        if (s.detail.isNotBlank()) Text(s.detail, style = MaterialTheme.typography.bodySmall)
                        if (s.note.isNotBlank()) Text(s.note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
            if (t.result.isNotBlank()) Text(t.result, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodyMedium)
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
                    else -> TextButton(onClick = { AgentStore.delete(ctx, t.id) }) { Text("Delete") }
                }
            }
        }
    }
}

private fun stateLabel(t: Task) = when (t.state) {
    TaskState.DRAFT -> "Draft"; TaskState.RUNNING -> "Working"; TaskState.PAUSED -> "Paused"; TaskState.NEEDS_YOU -> "Waiting for you"
    TaskState.DONE -> "Done"; TaskState.CANCELLED -> "Stopped"; TaskState.FAILED -> "Failed"
}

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
                Button(onClick = { AgentStore.upsert(ctx, AgentLogic.approve(t, System.currentTimeMillis())) }) { Text(if (s.kind.sensitive) "I'll do it now" else "Approve") }
                OutlinedButton(onClick = {
                    val steps = t.steps.toMutableList().also { it[t.current] = s.copy(state = StepState.SKIPPED, note = "Skipped by you") }
                    AgentStore.upsert(ctx, AgentLogic.advance(t.copy(steps = steps, state = TaskState.RUNNING), mode, System.currentTimeMillis()))
                }) { Text("Skip") }
            }
        }
    }
}

/** For sensitive steps: the person did it in the service and reports what it showed. Nothing is claimed until then. */
@Composable
private fun DoneInServiceCard(env: AppEnv, t: Task, s: AgentLogic.Step, mode: Mode) {
    val ctx = LocalContext.current
    var said by remember { mutableStateOf("") }
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer), modifier = Modifier.padding(top = 8.dp).fillMaxWidth()) {
        Column(Modifier.padding(12.dp)) {
            if (s.kind == StepKind.CONFIRM_RESULT) {
                Text("What did the ${if (t.workflow == "cab") "app" else "site"} show?", fontWeight = FontWeight.Bold)
                if (t.workflow == "trip") Text("For example: IndiGo 6E-123, 12 Dec, PNR ABC123. Save tickets in Documents.", style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(said, { said = it }, Modifier.fillMaxWidth(), placeholder = { Text(if (t.workflow == "cab") "For example: driver Ravi, 6 min away" else "For example: Application submitted") })
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                    Button(onClick = {
                        val note = "You confirmed: " + said.ifBlank { if (t.workflow == "cab") "ride booked" else "application submitted" }
                        AgentStore.upsert(ctx, AgentLogic.complete(t, note, System.currentTimeMillis()))
                        if (t.workflow == "job") markJob(ctx, t, "Applied")
                    }) { Text(when (t.workflow) { "cab", "trip" -> "It's booked"; else -> "It was submitted" }) }
                    OutlinedButton(onClick = {
                        AgentStore.upsert(ctx, AgentLogic.fail(t, "Not completed: " + said.ifBlank { "you said it did not go through" }, System.currentTimeMillis()))
                    }) { Text("It didn't go through") }
                }
            } else {
                Text("Your turn in the ${if (t.workflow == "cab") "app" else "site"}", fontWeight = FontWeight.Bold)
                Text(s.detail)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                    Button(onClick = { AgentStore.upsert(ctx, AgentLogic.advance(AgentLogic.complete(t, "", System.currentTimeMillis()), mode, System.currentTimeMillis())) }) { Text("I've done it") }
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
    if (plugin != null && !com.familyhub.app.core.platform.Plugins.enabled(ctx, plugin)) return "This agent is turned off in Plugins"
    return when {
        s.kind == StepKind.PREPARE -> null
        s.kind == StepKind.OPEN_PAGE -> reopen(ctx, env, t)
        s.kind == StepKind.SAVE_RECORD && t.workflow == "trip" -> saveTripStep(ctx, env, t, s)
        else -> null
    }
}

/** The calendar, finance and document agents' saves for a trip; each is recorded in the audit log. */
private suspend fun saveTripStep(ctx: Context, env: AppEnv, t: Task, s: AgentLogic.Step): String? {
    val m = AgentStore.meta(ctx, t.id)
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
                val mm = AgentStore.meta(ctx, t.id)
                val q = ("Flights " + (if (mm["from"].isNullOrBlank()) "" else "from ${mm["from"]} ") + "to ${mm["dest"]} " +
                    java.text.SimpleDateFormat("d MMM", Locale.US).format(Date(mm["start"]?.toLongOrNull() ?: System.currentTimeMillis()))).trim()
                env.navigate("browser:https://www.google.com/travel/flights?q=" + enc(q))
                null
            }
            "job" -> {
                val url = t.steps.getOrNull(2)?.detail.orEmpty()
                env.navigate("browser:" + if (url.startsWith("http")) url else "https://www.linkedin.com/jobs/search/?keywords=" + enc(t.title.removePrefix("Apply: ")))
                null
            }
            else -> null
        }
    } catch (e: Exception) { e.message ?: "Could not open" }
}

private fun markJob(ctx: Context, t: Task, status: String) {
    val key = t.title.removePrefix("Apply: ")
    AgentStore.saveJobs(ctx, AgentStore.jobs(ctx).map {
        if ("${it.role} at ${it.company}" == key) it.copy(status = status, appliedAt = if (status == "Applied") System.currentTimeMillis() else it.appliedAt) else it
    })
}

@Composable
private fun CoverNote(env: AppEnv, t: Task) {
    val ctx = LocalContext.current
    val key = t.title.removePrefix("Apply: ")
    val job = remember { AgentStore.jobs(ctx).firstOrNull { "${it.role} at ${it.company}" == key } }
    val profile = remember { AgentStore.profile(ctx, env.uid) }
    var text by remember { mutableStateOf(job?.let { AgentLogic.coverNote(profile, it) } ?: "") }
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
    var pickup by remember { mutableStateOf("") }
    var drop by remember { mutableStateOf(initialDrop) }
    var service by remember { mutableStateOf(initialService) }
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
                AgentStore.newTask(ctx, "Cab with ${service.replaceFirstChar { it.uppercase() }} to $drop", "cab", AgentLogic.cabSteps(c))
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun JobsAgentScreen(env: AppEnv) {
    val ctx = LocalContext.current
    var jobs by remember { mutableStateOf(AgentStore.jobs(ctx)) }
    var company by remember { mutableStateOf("") }
    var role by remember { mutableStateOf("") }
    var url by remember { mutableStateOf("") }
    var warn by remember { mutableStateOf("") }
    val profile = remember { AgentStore.profile(ctx, env.uid) }
    val gaps = AgentLogic.profileGaps(profile)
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
                FilledTonalButton(modifier = Modifier.fillMaxWidth(), onClick = {
                    val k = profile["roles"].orEmpty().ifBlank { profile["headline"].orEmpty() }
                    val l = profile["locations"].orEmpty().ifBlank { profile["location"].orEmpty() }
                    env.navigate("browser:https://www.linkedin.com/jobs/search/?keywords=" + enc(k) + (if (l.isNotBlank()) "&location=" + enc(l) else ""))
                }) { Icon(Icons.Outlined.Search, null); Spacer(Modifier.width(6.dp)); Text("Search jobs on LinkedIn") }
                Text("Sign in to LinkedIn yourself in the browser. SARAH AI does not get around LinkedIn's limits, CAPTCHAs or codes, and never applies by itself.",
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
                            else { jobs = listOf(j) + jobs; AgentStore.saveJobs(ctx, jobs); company = ""; role = ""; url = "" }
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
                                AgentStore.newTask(ctx, "Apply: ${j.role} at ${j.company}", "job", AgentLogic.jobSteps(j))
                                jobs = jobs.map { if (it == j) it.copy(status = "Preparing") else it }; AgentStore.saveJobs(ctx, jobs)
                                env.navigate("agent")
                            }) { Text("Prepare application") }
                            Box {
                                TextButton(onClick = { open = true }) { Text("Status") }
                                DropdownMenu(open, { open = false }) {
                                    AgentLogic.JOB_STATUSES.forEach { st -> DropdownMenuItem(text = { Text(st) }, onClick = {
                                        open = false
                                        jobs = jobs.map { if (it == j) it.copy(status = st, appliedAt = if (st == "Applied" && it.appliedAt == 0L) System.currentTimeMillis() else it.appliedAt) else it }
                                        AgentStore.saveJobs(ctx, jobs)
                                    }) }
                                    DropdownMenuItem(text = { Text("Remove") }, onClick = { open = false; jobs = jobs - j; AgentStore.saveJobs(ctx, jobs) })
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
    val scope = rememberCoroutineScope()
    val values = remember { mutableStateMapOf<String, String>().also { it.putAll(AgentStore.profile(ctx, env.uid)) } }
    var importingResume by remember { mutableStateOf(false) }
    val resumePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            scope.launch {
                importingResume = true
                val parsed = withContext(Dispatchers.IO) {
                    runCatching {
                        PDFBoxResourceLoader.init(ctx.applicationContext)
                        ctx.contentResolver.openInputStream(uri)?.use { input ->
                            PDDocument.load(input).use { pdf -> PDFTextStripper().getText(pdf).take(18000) }
                        }.orEmpty()
                    }.getOrElse { "" }
                }
                importingResume = false
                if (parsed.isBlank()) Toast.makeText(ctx, "Could not read this PDF. Try a text-based PDF.", Toast.LENGTH_LONG).show()
                else {
                    values["resumeText"] = parsed
                    values["resumeName"] = uri.lastPathSegment?.substringAfterLast('/')?.take(100) ?: "Resume PDF"
                    Toast.makeText(ctx, "Resume text extracted and ready to save", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Career profile", env.onBack)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Your career profile and resume are encrypted on this phone and never shared with your family. When you ask SARAH AI to help with jobs or forms, relevant saved details may be sent to your configured AI provider to complete that task.",
                style = MaterialTheme.typography.bodySmall)
            AgentStore.PROFILE_FIELDS.forEach { (k, label) ->
                OutlinedTextField(values[k] ?: "", { values[k] = it }, Modifier.fillMaxWidth(), label = { Text(label) },
                    singleLine = k !in setOf("experience", "skills", "education"), minLines = if (k == "experience") 3 else 1)
            }
            Text("Resume for SARAH AI", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(values["resumeName"]?.takeIf { it.isNotBlank() }?.let { "Selected: $it" } ?: "No resume saved yet", style = MaterialTheme.typography.bodySmall)
            OutlinedButton(onClick = { resumePicker.launch(arrayOf("application/pdf")) }, enabled = !importingResume, modifier = Modifier.fillMaxWidth()) {
                Icon(Icons.Outlined.UploadFile, null); Spacer(Modifier.width(8.dp)); Text(if (importingResume) "Reading PDF…" else "Upload resume PDF")
            }
            if (importingResume) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (!values["resumeText"].isNullOrBlank()) {
                Text("Resume text extracted (${values["resumeText"]?.length ?: 0} characters). It is encrypted with your career profile on this phone and used as context only when you start a relevant agent task.", style = MaterialTheme.typography.bodySmall)
                TextButton(onClick = { values.remove("resumeText"); values.remove("resumeName") }) { Text("Remove saved resume") }
            }
            Button(onClick = { AgentStore.saveProfile(ctx, env.uid, values.toMap()); Toast.makeText(ctx, "Career profile and resume saved securely on this phone", Toast.LENGTH_SHORT).show(); env.onBack() },
                modifier = Modifier.fillMaxWidth()) { Text("Save") }
            TextButton(onClick = { AgentStore.saveProfile(ctx, env.uid, emptyMap()); values.clear() }) { Text("Delete my career profile") }
        }
    }
}


// ---------- Trip planner (several agents) ----------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TripAgentScreen(env: AppEnv, initialDest: String = "") {
    val ctx = LocalContext.current
    var dest by remember { mutableStateOf(initialDest) }
    var from by remember { mutableStateOf("") }
    var budget by remember { mutableStateOf("") }
    var people by remember { mutableStateOf("2") }
    var intl by remember { mutableStateOf(false) }
    val today = com.familyhub.app.ui.modules.noonToday()
    var start by remember { mutableLongStateOf(today + 7 * 86_400_000L) }
    var end by remember { mutableLongStateOf(today + 10 * 86_400_000L) }
    var picking by remember { mutableStateOf<String?>(null) }
    val df = remember { SimpleDateFormat("EEE d MMM yyyy", Locale.getDefault()) }
    val trip = AgentLogic.Trip(dest, start, end, budget.toDoubleOrNull(), people.toIntOrNull() ?: 0)
    val problems = AgentLogic.tripProblems(trip)
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Plan a trip", env.onBack)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("The travel, calendar, finance and document agents work together: the trip goes on the calendar, a budget reminder and a packing list are made, and flights open for you to compare. You book and pay on the site yourself.",
                style = MaterialTheme.typography.bodyMedium)
            OutlinedTextField(dest, { dest = it }, Modifier.fillMaxWidth(), label = { Text("Destination") }, singleLine = true)
            OutlinedTextField(from, { from = it }, Modifier.fillMaxWidth(), label = { Text("From (optional)") }, singleLine = true)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { picking = "start" }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Text("Leave " + df.format(Date(start))) }
                OutlinedButton(onClick = { picking = "end" }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 6.dp)) { Text("Back " + df.format(Date(end))) }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(people, { people = it }, Modifier.weight(1f), label = { Text("Travellers") }, singleLine = true)
                OutlinedTextField(budget, { budget = it }, Modifier.weight(1f), label = { Text("Budget ₹ (optional)") }, singleLine = true)
            }
            Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(intl, { intl = it }); Text("Outside India") }
            problems.forEach { Text(it, color = MaterialTheme.colorScheme.error) }
            Button(enabled = problems.isEmpty(), modifier = Modifier.fillMaxWidth(), onClick = {
                val t = AgentStore.newTask(ctx, "Trip to $dest", "trip", AgentLogic.tripSteps(trip))
                AgentStore.saveMeta(ctx, t.id, mapOf("dest" to dest.trim(), "from" to from.trim(), "start" to start.toString(), "end" to end.toString(),
                    "budget" to budget.trim(), "people" to people.trim(), "intl" to intl.toString()))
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
