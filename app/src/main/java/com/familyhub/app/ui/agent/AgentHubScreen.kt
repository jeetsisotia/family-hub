package com.familyhub.app.ui.agent

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.agent.AgentHub
import com.familyhub.app.core.agent.AgentLogic.TaskState
import com.familyhub.app.core.agent.AgentStore
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.ai.AiDraft
import com.familyhub.app.ui.chat.ChatLocalPreferences
import com.familyhub.app.ui.common.ScreenTopBar

/** Account-private favourites and recents for the Agent Hub (kept on this phone only). */
private object HubPrefs {
    private const val FAV = "agent_hub_favourites"
    private const val RECENT = "agent_hub_recent"
    fun favourites(ctx: Context, uid: String) = AgentHub.decode(ChatLocalPreferences.forUid(ctx, uid).getString(FAV, null))
    fun recent(ctx: Context, uid: String) = AgentHub.decode(ChatLocalPreferences.forUid(ctx, uid).getString(RECENT, null))
    fun saveFavourites(ctx: Context, uid: String, ids: List<String>) = ChatLocalPreferences.forUid(ctx, uid).edit().putString(FAV, AgentHub.encode(ids)).apply()
    fun saveRecent(ctx: Context, uid: String, ids: List<String>) = ChatLocalPreferences.forUid(ctx, uid).edit().putString(RECENT, AgentHub.encode(ids)).apply()
}

fun groupIcon(id: String): ImageVector = when (id) {
    "personal" -> Icons.Outlined.EventNote
    "finance" -> Icons.Outlined.AccountBalanceWallet
    "career" -> Icons.Outlined.Work
    "travel" -> Icons.Outlined.Flight
    "health" -> Icons.Outlined.FitnessCenter
    "family" -> Icons.Outlined.Home
    "office" -> Icons.Outlined.Description
    "research" -> Icons.Outlined.TravelExplore
    "academy" -> Icons.Outlined.School
    "shopping" -> Icons.Outlined.ShoppingCart
    "developer" -> Icons.Outlined.Code
    "creative" -> Icons.Outlined.Brush
    else -> Icons.Outlined.AutoAwesome
}

/** Opens an agent: its screen, or the assistant with a ready prompt. Planned agents do nothing. */
private fun openAgent(ctx: Context, env: AppEnv, a: AgentHub.Agent) {
    if (!a.canOpen) return
    HubPrefs.saveRecent(ctx, env.uid, AgentHub.pushRecent(HubPrefs.recent(ctx, env.uid), a.id))
    when {
        a.route != null -> env.navigate(a.route)
        a.prompt != null -> { AiDraft.open(a.name, a.prompt); env.navigate("assistant") }
    }
}

@Composable
private fun StatusPill(s: AgentHub.Status) {
    val c = when (s) {
        AgentHub.Status.AVAILABLE -> MaterialTheme.colorScheme.primary
        AgentHub.Status.LIMITED -> MaterialTheme.colorScheme.tertiary
        AgentHub.Status.SETUP_REQUIRED -> MaterialTheme.colorScheme.secondary
        AgentHub.Status.PLANNED -> MaterialTheme.colorScheme.outline
    }
    Text(s.label, style = MaterialTheme.typography.labelSmall, color = c,
        modifier = Modifier.clip(RoundedCornerShape(50)).background(c.copy(alpha = 0.12f)).padding(horizontal = 8.dp, vertical = 2.dp))
}

@Composable
fun AgentCard(env: AppEnv, a: AgentHub.Agent, favourite: Boolean, onFavourite: () -> Unit) {
    val ctx = LocalContext.current
    GlassCard(onClick = if (a.canOpen) ({ openAgent(ctx, env, a) }) else null) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.Top) {
            Box(Modifier.size(40.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
                Icon(groupIcon(a.group), null, tint = MaterialTheme.colorScheme.primary)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(a.name, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f, fill = false))
                    Spacer(Modifier.width(6.dp)); StatusPill(a.status)
                }
                Text(a.description, style = MaterialTheme.typography.bodySmall)
                if (a.note.isNotBlank()) Text(a.note, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (a.canOpen) Text(if (a.route != null) "Open" else "Start in the assistant", style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(top = 4.dp))
            }
            IconButton(onClick = onFavourite, modifier = Modifier.size(com.familyhub.app.core.theme.physicalMinTouchTarget()).semantics { contentDescription = if (favourite) "Remove ${a.name} from favourites" else "Add ${a.name} to favourites" }) {
                Icon(if (favourite) Icons.Outlined.Star else Icons.Outlined.StarOutline, null)
            }
        }
    }
}

/** Searchable Agent Hub: twelve groups, favourites and recents, honest status on every card (D07). */
@Composable
fun AgentHubScreen(env: AppEnv, initialGroup: String = "") {
    val ctx = LocalContext.current
    var query by remember { mutableStateOf("") }
    var groupId by remember { mutableStateOf(initialGroup) }
    var favourites by remember(env.uid) { mutableStateOf(HubPrefs.favourites(ctx, env.uid)) }
    val recent = remember(env.uid) { HubPrefs.recent(ctx, env.uid) }
    val results = remember(query, groupId) { AgentHub.search(query, groupId.ifBlank { null }) }
    fun toggle(id: String) { favourites = AgentHub.toggleFavourite(favourites, id); HubPrefs.saveFavourites(ctx, env.uid, favourites) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Agent Hub", env.onBack)
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            GlassInputField(value = query, onValueChange = { query = it.take(60) }, label = { Text("Search agents (e.g. EMI, flights, resume)") },
                singleLine = true, leadingIcon = { Icon(Icons.Outlined.Search, null) }, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth())
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                FilterChip(selected = groupId.isBlank(), onClick = { groupId = "" }, label = { Text("All") })
                AgentHub.GROUPS.forEach { g ->
                    FilterChip(selected = groupId == g.id, onClick = { groupId = if (groupId == g.id) "" else g.id }, label = { Text(g.name) },
                        leadingIcon = { Icon(groupIcon(g.id), null, Modifier.size(16.dp)) })
                }
            }
            if (query.isBlank() && groupId.isBlank()) {
                val fav = favourites.mapNotNull { AgentHub.agent(it) }
                if (fav.isNotEmpty()) { Text("Favourites", fontWeight = FontWeight.Bold); fav.forEach { AgentCard(env, it, true) { toggle(it.id) } } }
                val rec = recent.mapNotNull { AgentHub.agent(it) }.filter { it.id !in favourites }
                if (rec.isNotEmpty()) { Text("Recent", fontWeight = FontWeight.Bold); rec.forEach { AgentCard(env, it, false) { toggle(it.id) } } }
                Text("All agents", fontWeight = FontWeight.Bold)
            }
            if (results.isEmpty()) Text("No agent matches \"${query.trim()}\". Try another word, or ask the assistant.")
            results.forEach { a -> AgentCard(env, a, a.id in favourites) { toggle(a.id) } }
            val c = AgentHub.counts()
            Text("${c[AgentHub.Status.AVAILABLE]} available · ${c[AgentHub.Status.LIMITED]} limited · ${c[AgentHub.Status.SETUP_REQUIRED]} need setup · ${c[AgentHub.Status.PLANNED]} planned. Planned agents show what's coming; they can't be opened yet.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/**
 * The AI tab's landing page (D07): greeting, one prominent ask box, quick starts, agent groups, recent agents,
 * tasks waiting for you, and the AI tools (approvals, memory, Model Lab, connectors, automations, providers).
 */
@Composable
fun AiHomeScreen(env: AppEnv) {
    val ctx = LocalContext.current
    LaunchedEffect(env.uid) { AgentStore.load(ctx, env.uid) }
    val tasks by AgentStore.tasks(env.uid).collectAsState()
    val recent = remember(env.uid) { HubPrefs.recent(ctx, env.uid).mapNotNull { AgentHub.agent(it) } }
    var ask by remember { mutableStateOf("") }
    fun send() { val t = ask.trim(); if (t.isNotEmpty()) { AiDraft.open("Assistant", t); ask = ""; env.navigate("assistant") } }
    // Photo: the phone's camera app takes it; it goes to the chat as an attachment and is not saved anywhere.
    val takePhoto = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.TakePicturePreview()) { bmp ->
        if (bmp == null) return@rememberLauncherForActivityResult
        val out = java.io.ByteArrayOutputStream(); bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG, 85, out)
        AiDraft.attachment = Triple("Photo", "image/jpeg", android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP))
        AiDraft.open("Assistant", ask.trim().ifEmpty { "What is in this photo?" }); ask = ""; env.navigate("assistant")
    }
    val cameraPermission = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) takePhoto.launch(null) else android.widget.Toast.makeText(ctx, "Camera permission is needed to take a photo.", android.widget.Toast.LENGTH_LONG).show()
    }
    fun photo() {
        val granted = androidx.core.content.ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED
        if (granted) takePhoto.launch(null) else cameraPermission.launch(android.Manifest.permission.CAMERA)
    }
    fun document() { AiDraft.pickRequest = arrayOf("image/*", "application/pdf", "text/plain"); if (ask.isNotBlank()) AiDraft.open("Assistant", ask.trim()); ask = ""; env.navigate("assistant") }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val first = env.profile.name.substringBefore(' ').ifBlank { "there" }
        Text("Hi $first, what can SARAH do for you?", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        GlassCard(strong = true) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                GlassInputField(value = ask, onValueChange = { ask = it.take(2000) }, label = { Text("Ask SARAH anything") },
                    shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth(),
                    trailingIcon = { IconButton(onClick = { send() }, enabled = ask.isNotBlank(), modifier = Modifier.semantics { contentDescription = "Send to the assistant" }) { Icon(Icons.Outlined.Send, null) } })
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AssistChip(onClick = { env.navigate("assistant") }, label = { Text("Open chat") }, leadingIcon = { Icon(Icons.Outlined.Forum, null, Modifier.size(16.dp)) })
                    AssistChip(onClick = { env.navigate("assistant_voice") }, label = { Text("Voice") }, leadingIcon = { Icon(Icons.Outlined.Mic, null, Modifier.size(16.dp)) })
                    AssistChip(onClick = { env.navigate("research") }, label = { Text("Research") }, leadingIcon = { Icon(Icons.Outlined.TravelExplore, null, Modifier.size(16.dp)) })
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AssistChip(onClick = { photo() }, label = { Text("Photo") }, leadingIcon = { Icon(Icons.Outlined.PhotoCamera, null, Modifier.size(16.dp)) })
                    AssistChip(onClick = { document() }, label = { Text("Document or image") }, leadingIcon = { Icon(Icons.Outlined.AttachFile, null, Modifier.size(16.dp)) })
                }
                Text("Photos and files are sent only to the AI service that answers this question, and are not saved. PDFs, images and text files up to 7 MB.",
                    style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Text("Quick starts", fontWeight = FontWeight.Bold)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("planner", "loans", "trip", "jobs", "expenses", "gym").mapNotNull { AgentHub.agent(it) }.forEach { a ->
                AssistChip(onClick = { openAgent(ctx, env, a) }, label = { Text(a.name) }, leadingIcon = { Icon(groupIcon(a.group), null, Modifier.size(16.dp)) })
            }
        }
        val waiting = tasks.count { it.state == TaskState.NEEDS_YOU }
        val running = tasks.count { it.state == TaskState.RUNNING || it.state == TaskState.PAUSED }
        if (tasks.isNotEmpty()) GlassCard(onClick = { env.navigate("agent_tasks") }) {
            Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.TaskAlt, null); Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text("Tasks", fontWeight = FontWeight.SemiBold)
                    Text(buildList { if (waiting > 0) add("$waiting need you"); if (running > 0) add("$running in progress"); add("${tasks.size} in total") }.joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall)
                }
                Icon(Icons.Outlined.ChevronRight, null)
            }
        }
        if (recent.isNotEmpty()) {
            Text("Recent agents", fontWeight = FontWeight.Bold)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                recent.forEach { a -> AssistChip(onClick = { openAgent(ctx, env, a) }, label = { Text(a.name) }) }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Agent Hub", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            TextButton(onClick = { env.navigate("agent_hub") }) { Text("Search all ${AgentHub.AGENTS.size} agents") }
        }
        AgentHub.GROUPS.chunked(2).forEach { pair ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                pair.forEach { g ->
                    GlassCard(modifier = Modifier.weight(1f), onClick = { env.navigate("agent_hub:" + g.id) }) {
                        Column(Modifier.padding(12.dp)) {
                            Icon(groupIcon(g.id), null, tint = MaterialTheme.colorScheme.primary)
                            Text(g.name, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 4.dp))
                            Text(g.blurb, style = MaterialTheme.typography.bodySmall, maxLines = 2)
                        }
                    }
                }
            }
        }
        Text("AI tools", fontWeight = FontWeight.Bold)
        listOf(
            Triple("approvals", "Approvals", Icons.Outlined.PanTool), Triple("ai_memory", "What SARAH remembers", Icons.Outlined.Psychology),
            Triple("model_lab", "Model lab", Icons.Outlined.Science), Triple("ai_providers", "AI services", Icons.Outlined.Hub),
            Triple("connectors", "Connected apps", Icons.Outlined.Link), Triple("automations", "Automations", Icons.Outlined.Schedule)
        ).chunked(2).forEach { pair ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                pair.forEach { (route, label, icon) ->
                    GlassCard(modifier = Modifier.weight(1f), onClick = { env.navigate(route) }) {
                        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(icon, null); Spacer(Modifier.width(8.dp)); Text(label, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}
