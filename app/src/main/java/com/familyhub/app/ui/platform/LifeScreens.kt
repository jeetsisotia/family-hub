package com.familyhub.app.ui.platform

import android.content.Context
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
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
import com.familyhub.app.core.ai.AiRouter
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.ai.GeminiClient
import com.familyhub.app.core.platform.AuditLog
import com.familyhub.app.core.platform.Decisions
import com.familyhub.app.core.platform.EmergencyStop
import com.familyhub.app.core.platform.Learning
import com.familyhub.app.core.platform.Plugins
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.money.inr
import com.familyhub.app.ui.modules.allAlerts
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.startOfDay
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val DAYF = SimpleDateFormat("EEE d MMM", Locale.getDefault())

// ---------- Family command centre ----------

@Composable
fun CommandCentreScreen(env: AppEnv) {
    val approvals by key(env.uid, env.familyId) {
        remember(env.repo) { env.repo.observeFamilyApprovals(env.familyId, env.uid) }.collectAsState(initial = emptyList())
    }
    val now = System.currentTimeMillis()
    val today = startOfDay(now)
    val events = env.data["events"].orEmpty().filter { !it.bool("isDeleted") && (it.lng("startTimeMillis") ?: 0L) in today until today + 86_400_000L }
    val openTasks = env.data["tasks"].orEmpty().count { it.str("type") == "TASK" && !it.bool("isCompleted") && !it.bool("isDeleted") }
    val week = remember(env.data) { runCatching { allAlerts(env.data) }.getOrDefault(emptyList()).filter { it.dateMillis <= now + 7 * 86_400_000L } }
    val decisions = env.data["items"].orEmpty().count { it.str("type") == "decision" && it.str("status") != "Decided" && !it.bool("isDeleted") }
    val pending = approvals.count { it.str("status") == "pending" }
    val waiting = env.members.count { it.status == "PENDING_APPROVAL" }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Family command centre", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                GlassCard { Column(Modifier.padding(16.dp)) {
                    Text(env.family.name.ifBlank { "Your family" }, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text("${env.members.count { it.status == "ACTIVE" }} members" + if (waiting > 0) " · $waiting waiting to join" else "", style = MaterialTheme.typography.bodySmall)
                } }
            }
            item {
                val stats = listOf(
                    Triple("Today", "${events.size} event(s)", "calendar"), Triple("Open tasks", "$openTasks", "home_hub"),
                    Triple("Due this week", "${week.size}", "alerts_hub"), Triple("Requests", "$pending waiting", "approvals"),
                    Triple("Decisions", "$decisions open", "decisions"), Triple("Inbox", "Bills, notices, shares", "family_inbox"))
                stats.chunked(2).forEach { row ->
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(vertical = 5.dp)) {
                        row.forEach { (t, v, r) ->
                            GlassCard(modifier = Modifier.weight(1f), onClick = { env.navigate(if (r == "alerts_hub") "reminders_hub" else r) }) {
                                Column(Modifier.padding(14.dp)) { Text(t, style = MaterialTheme.typography.labelLarge); Text(v, fontWeight = FontWeight.Bold) }
                            }
                        }
                    }
                }
            }
            if (events.isNotEmpty()) item {
                GlassCard { Column(Modifier.padding(14.dp)) {
                    Text("Today", fontWeight = FontWeight.Bold)
                    events.forEach { Text("• " + it.str("title")) }
                } }
            }
            item {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("settle" to "Settle up", "chats" to "Chats", "safety" to "Safety", "activity" to "Activity", "children" to "Children", "shared_with_me" to "Shared by members", "agent_trip" to "Plan a trip")
                        .forEach { (r, t) -> AssistChip(onClick = { env.navigate(r) }, label = { Text(t) }) }
                }
            }
        }
    }
}

// ---------- Family inbox ----------

@Composable
fun FamilyInboxScreen(env: AppEnv) {
    val approvals by key(env.uid, env.familyId) {
        remember(env.repo) { env.repo.observeFamilyApprovals(env.familyId, env.uid) }.collectAsState(initial = emptyList())
    }
    val shared by key(env.uid, env.familyId) {
        remember(env.repo) { env.repo.observeSharedCopies(env.familyId, env.uid) }.collectAsState(initial = emptyList())
    }
    val now = System.currentTimeMillis()
    data class InboxRow(val at: Long, val kind: String, val title: String, val sub: String, val route: String)
    val rows = remember(env.data, approvals, shared) {
        val out = ArrayList<InboxRow>()
        runCatching { allAlerts(env.data) }.getOrDefault(emptyList()).filter { it.dateMillis <= now + 14 * 86_400_000L }
            .forEach { out.add(InboxRow(it.dateMillis, if (it.overdue) "Overdue" else "Due", it.title, it.label + " · " + DAYF.format(Date(it.dateMillis)), it.route)) }
        env.data["items"].orEmpty().filter { it.str("type") == "notice" && !it.bool("isDeleted") }
            .forEach { out.add(InboxRow(it.lng("createdAt") ?: 0L, "Notice", it.str("title"), it.str("notes").take(80), "notices")) }
        approvals.filter { it.str("status") == "pending" }.forEach { out.add(InboxRow((it["createdAt"] as? Number)?.toLong() ?: 0L, "Request", it.str("title"), "From " + it.str("requesterName"), "approvals")) }
        shared.filter { !it.bool("isDeleted") && it.str("ownerUid") != env.uid }.take(20).forEach { out.add(InboxRow((it["createdAt"] as? Number)?.toLong() ?: 0L, "Shared", it.str("title").ifBlank { it.str("type") }, "By " + it.str("ownerName"), "shared_with_me")) }
        env.members.filter { it.status == "PENDING_APPROVAL" }.forEach { out.add(InboxRow(now, "Invitation", it.name.ifBlank { "Someone" } + " wants to join", "Approve in Members", "family")) }
        out.sortedWith(compareBy<InboxRow>({ it.kind != "Overdue" }, { it.kind != "Request" }, { -it.at }))
    }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Family inbox", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            item { Text("Bills and renewals due soon, notices, requests, invitations and what members shared, in one list.", style = MaterialTheme.typography.bodySmall) }
            if (rows.isEmpty()) item { Text("Nothing in the inbox.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            items(rows) { r ->
                ListItem(overlineContent = { Text(r.kind) }, headlineContent = { Text(r.title) }, supportingContent = { Text(r.sub) },
                    modifier = Modifier.clickable { env.navigate(r.route) })
            }
        }
    }
}

// ---------- Decision board ----------

@Composable
fun DecisionsScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val list = env.data["items"].orEmpty().filter { it.str("type") == "decision" && !it.bool("isDeleted") }.sortedByDescending { it.lng("createdAt") ?: 0L }
    var title by remember { mutableStateOf("") }
    var options by remember { mutableStateOf("") }
    var details by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Decision board", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                GlassCard { Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Propose something", fontWeight = FontWeight.Bold)
                    OutlinedTextField(title, { title = it }, Modifier.fillMaxWidth(), label = { Text("What should we decide?") }, singleLine = true)
                    OutlinedTextField(options, { options = it }, Modifier.fillMaxWidth(), label = { Text("Options, separated by commas") })
                    OutlinedTextField(details, { details = it }, Modifier.fillMaxWidth(), label = { Text("Details (optional)") })
                    Button(enabled = title.isNotBlank() && Decisions.parseOptions(options).size >= 2, onClick = {
                        val data = mapOf("type" to "decision", "title" to title.trim(), "options" to Decisions.parseOptions(options), "details" to details.trim(),
                            "votes" to emptyMap<String, String>(), "status" to "Open", "createdAt" to System.currentTimeMillis(), "createdByUid" to env.uid, "createdByName" to env.profile.name)
                        env.scope.launch {
                            try { env.repo.saveScoped(env.familyId, env.uid, "items", null, data, false); title = ""; options = ""; details = "" }
                            catch (e: Exception) { Toast.makeText(ctx, "Not saved: ${e.message}", Toast.LENGTH_LONG).show() }
                        }
                    }) { Text("Propose") }
                } }
            }
            if (list.isEmpty()) item { Text("No proposals yet.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            items(list, key = { it.str("id") }) { d -> DecisionCard(env, d) }
        }
    }
}

@Composable
private fun DecisionCard(env: AppEnv, d: Rec) {
    val ctx = LocalContext.current
    @Suppress("UNCHECKED_CAST") val options = (d["options"] as? List<String>).orEmpty()
    @Suppress("UNCHECKED_CAST") val votes = (d["votes"] as? Map<String, String>).orEmpty()
    val mine = votes[env.uid]
    val decided = d.str("status") == "Decided"
    val leader = Decisions.leader(options, votes)
    GlassCard { Column(Modifier.padding(14.dp)) {
        Text(d.str("title"), fontWeight = FontWeight.Bold)
        Text("By " + d.str("createdByName") + " · " + if (decided) "Decided: " + d.str("decidedOption") else "${votes.size} vote(s)", style = MaterialTheme.typography.bodySmall)
        if (d.str("details").isNotBlank()) Text(d.str("details"), style = MaterialTheme.typography.bodyMedium)
        Decisions.tally(options, votes).forEach { (o, n) ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                RadioButton(mine == o, { if (!decided) env.scope.launch { runCatching { env.repo.setFieldsScoped(env.familyId, env.uid, "items", d, mapOf("votes.${env.uid}" to o)) }.onFailure { Toast.makeText(ctx, "Vote not saved: " + (it.message ?: "try again"), Toast.LENGTH_LONG).show() } } }, enabled = !decided)
                Text(o, Modifier.weight(1f)); Text("$n")
            }
        }
        if (!decided && (d.str("createdByUid") == env.uid || env.isAdmin)) TextButton(enabled = leader != null, onClick = {
            env.scope.launch {
                runCatching { env.repo.setFieldsScoped(env.familyId, env.uid, "items", d, mapOf("status" to "Decided", "decidedOption" to leader, "decidedAt" to System.currentTimeMillis())) }
                    .onSuccess { AuditLog.add(ctx, "You", "Decided \"${d.str("title")}\": $leader", "Recorded") }
                    .onFailure { Toast.makeText(ctx, "Decision not saved: " + (it.message ?: "try again"), Toast.LENGTH_LONG).show() }
            }
        }) { Text(if (leader == null) "Tie or no votes yet" else "Record decision: $leader") }
    } }
}

// ---------- Learning: study flashcards ----------

@Composable
fun StudyScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val cards = env.data["items"].orEmpty().filter { it.str("type") == "flashcard" && !it.bool("isDeleted") }
    val decks = cards.map { it.str("deck") }.distinct().sorted()
    var deck by remember { mutableStateOf<String?>(null) }
    var showBack by remember { mutableStateOf(false) }
    val now = System.currentTimeMillis()
    val pool = cards.filter { deck == null || it.str("deck") == deck }
    val due = Learning.due(pool.map { Learning.Card(it.str("id"), (it["box"] as? Number)?.toInt() ?: 1, it.lng("nextReview") ?: 0L) }, now)
    val current = due.firstOrNull()?.let { c -> pool.firstOrNull { it.str("id") == c.id } }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Learning", env.onBack)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                FilterChip(deck == null, { deck = null }, label = { Text("All decks") })
                decks.forEach { d -> FilterChip(deck == d, { deck = d }, label = { Text(d) }) }
            }
            Text("${due.size} card(s) to study now · ${pool.size} in total", style = MaterialTheme.typography.bodySmall)
            if (current == null) {
                Text(if (pool.isEmpty()) "No cards yet. Add some in Flashcards." else "All caught up. Cards come back when they're due.")
                OutlinedButton(onClick = { env.navigate("flashcards") }) { Text("Add or edit cards") }
            } else {
                GlassCard(onClick = { showBack = !showBack }) { Column(Modifier.padding(20.dp).fillMaxWidth()) {
                    Text(current.str("deck"), style = MaterialTheme.typography.labelMedium)
                    Text(current.str("front"), style = MaterialTheme.typography.headlineSmall)
                    if (showBack) { HorizontalDivider(Modifier.padding(vertical = 10.dp)); Text(current.str("back"), style = MaterialTheme.typography.titleMedium) }
                    else Text("Tap to show the answer", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 10.dp))
                } }
                if (showBack) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(false to "Again", true to "Knew it").forEach { (knew, label) ->
                        Button(onClick = {
                            val c = Learning.review(Learning.Card(current.str("id"), (current["box"] as? Number)?.toInt() ?: 1, current.lng("nextReview") ?: 0L), knew, System.currentTimeMillis())
                            showBack = false
                            env.scope.launch { runCatching { env.repo.setFieldsScoped(env.familyId, env.uid, "items", current, mapOf("box" to c.box, "nextReview" to c.nextReview)) }.onFailure { Toast.makeText(ctx, "Review not saved: " + (it.message ?: "try again"), Toast.LENGTH_LONG).show() } }
                        }, modifier = Modifier.weight(1f)) { Text(label) }
                    }
                }
            }
        }
    }
}

// ---------- Research studio ----------

@Composable
fun ResearchScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var topic by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var reply by remember { mutableStateOf<GeminiClient.Reply?>(null) }
    var error by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Research studio", env.onBack)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Ask a research question. With Gemini and web search turned on (AI settings), the answer lists its web sources; otherwise it says it has none. Check important facts yourself.",
                style = MaterialTheme.typography.bodySmall)
            OutlinedTextField(topic, { topic = it }, Modifier.fillMaxWidth().heightIn(min = 90.dp), label = { Text("What do you want to find out?") })
            Button(enabled = topic.isNotBlank() && !busy && !EmergencyStop.on.collectAsState().value, modifier = Modifier.fillMaxWidth(), onClick = {
                busy = true; error = ""; reply = null
                scope.launch {
                    try {
                        val sys = "You are a careful researcher. Compare sources, point out where they disagree, separate facts from opinions, " +
                            "and never invent sources or citations. If you could not search the web, say so plainly. End with a short summary."
                        reply = AiRouter.chatStream(ctx, GeminiClient.ChatRequest(sys, listOf(GeminiClient.Msg(true, listOf(GeminiClient.Part(text = topic)))), AiSession.model,
                            webSearch = AiSession.webSearchAllowed)) { }
                    } catch (e: Exception) { error = e.message ?: "Failed" } finally { busy = false }
                }
            }) { Text(if (busy) "Researching…" else "Research") }
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            reply?.let { r ->
                GlassCard { Column(Modifier.padding(14.dp)) {
                    Text(r.model + if (r.searched) " · searched the web" else " · no web search", style = MaterialTheme.typography.labelSmall)
                    Text(r.text)
                    if (r.sources.isNotEmpty()) {
                        Text("Sources", fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 8.dp))
                        r.sources.forEach { s -> Text("• " + s.title, color = MaterialTheme.colorScheme.primary, modifier = Modifier.clickable { env.navigate("browser:" + s.url) }) }
                    }
                } }
                Button(onClick = {
                    val content = r.text + if (r.sources.isEmpty()) "" else "\n\nSources:\n" + r.sources.joinToString("\n") { "- ${it.title}: ${it.url}" }
                    env.scope.launch {
                        // Same research saved twice = one record (id from its content), not a duplicate.
                        val researchId = "research_" + java.security.MessageDigest.getInstance("SHA-256").digest((topic + "\u0000" + content).toByteArray())
                            .take(12).joinToString("") { "%02x".format(it) }
                        runCatching { env.repo.saveScoped(env.familyId, env.uid, "items", mapOf("id" to researchId, com.familyhub.app.data.remote.PRIVATE_FLAG to true), mapOf("type" to "knowledge", "title" to topic.take(80), "kind" to "Research",
                            "content" to content, "tags" to "research", "createdAt" to System.currentTimeMillis(), "createdByUid" to env.uid), true) }
                            .onSuccess { Toast.makeText(ctx, "Saved to Knowledge vault", Toast.LENGTH_SHORT).show() }
                            .onFailure { Toast.makeText(ctx, "Not saved: " + (it.message ?: "try again"), Toast.LENGTH_LONG).show() }
                    }
                }) { Text("Save to Knowledge vault") }
            }
        }
    }
}

// ---------- Universal capture ----------

/** Things shared to ALZÉRA from other apps, waiting to be filed. Kept on this phone. */
object CaptureInbox {
    /** [owner]: the account signed in when it was shared ("" for captures made before owners were recorded). */
    data class Item(val id: String, val text: String, val file: String, val mime: String, val at: Long, val owner: String = "", val note: String = "")
    private fun p(ctx: Context) = ctx.applicationContext.getSharedPreferences("fh_capture", Context.MODE_PRIVATE)
    fun all(ctx: Context): List<Item> = runCatching {
        val a = JSONArray(p(ctx).getString("q", "[]"))
        (0 until a.length()).map { a.getJSONObject(it) }.map { Item(it.optString("id"), it.optString("t"), it.optString("f"), it.optString("m"), it.optLong("a"), it.optString("o"), it.optString("n")) }
    }.getOrDefault(emptyList())
    private fun save(ctx: Context, l: List<Item>) {
        val a = JSONArray(); l.forEach { a.put(JSONObject().put("id", it.id).put("t", it.text).put("f", it.file).put("m", it.mime).put("a", it.at).put("o", it.owner).put("n", it.note)) }
        // commit (not apply): a capture is written before the share screen closes, so it cannot be lost.
        p(ctx).edit().putString("q", a.toString()).commit()
    }
    /** False when the inbox is full: nothing older is dropped to make room (the person is told instead). */
    fun add(ctx: Context, i: Item): Boolean { val cur = all(ctx); if (!CaptureRules.hasRoom(cur.size)) return false; save(ctx, cur + i); return true }
    fun mine(ctx: Context, uid: String): List<Item> = all(ctx).filter { CaptureRules.visibleTo(it.owner, uid) }
    fun remove(ctx: Context, id: String) = save(ctx, all(ctx).filterNot { it.id == id })
}

@Composable
fun CaptureInboxScreen(env: AppEnv) {
    val ctx = LocalContext.current
    // Only this account's captures (and older ones saved before owners were recorded).
    var items by remember(env.uid) { mutableStateOf(CaptureInbox.mine(ctx, env.uid)) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Captured", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item { Text("Share text, links, pictures or PDFs from any app to \"Save to SARAH AI\". File them here. Kept on this phone until filed or discarded: up to ${CaptureRules.MAX_ITEMS} items, files up to 20 MB.", style = MaterialTheme.typography.bodySmall) }
            if (items.isEmpty()) item { Text("Nothing captured.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            items(items, key = { it.id }) { c ->
                var title by remember(c.id) { mutableStateOf(c.text.lines().firstOrNull().orEmpty().take(60).ifBlank { File(c.file).name.ifBlank { "Captured item" } }) }
                GlassCard { Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(DAYF.format(Date(c.at)) + if (c.file.isNotBlank()) " · " + File(c.file).name else "", style = MaterialTheme.typography.labelSmall)
                    if (c.text.isNotBlank()) Text(c.text.take(400))
                    if (c.note.isNotBlank()) Text(c.note, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.error)
                    OutlinedTextField(title, { title = it }, Modifier.fillMaxWidth(), label = { Text("Title") }, singleLine = true)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = {
                            val url = Regex("https?://\\S+").find(c.text)?.value.orEmpty()
                            env.scope.launch {
                                runCatching { env.repo.saveScoped(env.familyId, env.uid, "items", null, mapOf("type" to "knowledge", "title" to title,
                                    "kind" to when { c.file.isNotBlank() -> "File"; url.isNotBlank() -> "Link"; else -> "Note" }, "url" to url,
                                    "content" to c.text + if (c.file.isNotBlank()) "\n[File on this phone: ${File(c.file).name}]" else "", "localFile" to c.file,
                                    "createdAt" to System.currentTimeMillis(), "createdByUid" to env.uid), true) }
                                    .onSuccess { CaptureInbox.remove(ctx, c.id); items = CaptureInbox.mine(ctx, env.uid); Toast.makeText(ctx, "Saved to Knowledge vault", Toast.LENGTH_SHORT).show() }
                                    .onFailure { Toast.makeText(ctx, "Not saved: ${it.message}", Toast.LENGTH_LONG).show() }
                            }
                        }) { Text("Knowledge vault") }
                        OutlinedButton(onClick = { CaptureInbox.remove(ctx, c.id); if (c.file.isNotBlank()) File(c.file).delete(); items = CaptureInbox.mine(ctx, env.uid) }) { Text("Discard") }
                    }
                } }
            }
        }
    }
}

// ---------- Plugins ----------

@Composable
fun PluginsScreen(env: AppEnv) {
    val ctx = LocalContext.current
    var tick by remember { mutableIntStateOf(0) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Optional features", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item { Text("Everything that reaches outside SARAH AI or acts for you is an optional feature with a fixed list of what it may do. They are part of the app; no code is downloaded. Turn any off to stop it everywhere.",
                style = MaterialTheme.typography.bodySmall) }
            Plugins.Kind.values().forEach { k ->
                val list = Plugins.ALL.filter { it.kind == k }
                if (list.isNotEmpty()) item { Text(k.name.lowercase().replace('_', ' ').replaceFirstChar { it.uppercase() } + "s", fontWeight = FontWeight.Bold) }
                items(list, key = { it.id }) { m ->
                    val on = remember(tick) { Plugins.enabled(ctx, m.id) }
                    GlassCard { Column(Modifier.padding(14.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(m.name, fontWeight = FontWeight.SemiBold)
                                Text(m.developer + " · v" + m.version + " · " + m.cost, style = MaterialTheme.typography.labelSmall)
                            }
                            Switch(on, { Plugins.setEnabled(ctx, m.id, it); tick++ })
                        }
                        Text(m.about, style = MaterialTheme.typography.bodySmall)
                        Text("May: " + m.permissions.joinToString("; "), style = MaterialTheme.typography.bodySmall)
                        if (m.network.isNotEmpty()) Text("Talks to: " + m.network.joinToString(), style = MaterialTheme.typography.labelSmall)
                        if (m.sections.isNotEmpty()) Text("Sections: " + m.sections.joinToString(), style = MaterialTheme.typography.labelSmall)
                    } }
                }
            }
        }
    }
}
