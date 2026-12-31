package com.familyhub.app.ui.platform

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.agent.AgentStore
import com.familyhub.app.core.agent.AgentIntents
import com.familyhub.app.core.agent.TaskSuggester
import com.familyhub.app.core.theme.BrandColors
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.hub.homeSpaceRecords
import com.familyhub.app.ui.hub.spaceRecords
import com.familyhub.app.ui.modules.allAlerts
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.memberAlerts
import com.familyhub.app.ui.modules.profileAlerts
import com.familyhub.app.ui.modules.str
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder

/**
 * "Do it for me", everywhere: the AI chat, the Search-or-ask box and Home suggestions all send tasks here.
 * A task opens the right agent (cab, trip, jobs, web agent) and is listed in Tasks with its status.
 */
object AgentRouting {
    private var prompt: Pair<String, String>? = null
    /** A question handed from the Search-or-ask box to the AI chat (read once). */
    @Synchronized fun handPrompt(uid: String, q: String) { prompt = if (uid.isBlank()) null else uid to q }
    @Synchronized fun takePrompt(uid: String): String? = prompt.also { prompt = null }?.takeIf { it.first == uid }?.second

    private fun places(env: AppEnv): List<Triple<String, String, String>> =
        env.data["items"].orEmpty().filter { it.str("type") == "place" && !it.bool("isDeleted") }
            .map { Triple(it.str("title"), it.str("category"), it.str("address")) }

    /** The agent route for a request, and the line the chat shows; null when it is a question, not a task. */
    fun routeFor(env: AppEnv, text: String, ctx: Context? = null): Pair<String, String>? {
        val i = AgentIntents.classify(text)
        val r = when (i.kind) {
            AgentIntents.Kind.CAB -> {
                val addr = AgentIntents.matchPlace(i.target, places(env))
                val drop = addr ?: i.target
                "cab:${i.service}|$drop" to ("Opening the cab agent" + (if (drop.isNotBlank()) " to ${if (addr != null) "${i.target} ($addr)" else drop}" else "") +
                    ". It fills in the ride and stops for you to confirm the booking in ${i.service.replaceFirstChar { it.uppercase() }}.")
            }
            AgentIntents.Kind.TRIP -> "trip:${i.target}" to "Opening the trip planner${if (i.target.isNotBlank()) " for ${i.target}" else ""}."
            AgentIntents.Kind.JOB -> "agent_jobs" to "Opening the jobs agent. It finds and prepares applications, and you send each one."
            AgentIntents.Kind.WEB -> "webagent:${i.goal}" to "On it. The web agent is doing this in the browser; you can watch, pause or take over. It stops before paying, booking or sending."
            AgentIntents.Kind.AI_APP -> "browser:${AgentIntents.aiAppUrl(i.service, i.goal)}" to "Opening ${i.service.replaceFirstChar { it.uppercase() }} with your own account."
            AgentIntents.Kind.NONE -> null
        } ?: return null
        AgentTaskStore.add(ctx ?: return r, env.uid, text, r.first)
        com.familyhub.app.core.theme.Haptics.success(ctx)
        return r
    }

    /** What is coming up, for proactive suggestions. Health alerts (periods, medicines) are left out. */
    fun signals(env: AppEnv, familyView: Boolean? = null): List<TaskSuggester.Signal> {
        val out = ArrayList<TaskSuggester.Signal>()
        val data = familyView?.let { env.spaceRecords(it) } ?: env.data
        val pl = places(env.copy(data = data))
        data["events"].orEmpty().filter { !it.bool("isDeleted") }.forEach { e ->
            val t = e.lng("startTimeMillis") ?: return@forEach
            val title = e.str("title")
            val place = pl.firstOrNull { title.contains(it.first, true) && it.first.length > 2 }?.third.orEmpty()
            out.add(TaskSuggester.Signal("event", title, t, place, e.str("category")))
        }
        data["trips"].orEmpty().filter { !it.bool("isDeleted") }.forEach { t ->
            val d = t.str("destination"); val s = t.lng("startDateMillis") ?: return@forEach
            if (d.isNotBlank()) out.add(TaskSuggester.Signal("trip", "your trip to $d", s, d))
        }
        val alerts = allAlerts(data) +
            (if (familyView != true) profileAlerts(env.userDoc) else emptyList()) +
            (if (familyView != false) memberAlerts(env.members, env.uid) else emptyList())
        for (a in alerts) {
            val kind = when {
                a.route in setOf("periods", "medicines", "health", "vitals") -> null
                a.route == "profile" -> "expiry"
                a.label == "Birthday" -> "birthday"
                a.route in setOf("subscriptions", "insurance", "vehicles") || a.label.contains("renew", true) || a.label.contains("subscription", true) -> "renewal"
                a.route == "due_calendar" -> "bill"
                else -> null
            } ?: continue
            out.add(TaskSuggester.Signal(kind, a.title, a.dateMillis))
        }
        return out
    }

    fun suggestions(ctx: Context, env: AppEnv, max: Int = 6, familyView: Boolean? = null): List<TaskSuggester.Suggestion> {
        val repeats = if (familyView == true) emptyList() else AgentTaskStore.dueRepeats(ctx, env.uid)
        val scope = familyView?.let { if (it) "family:${env.familyId}" else "personal" }
        val dismissed = AgentTaskStore.dismissed(ctx, env.uid, scope)
        val due = repeats.map { r ->
            TaskSuggester.Suggestion("rep:${r.goal}:${r.lastAt}", r.goal, if (r.everyDays == 1) "Your daily task" else "Your weekly task", r.route, "repeat")
        }
        val contextual = TaskSuggester.suggest(signals(env, familyView), System.currentTimeMillis(), dismissed, max)
        return (due.filterNot { it.id in dismissed } + contextual).take(max)
    }

    fun run(ctx: Context, env: AppEnv, s: TaskSuggester.Suggestion, dismissScope: String? = null) {
        if (s.id.startsWith("rep:")) AgentTaskStore.ranRepeat(ctx, env.uid, s.title)
        AgentTaskStore.add(ctx, env.uid, s.title, s.route)
        AgentTaskStore.dismiss(ctx, env.uid, s.id, dismissScope)
        env.navigate(s.route)
    }
}

/** Your agent tasks on this phone: what ran, what is waiting for you and what finished. */
object AgentTaskStore {
    data class Task(val id: Long, val goal: String, val route: String, val status: String, val note: String, val at: Long)
    private const val ACTIVITY = "browser_activity"
    private fun read(c: Context, uid: String, key: String) =
        AgentStore.meta(c, ACTIVITY, uid)[key] ?: "[]"

    private fun write(c: Context, uid: String, key: String, value: String) {
        AgentStore.saveMeta(c, ACTIVITY, AgentStore.meta(c, ACTIVITY, uid) + (key to value), uid)
        version.value++
    }
    val version = mutableStateOf(0)

    fun all(c: Context, uid: String): List<Task> = runCatching {
        val a = JSONArray(read(c, uid, "t"))
        (0 until a.length()).map { a.getJSONObject(it) }.map { Task(it.getLong("i"), it.getString("g"), it.optString("r"), it.optString("s"), it.optString("n"), it.optLong("a")) }
    }.getOrDefault(emptyList())

    private fun save(c: Context, uid: String, list: List<Task>) {
        // This is an encrypted per-account task history, not a transient preview. Persist every row
        // until the user removes it; a new task must not silently evict an older unfinished one.
        val a = JSONArray(); list.forEach { a.put(JSONObject().put("i", it.id).put("g", it.goal).put("r", it.route).put("s", it.status).put("n", it.note).put("a", it.at)) }
        write(c, uid, "t", a.toString())
    }

    @Synchronized
    fun add(c: Context, uid: String, goal: String, route: String, status: String = "started"): Long {
        val t = Task(System.currentTimeMillis(), goal, route, status, "", System.currentTimeMillis())
        save(c, uid, listOf(t) + all(c, uid)); return t.id
    }

    /** Updates the newest task with this goal (the web agent reports running, needs you, done or stopped). */
    @Synchronized
    fun update(c: Context, uid: String, goal: String, status: String, note: String = "") {
        val list = all(c, uid).toMutableList()
        val i = list.indexOfFirst { it.goal == goal || it.route == "webagent:$goal" }
        if (i < 0) list.add(0, Task(System.currentTimeMillis(), goal, "webagent:$goal", status, note, System.currentTimeMillis()))
        else list[i] = list[i].copy(status = status, note = note.ifBlank { list[i].note }, at = System.currentTimeMillis())
        save(c, uid, list)
        when (status) { "needs_you" -> com.familyhub.app.core.theme.Haptics.attention(c); "done" -> com.familyhub.app.core.theme.Haptics.success(c) }
    }

    @Synchronized
    fun remove(c: Context, uid: String, id: Long) = save(c, uid, all(c, uid).filter { it.id != id })

    /** Repeating tasks ("every day", "every week"). They are offered when due; the agent runs with you there. */
    data class Repeat(val goal: String, val route: String, val everyDays: Int, val lastAt: Long) {
        val nextAt: Long get() = TaskSuggester.nextOccurrence(lastAt, everyDays, java.time.ZoneId.systemDefault())
    }
    fun repeats(c: Context, uid: String): List<Repeat> = runCatching {
        val a = JSONArray(read(c, uid, "rep"))
        (0 until a.length()).map { a.getJSONObject(it) }.map { Repeat(it.getString("g"), it.getString("r"), it.getInt("d"), it.optLong("l")) }
    }.getOrDefault(emptyList())
    private fun saveRepeats(c: Context, uid: String, l: List<Repeat>) {
        val a = JSONArray(); l.take(30).forEach { a.put(JSONObject().put("g", it.goal).put("r", it.route).put("d", it.everyDays).put("l", it.lastAt)) }
        write(c, uid, "rep", a.toString())
    }
    @Synchronized
    fun setRepeat(c: Context, uid: String, goal: String, route: String, everyDays: Int) =
        saveRepeats(c, uid, repeats(c, uid).filter { it.goal != goal } + if (everyDays > 0) listOf(Repeat(goal, route, everyDays, System.currentTimeMillis())) else emptyList())
    fun repeatOf(c: Context, uid: String, goal: String): Int = repeats(c, uid).firstOrNull { it.goal == goal }?.everyDays ?: 0
    @Synchronized
    fun ranRepeat(c: Context, uid: String, goal: String) = saveRepeats(c, uid, repeats(c, uid).map { if (it.goal == goal) it.copy(lastAt = System.currentTimeMillis()) else it })
    fun dueRepeats(c: Context, uid: String, now: Long = System.currentTimeMillis()): List<Repeat> = repeats(c, uid).filter { now >= it.nextAt }
    fun homeSuggestionsEnabled(c: Context, uid: String, scope: String): Boolean = read(c, uid, "home:$scope") == "true"

    @Synchronized
    fun setHomeSuggestionsEnabled(c: Context, uid: String, scope: String, enabled: Boolean) =
        write(c, uid, "home:$scope", enabled.toString())

    fun dismissed(c: Context, uid: String, scope: String? = null): Set<String> {
        val array = JSONArray(read(c, uid, scope?.let { "dis:$it" } ?: "dis"))
        return (0 until array.length()).map { array.getString(it) }.toSet()
    }

    @Synchronized
    fun dismiss(c: Context, uid: String, id: String, scope: String? = null) {
        write(c, uid, scope?.let { "dis:$it" } ?: "dis", JSONArray((dismissed(c, uid, scope) + id).toList().takeLast(200)).toString())
    }
}

private fun iconFor(k: String): ImageVector = when (k) {
    "cab" -> Icons.Outlined.LocalTaxi; "bill" -> Icons.Outlined.ReceiptLong; "renew" -> Icons.Outlined.Autorenew
    "gift" -> Icons.Outlined.CardGiftcard; "doc" -> Icons.Outlined.Badge; "trip" -> Icons.Outlined.FlightTakeoff; "repeat" -> Icons.Outlined.Repeat
    else -> Icons.Outlined.AutoAwesome
}

/** "Suggested for you" on Home: tasks ALZÉRA can do before you ask. */
@Composable
fun SuggestedTasksCard(env: AppEnv, familyView: Boolean) {
    if (env.uid.isBlank()) return
    val ctx = LocalContext.current
    val version by AgentTaskStore.version
    val key = if (familyView) "family:${env.familyId}" else "personal"
    val enabled = remember(env.uid, key, version) { AgentTaskStore.homeSuggestionsEnabled(ctx, env.uid, key) }
    val suggestions = remember(env.uid, key, env.data, env.userDoc, env.members, version, enabled) {
        if (enabled) AgentRouting.suggestions(ctx, env, max = 3, familyView = familyView) else emptyList()
    }
    GlassCard {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Proactive suggestions", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Switch(checked = enabled, onCheckedChange = { AgentTaskStore.setHomeSuggestionsEnabled(ctx, env.uid, key, it) },
                    modifier = Modifier.padding(start = 8.dp).semantics { contentDescription = "Proactive suggestions" })
            }
            if (!enabled) Text("Show suggestions based on this space's records on this device.", style = MaterialTheme.typography.bodySmall)
            else if (suggestions.isEmpty()) Text("No suggestions for this space right now.", style = MaterialTheme.typography.bodySmall)
            suggestions.forEach { suggestion ->
                SuggestionRow(suggestion, { AgentRouting.run(ctx, env, suggestion, key) }, { AgentTaskStore.dismiss(ctx, env.uid, suggestion.id, key) })
            }
        }
    }
}

@Composable
private fun SuggestionRow(s: TaskSuggester.Suggestion, onRun: () -> Unit, onDismiss: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(36.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary), contentAlignment = Alignment.Center) {
            Icon(iconFor(s.icon), null, tint = MaterialTheme.colorScheme.onPrimary, modifier = Modifier.size(18.dp))
        }
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text(s.title, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
            Text(s.why, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
        }
        IconButton(onClick = onDismiss, modifier = Modifier.size(36.dp)) { Icon(Icons.Outlined.Close, "Not now: ${s.title}", modifier = Modifier.size(16.dp)) }
        FilledTonalButton(onClick = onRun, contentPadding = PaddingValues(horizontal = 12.dp)) { Text(com.familyhub.app.core.theme.Lang.t("Do it", "करो")) }
    }
}

/** Tasks: suggested, needs you, running and done, like a personal agent's to-do list. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AgentTasksScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val v by AgentTaskStore.version
    val tasks = remember(env.uid, v) { AgentTaskStore.all(ctx, env.uid) }
    val repeats = remember(env.uid, v) { AgentTaskStore.repeats(ctx, env.uid) }
    val sugg = remember(env.uid, env.data, v) { AgentRouting.suggestions(ctx, env) }
    var ask by remember(env.uid) { mutableStateOf("") }
    fun go(q: String) {
        if (q.isBlank()) return
        val r = AgentRouting.routeFor(env, q, ctx)
        if (r != null) env.navigate(r.first) else { AgentTaskStore.add(ctx, env.uid, q, "webagent:$q"); env.navigate("webagent:$q") }
        ask = ""
    }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("SARAH Companion", env.onBack)
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AssistChip(onClick = { env.navigate("projects") }, label = { Text("Goals and projects") })
                    AssistChip(onClick = { env.navigate("ai_memory") }, label = { Text("What SARAH remembers") })
                    AssistChip(onClick = { env.navigate("approvals") }, label = { Text("Approvals") })
                }
                OutlinedTextField(ask, { ask = it }, Modifier.fillMaxWidth(), placeholder = { Text("Give me a task, for example \"book cab to office\"") },
                    leadingIcon = { Icon(Icons.Outlined.SmartToy, null) }, singleLine = true,
                    trailingIcon = { IconButton(onClick = { go(ask) }, enabled = ask.isNotBlank()) { Icon(Icons.Outlined.ArrowUpward, "Start task") } },
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go), keyboardActions = KeyboardActions(onGo = { go(ask) }))
                Text("The agent works on your phone, in SARAH AI's browser, and you can watch it. It always stops before paying, booking, submitting or sending.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp))
            }
            if (sugg.isNotEmpty()) {
                item { Section("Suggested for you") }
                items(sugg, key = { it.id }) { s -> GlassCard { Box(Modifier.padding(horizontal = 12.dp)) { SuggestionRow(s, { AgentRouting.run(ctx, env, s) }, { AgentTaskStore.dismiss(ctx, env.uid, s.id) }) } } }
            }
            if (repeats.isNotEmpty()) {
                item { Section("Scheduled") }
                items(repeats, key = { "schedule:${it.goal}" }) { repeat ->
                    GlassCard {
                        Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(repeat.goal, fontWeight = FontWeight.Medium)
                                val label = java.text.DateFormat.getDateTimeInstance().format(java.util.Date(repeat.nextAt))
                                Text("Suggested after $label when you open SARAH", style = MaterialTheme.typography.labelSmall)
                            }
                            TextButton(onClick = { AgentTaskStore.setRepeat(ctx, env.uid, repeat.goal, repeat.route, 0) }) {
                                Text("Stop repeating")
                            }
                        }
                    }
                }
            }
            val groups = listOf("needs_you" to "Needs you", "running" to "Running", "started" to "Started", "done" to "Done", "stopped" to "Stopped")
            for ((st, label) in groups) {
                val g = tasks.filter { it.status == st }
                if (g.isEmpty()) continue
                item { Section(label) }
                items(g, key = { it.id }) { t -> TaskRow(t, AgentTaskStore.repeatOf(ctx, env.uid, t.goal), onOpen = { env.navigate(t.route.ifBlank { "webagent:${t.goal}" }) },
                    onRemove = { AgentTaskStore.remove(ctx, env.uid, t.id) }, onRepeat = { d -> AgentTaskStore.setRepeat(ctx, env.uid, t.goal, t.route.ifBlank { "webagent:${t.goal}" }, d) }) }
            }
            if (tasks.isEmpty() && sugg.isEmpty() && repeats.isEmpty()) item {
                Text("No tasks yet. Type one above, or say it in Search or ask on Home.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable private fun Section(t: String) = Text(t, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 4.dp))

@Composable
private fun TaskRow(t: AgentTaskStore.Task, repeat: Int, onOpen: () -> Unit, onRemove: () -> Unit, onRepeat: (Int) -> Unit) {
    var menu by remember { mutableStateOf(false) }
    GlassCard(onClick = onOpen) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(when (t.status) { "done" -> Icons.Outlined.CheckCircle; "needs_you" -> Icons.Outlined.PanTool; "stopped" -> Icons.Outlined.StopCircle; else -> Icons.Outlined.Autorenew },
                null, tint = when (t.status) { "done" -> Color(0xFF30D158); "needs_you" -> Color(0xFFFF9F0A); else -> MaterialTheme.colorScheme.primary })
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(t.goal, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (t.note.isNotBlank()) Text(t.note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Box {
                IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.Repeat, if (repeat == 0) "Repeat this task" else "Repeats every ${if (repeat == 1) "day" else "week"}",
                    tint = if (repeat > 0) MaterialTheme.colorScheme.primary else LocalContentColor.current, modifier = Modifier.size(18.dp)) }
                DropdownMenu(menu, { menu = false }) {
                    listOf(0 to "Don't repeat", 1 to "Every day", 7 to "Every week").forEach { (d, l) ->
                        DropdownMenuItem(text = { Text(l + if (d == repeat) " ✓" else "") }, onClick = { menu = false; onRepeat(d) })
                    }
                }
            }
            IconButton(onClick = onRemove) { Icon(Icons.Outlined.Close, "Remove task", modifier = Modifier.size(18.dp)) }
        }
    }
}

/** Search or ask: one box for everything. Ask the AI, have the agent do it, search Google or find it in ALZÉRA. */
@Composable
fun OmniScreen(env: AppEnv) {
    val ctx = LocalContext.current
    var q by remember(env.uid) { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    val intent = remember(q) { AgentIntents.classify(q) }
    fun ask() { AgentRouting.handPrompt(env.uid, q); env.navigate("ai_tab") }
    // Speak instead of typing (Android's own speech recogniser; English, Hindi and Hinglish).
    val voice = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult()) { r ->
        r.data?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let { q = it }
    }
    fun doIt() { val r = AgentRouting.routeFor(env, q, ctx); if (r != null) env.navigate(r.first) else { AgentTaskStore.add(ctx, env.uid, q, "webagent:$q"); env.navigate("webagent:$q") } }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(com.familyhub.app.core.theme.Lang.w("Search or ask"), env.onBack)
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth().focusRequester(focus), singleLine = true,
                placeholder = { Text("Ask, search or give me a task") }, leadingIcon = { Icon(Icons.Outlined.AutoAwesome, null) },
                trailingIcon = { IconButton(onClick = {
                    runCatching { voice.launch(android.content.Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                        .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
                        .putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT, "Ask or give a task")) }
                        .onFailure { android.widget.Toast.makeText(ctx, "Voice input is not available on this phone.", android.widget.Toast.LENGTH_SHORT).show() }
                }) { Icon(Icons.Outlined.Mic, "Speak") } },
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
                keyboardActions = KeyboardActions(onGo = { if (q.isNotBlank()) { if (intent.kind != AgentIntents.Kind.NONE) doIt() else ask() } }))
            if (q.isBlank()) {
                Text("Try", style = MaterialTheme.typography.labelLarge)
                listOf("book cab to office", "find the cheapest flight to Delhi on Friday", "plan a trip to Goa", "how much did I spend on food this month", "ask chatgpt to write a birthday wish")
                    .forEach { ex -> AssistChip(onClick = { q = ex }, label = { Text(ex) }) }
            } else {
                if (intent.kind != AgentIntents.Kind.NONE) OmniRow(Icons.Outlined.SmartToy, "Do it for me", when (intent.kind) {
                    AgentIntents.Kind.CAB -> "Cab agent" + if (intent.target.isNotBlank()) " to ${intent.target}" else ""
                    AgentIntents.Kind.TRIP -> "Trip planner"; AgentIntents.Kind.JOB -> "Jobs agent"
                    AgentIntents.Kind.AI_APP -> "Your own ${intent.service} account"; else -> "Web agent in the browser"
                }, true) { doIt() }
                OmniRow(Icons.Outlined.AutoAwesome, "Ask AI", "Answered with your data and the web", intent.kind == AgentIntents.Kind.NONE) { ask() }
                if (intent.kind == AgentIntents.Kind.NONE) OmniRow(Icons.Outlined.SmartToy, "Do it for me", "The web agent tries it in the browser", false) { doIt() }
                OmniRow(Icons.Outlined.Search, "Search Google", q, false) { env.navigate("browser:https://www.google.com/search?q=" + URLEncoder.encode(q, "UTF-8")) }
                OmniRow(Icons.Outlined.Inventory2, "Find in SARAH AI", "Your records, notes and documents", false) { env.navigate("search") }
                Text("Your own AI accounts", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("chatgpt" to "ChatGPT", "claude" to "Claude", "gemini" to "Gemini").forEach { (k, n) ->
                        AssistChip(onClick = { env.navigate("browser:" + AgentIntents.aiAppUrl(k, q)) }, label = { Text("Ask $n") })
                    }
                }
            }
        }
    }
}

@Composable
private fun OmniRow(icon: ImageVector, title: String, sub: String, primary: Boolean, onClick: () -> Unit) {
    Surface(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).clickable(onClick = onClick),
        color = if (primary) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f), shape = MaterialTheme.shapes.large) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null); Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(title, fontWeight = FontWeight.SemiBold)
                Text(sub, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Icon(Icons.Outlined.ChevronRight, null)
        }
    }
}
