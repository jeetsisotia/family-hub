package com.familyhub.app.ui.platform

import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.ai.AnthropicClient
import com.familyhub.app.core.ai.OpenAiClient
import com.familyhub.app.core.ai.ProviderKeys
import com.familyhub.app.core.ai.ProviderSettings
import com.familyhub.app.core.ai.AiRouter
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.ai.KeyVault
import com.familyhub.app.core.brand.Brand
import com.familyhub.app.core.platform.AiRouting
import com.familyhub.app.core.platform.AuditLog
import com.familyhub.app.core.platform.ApprovalExecutionRules
import com.familyhub.app.core.platform.AutomationEngine
import com.familyhub.app.core.platform.AutomationStore
import com.familyhub.app.core.platform.Automations
import com.familyhub.app.core.platform.EmergencyStop
import com.familyhub.app.core.platform.PermissionEngine
import com.familyhub.app.core.platform.PlannerFocusStore
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.model.FamilyRole
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.modules.noonToday
import com.familyhub.app.ui.modules.startOfDay
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** The person as the permission engine sees them in the current family. */
fun actorFor(env: AppEnv) = PermissionEngine.Actor(
    uid = env.uid,
    isAdmin = env.isAdmin,
    isChild = env.members.firstOrNull { it.uid == env.uid }?.let { it.child || it.role == FamilyRole.CHILD } == true,
    perms = com.familyhub.app.family.AccessState.now.perms
)

fun familySpace(env: AppEnv) = PermissionEngine.Space(PermissionEngine.SpaceKind.FAMILY, env.familyId, env.family.name)

private data class Tile(val route: String, val title: String, val icon: ImageVector)

@Composable
private fun TileGrid(tiles: List<Tile>, onOpen: (String) -> Unit) {
    tiles.chunked(3).forEach { row ->
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(vertical = 5.dp)) {
            row.forEach { t ->
                GlassCard(modifier = Modifier.weight(1f), onClick = { onOpen(t.route) }) {
                    Column(Modifier.padding(12.dp).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(t.icon, null)
                        Text(t.title, style = MaterialTheme.typography.labelLarge, maxLines = 2, modifier = Modifier.padding(top = 6.dp))
                    }
                }
            }
            repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
        }
    }
}

// ---------- Spaces ----------

@Composable
fun SpacesScreen(env: AppEnv) {
    var personal by remember { mutableStateOf(false) }
    val mine = remember(env.data) { env.data.values.sumOf { l -> l.count { it[PRIVATE_FLAG] == true } } }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Spaces", null)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(!personal, { personal = false }, label = { Text(env.family.name.ifBlank { "Family" }) }, leadingIcon = { Icon(Icons.Outlined.Groups, null) })
                FilterChip(personal, { personal = true }, label = { Text("Personal") }, leadingIcon = { Icon(Icons.Outlined.Person, null) })
                if (env.familyIds.size > 1) TextButton(onClick = { env.navigate("families") }) { Text("Switch family") }
            }
            if (!personal) {
                Text(Brand.FAMILY, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                TileGrid(listOf(
                    Tile("finance", "Finance", Icons.Outlined.AccountBalanceWallet), Tile("health_hub", "Health", Icons.Outlined.FavoriteBorder),
                    Tile("chats", "Chats", Icons.Outlined.ChatBubbleOutline), Tile("family", "Members", Icons.Outlined.Groups),
                    Tile("calendar", "Calendar", Icons.Outlined.CalendarMonth), Tile("reminders_hub", "Reminders", Icons.Outlined.Alarm),
                    Tile("home_hub", "Home", Icons.Outlined.HomeWork), Tile("life_hub", "Family life", Icons.Outlined.FamilyRestroom),
                    Tile("documents", "Documents", Icons.Outlined.FolderShared), Tile("safety", "Safety", Icons.Outlined.Shield),
                    Tile("command_centre", "Command centre", Icons.Outlined.SpaceDashboard), Tile("family_inbox", "Inbox", Icons.Outlined.Inbox),
                    Tile("decisions", "Decisions", Icons.Outlined.HowToVote), Tile("more", "All modules", Icons.Outlined.GridView)
                ), env.navigate)
            } else {
                GlassCard { Column(Modifier.padding(16.dp)) {
                    Text("Your Personal Space", fontWeight = FontWeight.Bold)
                    Text("Records marked \"Only me\" are yours alone: $mine on this account. They live under your own account, not the family's.", style = MaterialTheme.typography.bodySmall)
                } }
                TileGrid(listOf(
                    Tile("planner", "My day", Icons.Outlined.Today), Tile("reminders", "My reminders", Icons.Outlined.Alarm),
                    Tile("health_hub", "My health", Icons.Outlined.FavoriteBorder), Tile("gym", "Gym", Icons.Outlined.FitnessCenter),
                    Tile("meeting_notes", "Meetings", Icons.Outlined.Groups), Tile("places", "Places", Icons.Outlined.Place),
                    Tile("wishlist", "Products", Icons.Outlined.FavoriteBorder), Tile("orders", "Orders", Icons.Outlined.LocalShipping),
                    Tile("agent_jobs", "Career", Icons.Outlined.Work), Tile("space_sharing", "Sharing", Icons.Outlined.Share),
                    Tile("assistant", "My AI", Icons.Outlined.AutoAwesome), Tile("privacy", "Privacy", Icons.Outlined.Security),
                    Tile("knowledge", "Knowledge", Icons.Outlined.AutoStories), Tile("projects", "Projects", Icons.Outlined.AccountTree), Tile("study", "Learning", Icons.Outlined.School)
                ), env.navigate)
            }
        }
    }
}

// ---------- Profile ----------

@Composable
fun ProfileHubScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val stop by EmergencyStop.on.collectAsState()
    LaunchedEffect(Unit) { EmergencyStop.load(ctx) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Profile", null)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            item {
                GlassCard(onClick = { env.navigate("profile") }) {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.AccountCircle, null, Modifier.size(44.dp))
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(env.profile.name.ifBlank { "You" }, fontWeight = FontWeight.Bold)
                            Text(env.profile.email, style = MaterialTheme.typography.bodySmall)
                            Text(env.family.name + if (env.isAdmin) " · Admin" else "", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }
            if (stop) item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer), onClick = { env.navigate("privacy") }) {
                    Text("Emergency stop is on: agents, automations and outside actions are paused.", Modifier.padding(14.dp))
                }
            }
            val rows = listOf(
                Triple("families", "Families", Icons.Outlined.Groups), Triple("approvals", "Approvals", Icons.Outlined.PanTool),
                Triple("ai_settings", "AI settings (Gemini)", Icons.Outlined.AutoAwesome), Triple("ai_providers", "AI providers (OpenAI, Claude)", Icons.Outlined.Hub),
                Triple("ai_memory", "AI memory", Icons.Outlined.Psychology), Triple("model_lab", "Model lab", Icons.Outlined.Science), Triple("plugins", "Plugins", Icons.Outlined.Extension),
                Triple("connectors", "Connected apps", Icons.Outlined.Link), Triple("privacy", "Privacy centre", Icons.Outlined.Security),
                Triple("space_sharing", "Personal sharing", Icons.Outlined.Share), Triple("children", "Children & guardians", Icons.Outlined.ChildCare), Triple("data_tools", "Data & backup", Icons.Outlined.Backup),
                Triple("arrange_home", "Arrange Home", Icons.Outlined.Dashboard), Triple("activity", "Family activity", Icons.Outlined.History),
                Triple("settings", "Settings", Icons.Outlined.Settings)
            )
            items(rows, key = { it.first }) { (r, t, i) ->
                ListItem(headlineContent = { Text(t) }, leadingContent = { Icon(i, null) }, trailingContent = { Icon(Icons.Outlined.ChevronRight, null) },
                    modifier = Modifier.clickable { env.navigate(r) })
            }
            item {
                Text("${Brand.NAME} · ${Brand.TAGLINE}\n${Brand.FAMILY}", style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 12.dp))
            }
        }
    }
}

// ---------- Privacy centre ----------

private val DF = SimpleDateFormat("d MMM, h:mm a", Locale.getDefault())

@Composable
fun PrivacyCentreScreen(env: AppEnv) {
    val ctx = LocalContext.current
    LaunchedEffect(Unit) { EmergencyStop.load(ctx); AuditLog.load(ctx) }
    val stop by EmergencyStop.on.collectAsState()
    val log by AuditLog.entries.collectAsState()
    val connected = remember { ProviderKeys.connected(ctx) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Privacy centre", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                GlassCard { Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Emergency stop", fontWeight = FontWeight.Bold)
                        Text("Pauses AI agents, automations and every outside action (opening services, sending, sharing). Your own edits and sign-in keep working.",
                            style = MaterialTheme.typography.bodySmall)
                    }
                    Switch(stop, { EmergencyStop.set(ctx, it) })
                } }
            }
            item {
                GlassCard { Column(Modifier.padding(16.dp)) {
                    Text("What is connected", fontWeight = FontWeight.Bold)
                    Text("AI providers: " + if (connected.isEmpty()) "none" else connected.joinToString { ProviderKeys.label(it) }, style = MaterialTheme.typography.bodyMedium)
                    Text("Keys are encrypted with this phone's keystore and never uploaded, backed up or logged.", style = MaterialTheme.typography.bodySmall)
                    Row { TextButton(onClick = { env.navigate("ai_providers") }) { Text("AI providers") }; TextButton(onClick = { env.navigate("connectors") }) { Text("Connected apps") } }
                } }
            }
            item {
                GlassCard { Column(Modifier.padding(16.dp)) {
                    Text("Where your data lives", fontWeight = FontWeight.Bold)
                    Text("• Family records: your family's space in Firebase, visible to members by their access.\n" +
                        "• \"Only me\" records: your own account, nobody else.\n" +
                        "• On this phone only: AI keys, AI chats, career profile, browser history and bookmarks, agent tasks, automations, voice notes and scans.\n" +
                        "• AI: only what you send in a chat, and family data only when you turn on FamilyHub data (OpenAI and Claude also need your consent).",
                        style = MaterialTheme.typography.bodySmall)
                } }
            }
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Activity by AI, agents and automations", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    if (log.isNotEmpty()) TextButton(onClick = { AuditLog.clear(ctx) }) { Text("Clear") }
                }
            }
            if (log.isEmpty()) item { Text("Nothing yet.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            items(log.take(100)) { e ->
                ListItem(headlineContent = { Text(e.what) }, supportingContent = { Text(e.actor + " · " + e.result + " · " + DF.format(Date(e.at))) })
            }
        }
    }
}

// ---------- Automations ----------

private val TYPE_CHOICES = listOf("document" to "Documents", "subscription" to "Subscriptions", "policy" to "Insurance", "bill" to "Bills", "order" to "Orders",
    "TASK" to "Tasks", "EXPENSE" to "Expenses", "vehicle" to "Vehicles", "maintenance" to "Home service", "birthday" to "Birthdays")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AutomationsScreen(env: AppEnv) {
    val ctx = LocalContext.current
    LaunchedEffect(Unit) { AutomationStore.load(ctx); EmergencyStop.load(ctx) }
    val rules by AutomationStore.rules.collectAsState()
    val pending by AutomationStore.pending.collectAsState()
    val stop by EmergencyStop.on.collectAsState()
    var editing by remember { mutableStateOf<Automations.Rule?>(null) }
    LaunchedEffect(env.data, rules) { AutomationEngine.run(ctx, env.data, actorFor(env), familySpace(env)) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Automations", null)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (stop) item { Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                Text("Paused by the emergency stop (Profile → Privacy centre).", Modifier.padding(14.dp)) } }
            item {
                Text("Automations run while ${Brand.NAME} is open and when your data changes. Android doesn't allow exact background timing, so nothing here promises it. Anything that creates a record asks you first unless you choose otherwise.",
                    style = MaterialTheme.typography.bodySmall)
            }
            if (pending.isNotEmpty()) {
                item { Text("Waiting for you", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
                items(pending, key = { it.key }) { p -> PendingCard(env, p) }
            }
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Your automations", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    TextButton(onClick = { editing = Automations.Rule("r" + System.currentTimeMillis(), "", Automations.Trigger.DUE_SOON, act = Automations.Act.NOTIFY) }) { Text("New") }
                }
            }
            if (rules.isEmpty()) item { Text("None yet. Start from a template below.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            items(rules, key = { it.id }) { r ->
                GlassCard(onClick = { editing = r }) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(r.name, fontWeight = FontWeight.SemiBold)
                            Text(describe(r), style = MaterialTheme.typography.bodySmall)
                        }
                        Switch(r.enabled, { AutomationStore.upsert(ctx, r.copy(enabled = it)) })
                    }
                }
            }
            item { Text("Templates", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
            items(Automations.TEMPLATES.filter { t -> rules.none { it.id == t.id } }, key = { "t" + it.id }) { t ->
                GlassCard {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) { Text(t.name, fontWeight = FontWeight.SemiBold); Text(describe(t), style = MaterialTheme.typography.bodySmall) }
                        FilledTonalButton(onClick = { AutomationStore.upsert(ctx, t) }) { Text("Turn on") }
                    }
                }
            }
        }
    }
    editing?.let { r -> RuleEditor(r, onDone = { editing = null }) }
}

private fun describe(r: Automations.Rule): String = buildString {
    append(r.trigger.label)
    if (r.types.isNotEmpty()) append(" (" + r.types.joinToString { t -> TYPE_CHOICES.firstOrNull { it.first == t }?.second ?: t } + ")")
    if (r.trigger == Automations.Trigger.DUE_SOON) append(", within ${r.withinDays} days")
    if (r.trigger == Automations.Trigger.DAILY) append(" at ${r.hour}:00")
    r.minAmount?.let { append(", ₹" + "%,.0f".format(it) + " or more") }
    if (r.keyword.isNotBlank()) append(", title has \"${r.keyword}\"")
    append(" → " + r.act.label.lowercase())
    if (r.askFirst) append(", asks first")
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun RuleEditor(r0: Automations.Rule, onDone: () -> Unit) {
    val ctx = LocalContext.current
    var r by remember { mutableStateOf(r0) }
    var min by remember { mutableStateOf(r0.minAmount?.let { "%.0f".format(it) } ?: "") }
    ModalBottomSheet(onDismissRequest = onDone) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Automation", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            OutlinedTextField(r.name, { r = r.copy(name = it) }, Modifier.fillMaxWidth(), label = { Text("Name") }, singleLine = true)
            Text("When", style = MaterialTheme.typography.labelLarge)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Automations.Trigger.values().forEach { t -> FilterChip(r.trigger == t, { r = r.copy(trigger = t) }, label = { Text(t.label) }) }
            }
            if (r.trigger != Automations.Trigger.DAILY) {
                Text("For", style = MaterialTheme.typography.labelLarge)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    TYPE_CHOICES.forEach { (k, n) -> FilterChip(k in r.types, { r = r.copy(types = if (k in r.types) r.types - k else r.types + k) }, label = { Text(n) }) }
                }
            }
            if (r.trigger == Automations.Trigger.DUE_SOON) OutlinedTextField(r.withinDays.toString(), { v -> r = r.copy(withinDays = v.toIntOrNull()?.coerceIn(0, 365) ?: r.withinDays) },
                Modifier.fillMaxWidth(), label = { Text("Days before") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            if (r.trigger == Automations.Trigger.DAILY) OutlinedTextField(r.hour.toString(), { v -> r = r.copy(hour = v.toIntOrNull()?.coerceIn(0, 23) ?: r.hour) },
                Modifier.fillMaxWidth(), label = { Text("Hour (0–23)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            if (r.trigger == Automations.Trigger.RECORD_SAVED) OutlinedTextField(min, { min = it }, Modifier.fillMaxWidth(), label = { Text("Only if amount is at least (₹, optional)") },
                singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
            OutlinedTextField(r.keyword, { r = r.copy(keyword = it) }, Modifier.fillMaxWidth(), label = { Text("Only if the title contains (optional)") }, singleLine = true)
            Text("Then", style = MaterialTheme.typography.labelLarge)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Automations.Act.values().forEach { a -> FilterChip(r.act == a, { r = r.copy(act = a) }, label = { Text(a.label) }) }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(r.askFirst, { r = r.copy(askFirst = it) }); Text("Ask me before each run")
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(enabled = r.name.isNotBlank(), onClick = { AutomationStore.upsert(ctx, r.copy(minAmount = min.toDoubleOrNull())); onDone() }) { Text("Save") }
                if (AutomationStore.rules.collectAsState().value.any { it.id == r.id }) OutlinedButton(onClick = { AutomationStore.remove(ctx, r.id); onDone() }) { Text("Delete") }
            }
        }
    }
}

@Composable
private fun PendingCard(env: AppEnv, p: AutomationStore.Pending) {
    val ctx = LocalContext.current
    val df = remember { SimpleDateFormat("d MMM", Locale.getDefault()) }
    GlassCard {
        Column(Modifier.padding(14.dp)) {
            Text(p.ruleName, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
            Text(p.act.label + ": " + p.title + (p.dueMillis?.let { " (" + df.format(Date(it)) + ")" } ?: ""), fontWeight = FontWeight.SemiBold)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                Button(onClick = { approvePending(ctx, env, p) }) { Text("Approve") }
                OutlinedButton(onClick = { AutomationStore.resolve(ctx, p.key); AuditLog.add(ctx, "Automation: ${p.ruleName}", p.title, "Dismissed by you") }) { Text("Dismiss") }
            }
        }
    }
}

fun approvePending(ctx: Context, env: AppEnv, p: AutomationStore.Pending, guardianApproved: Boolean = false) {
    val auth = com.google.firebase.auth.FirebaseAuth.getInstance()
    val account = auth.currentUser
    fun sameAccount() = account != null && account.uid == env.uid && auth.currentUser === account
    if (!sameAccount()) { Toast.makeText(ctx, "The signed-in account changed", Toast.LENGTH_LONG).show(); return }
    val d = PermissionEngine.decide(actorFor(env), familySpace(env), if (p.act == Automations.Act.NOTIFY || p.act == Automations.Act.ADD_TO_PLANNER) null else "tasks",
        PermissionEngine.Op.WRITE, EmergencyStop.on.value)
    if (!d.allowed) { Toast.makeText(ctx, d.reason, Toast.LENGTH_LONG).show(); return }
    if (d.approver == PermissionEngine.Approver.GUARDIAN && !guardianApproved) {
        askGuardian(ctx, env, p.act.label + ": " + p.title, p.ruleName, "automation",
            mapOf("act" to p.act.name, "title" to p.title, "dueMillis" to p.dueMillis, "key" to p.key, "ruleId" to p.ruleId, "ruleName" to p.ruleName))
        AutomationStore.resolve(ctx, p.key)
        return
    }
    val now = System.currentTimeMillis()
    val day = p.dueMillis?.let { startOfDay(it) + 12 * 3_600_000L - 86_400_000L }?.coerceAtLeast(noonToday()) ?: noonToday()
    val focusStore = if (p.act == Automations.Act.ADD_TO_PLANNER)
        PlannerFocusStore(ctx.getSharedPreferences("fh_planner", Context.MODE_PRIVATE)) else null
    val focusLease = focusStore?.bind(env.uid, startOfDay(now))
    env.scope.launch {
        try {
            if (!sameAccount()) return@launch
            when (p.act) {
                Automations.Act.CREATE_REMINDER -> env.repo.saveScoped(env.familyId, env.uid, "items", null,
                    mapOf("type" to "reminder", "title" to p.title, "dateMillis" to day, "time" to "09:00", "repeat" to "Once", "createdAt" to now, "createdByUid" to env.uid, "source" to "automation"), true)
                Automations.Act.CREATE_TASK -> env.repo.saveScoped(env.familyId, env.uid, "tasks", null,
                    mapOf("type" to "TASK", "title" to p.title, "isCompleted" to false, "status" to "Pending", "dueDateMillis" to (p.dueMillis ?: day), "createdAt" to now, "source" to "automation"), true)
                Automations.Act.NOTIFY -> check(AutomationEngine.notify(ctx, p.ruleName, p.title)) { "Notifications are disabled or could not be shown." }
                Automations.Act.ADD_TO_PLANNER -> {
                    if (focusStore?.append(focusLease, "• " + p.title) != true) {
                        if (focusStore?.isCurrent(focusLease) != true) return@launch
                        error("Could not save planner focus")
                    }
                }
            }
            if (!sameAccount()) return@launch
            AutomationStore.resolve(ctx, p.key)
            AuditLog.add(ctx, "Automation: ${p.ruleName}", p.act.label + ": " + p.title, "Approved and done")
            Toast.makeText(ctx, "Done", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            if (!sameAccount()) return@launch
            AuditLog.add(ctx, "Automation: ${p.ruleName}", p.title, "Failed: ${e.message?.take(80)}")
            Toast.makeText(ctx, "Not saved: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }
}

// ---------- Approvals ----------

@Composable
fun ApprovalsScreen(env: AppEnv) {
    val ctx = LocalContext.current
    LaunchedEffect(env.uid) { AutomationStore.load(ctx); com.familyhub.app.core.agent.AgentStore.load(ctx, env.uid) }
    val pending by AutomationStore.pending.collectAsState()
    val tasks by com.familyhub.app.core.agent.AgentStore.tasks(env.uid).collectAsState()
    val agentWaiting = tasks.filter { it.state == com.familyhub.app.core.agent.AgentLogic.TaskState.NEEDS_YOU }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Approvals", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item { Text("Everything waiting for your yes: AI agent steps, automation runs and family requests.", style = MaterialTheme.typography.bodySmall) }
            item { FamilyApprovals(env) }
            if (agentWaiting.isNotEmpty()) item { Text("AI tasks", fontWeight = FontWeight.Bold) }
            items(agentWaiting, key = { it.id }) { t ->
                GlassCard(onClick = { env.navigate("agent") }) {
                    Column(Modifier.padding(14.dp)) { Text(t.title, fontWeight = FontWeight.SemiBold); Text(t.currentStep?.title.orEmpty(), style = MaterialTheme.typography.bodySmall) }
                }
            }
            if (pending.isNotEmpty()) item { Text("Automations", fontWeight = FontWeight.Bold) }
            items(pending, key = { it.key }) { p -> PendingCard(env, p) }
            if (pending.isEmpty() && agentWaiting.isEmpty()) item { Text("Nothing from AI or automations is waiting.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
    }
}

// ---------- AI providers ----------

@Composable
fun AiProvidersScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var tick by remember(env.uid) { mutableIntStateOf(0) }
    val connected = remember(env.uid, tick) { ProviderKeys.connected(ctx) }
    var mode by remember(env.uid) { mutableStateOf(ProviderSettings.mode(ctx)) }
    var chosen by remember(env.uid) { mutableStateOf(ProviderSettings.chosen(ctx)) }
    var fallback by remember(env.uid) { mutableStateOf(ProviderSettings.fallback(ctx)) }
    var consent by remember(env.uid) { mutableStateOf(ProviderSettings.consent(ctx)) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("AI providers", env.onBack)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            GlassCard(onClick = { env.navigate("ai_settings") }) { Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.AutoAwesome, null); Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text("Free Google Gemini key", fontWeight = FontWeight.Bold)
                    Text("Save your key and confirm its free, unbilled account configuration", style = MaterialTheme.typography.bodySmall)
                }
                Icon(Icons.Outlined.ChevronRight, null)
            } }
            Text("SARAH AI is configured for free-tier providers only: Gemini, Groq and OpenRouter. Paid OpenAI and Anthropic routes are disabled. Free tiers have quotas and availability limits; check each provider's current terms. Keys stay encrypted on this phone.",
                style = MaterialTheme.typography.bodySmall)
            Text(com.familyhub.app.core.ai.FreeTierConfirmation.EXPLANATION, style = MaterialTheme.typography.bodySmall)
            GlassCard { Column(Modifier.padding(16.dp)) {
                Text("Who answers", fontWeight = FontWeight.Bold)
                listOf(AiRouting.Mode.MANUAL to "Manual: only the provider you pick", AiRouting.Mode.PREFERRED to "Preferred: your pick, then the fallbacks you tick",
                    AiRouting.Mode.AUTO to "Auto: the cheapest of the providers you tick").forEach { (m, t) ->
                    Row(verticalAlignment = Alignment.CenterVertically) { RadioButton(mode == m, { mode = m; ProviderSettings.setMode(ctx, m) }); Text(t) }
                }
                Text("Your pick", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 6.dp))
                Row(Modifier.horizontalScroll(androidx.compose.foundation.rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    AiRouting.FREE_TIER_PROVIDERS.sorted().forEach { id -> FilterChip(chosen == id, { chosen = id; ProviderSettings.setChosen(ctx, id) },
                        label = { Text(ProviderKeys.label(id).replace(" (free)", "").substringAfterLast(' ') + if (id in connected) "" else " (not ready)") }) }
                }
                if (mode != AiRouting.Mode.MANUAL) {
                    Text("Allowed as fallback", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 6.dp))
                    AiRouting.FREE_TIER_PROVIDERS.filter { it != chosen }.forEach { id ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(id in fallback, { v -> fallback = if (v) fallback + id else fallback - id; ProviderSettings.setFallback(ctx, fallback) })
                            Text(ProviderKeys.label(id) + if (id in connected) "" else " (not ready)")
                        }
                    }
                    Text("A fallback answer is labelled with its provider, and noted in the Privacy centre.", style = MaterialTheme.typography.bodySmall)
                }
            } }
            listOf<Pair<String, com.familyhub.app.core.ai.AiProvider>>("openrouter" to com.familyhub.app.core.ai.OpenRouterClient, "groq" to com.familyhub.app.core.ai.GroqClient).forEach { (id, client) ->
                var key by remember(env.uid, id) { mutableStateOf("") }
                var status by remember(env.uid, id) { mutableStateOf("") }
                var checkingKey by remember(env.uid, id) { mutableStateOf(false) }
                var model by remember(env.uid, id) { mutableStateOf(ProviderSettings.model(ctx, id)) }
                val savedKey = remember(env.uid, id, tick) { ProviderKeys.key(ctx, id) }
                val has = savedKey.isNotBlank()
                val confirmed = remember(env.uid, id, tick) { ProviderKeys.isFreeTierConfirmed(ctx, id) }
                fun recordFreeTierConfiguration(value: Boolean) {
                    val lease = AiSession.leaseFor(env.uid) ?: return
                    status = try {
                        ProviderKeys.setFreeTierConfirmed(ctx, lease, id, savedKey, value)
                        if (value) "Account configuration recorded for this saved key." else "Remote use paused. Your encrypted key is still saved."
                    } catch (e: Exception) { e.message ?: "Could not record account configuration." }
                    finally { tick++ }
                }
                GlassCard { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(ProviderKeys.label(id), fontWeight = FontWeight.Bold)
                    Text(if (has) "Saved key: " + KeyVault.masked(savedKey) + if (confirmed) " · Free-tier account confirmed" else " · Confirmation needed" else "No saved key", style = MaterialTheme.typography.bodySmall)
                    when (id) {
                        "openrouter" -> Text("Free: make a key at openrouter.ai/keys (email or Google, no card). The model \"openrouter/free\" picks a free model each time. Free models change often and have daily limits.", style = MaterialTheme.typography.bodySmall)
                        "groq" -> Text("Free tier: make a key at console.groq.com/keys and keep its organization on the Free plan. Free-tier models have usage limits.", style = MaterialTheme.typography.bodySmall)
                        else -> Text("Paid by ${ProviderKeys.label(id)} per use (an API key is billed separately from a ChatGPT or Claude subscription).", style = MaterialTheme.typography.bodySmall)
                    }
                    OutlinedTextField(key, { key = it }, Modifier.fillMaxWidth(), label = { Text(if (has) "New key (to replace)" else "Paste your ${ProviderKeys.label(id)} API key") }, singleLine = true,
                        visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation())
                    OutlinedTextField(model, { model = it }, Modifier.fillMaxWidth(), label = { Text("Model (blank = ${(client as? com.familyhub.app.core.ai.OpenAiCompat)?.DEFAULT_MODEL ?: AnthropicClient.DEFAULT_MODEL})") }, singleLine = true)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(enabled = key.isNotBlank() && !checkingKey, onClick = {
                            val lease = AiSession.leaseFor(env.uid) ?: return@Button
                            status = try {
                                ProviderKeys.save(ctx, lease, id, key)
                                key = ""
                                "Saved on this phone without contacting the provider. Confirm its account configuration below."
                            } catch (e: Exception) { e.message ?: "Could not save the key." }
                            finally { tick++ }
                        }) { Text("Save key") }
                        if (has) OutlinedButton(enabled = confirmed && !checkingKey, onClick = {
                            val lease = AiSession.leaseFor(env.uid) ?: return@OutlinedButton
                            checkingKey = true
                            status = "Checking…"
                            scope.launch {
                                val result = try {
                                    "Working: " + ProviderKeys.testSaved(ctx, lease, id) + " answered."
                                } catch (e: Exception) { e.message ?: "That key didn't work." }
                                if (AiSession.leaseFor(env.uid) == lease) status = result
                                else if (AiSession.uid == env.uid) status = "AI account configuration changed. Test the saved key again."
                                // This coroutine owns this row's busy flag, including cancellation by another provider's change.
                                checkingKey = false
                            }
                        }) { Text("Test saved key") }
                    }
                    if (has) Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = confirmed, enabled = !checkingKey, onCheckedChange = ::recordFreeTierConfiguration)
                        Text(com.familyhub.app.core.ai.FreeTierConfirmation.statement(id), style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                    }
                    if (has && ProviderKeys.hasPendingConfirmationChange(id)) TextButton(enabled = !checkingKey,
                        onClick = { recordFreeTierConfiguration(false) }) { Text("Retry saving paused state") }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { ProviderSettings.setModel(ctx, id, model); status = "Model saved" }) { Text("Save model") }
                        if (has) TextButton(enabled = !checkingKey, onClick = {
                            val lease = AiSession.leaseFor(env.uid) ?: return@TextButton
                            status = try {
                                ProviderKeys.disconnect(ctx, lease, id)
                                "Key removed"
                            } catch (e: Exception) { "Could not remove the key: ${e.message}" }
                            finally { tick++ }
                        }) { Text("Remove") }
                    }
                    if (status.isNotBlank()) Text(status, style = MaterialTheme.typography.bodySmall)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox("$id:family" in consent, { v -> consent = if (v) consent + "$id:family" else consent - "$id:family"; ProviderSettings.setConsent(ctx, consent) })
                        Text("Allow FamilyHub data (money, health and more) to be sent to ${ProviderKeys.label(id)} when I turn it on in a chat", style = MaterialTheme.typography.bodySmall)
                    }
                    val (pi, po) = ProviderSettings.price(ctx, id)
                    Text("Estimated this month: US$" + "%.4f".format(ProviderSettings.monthCost(ctx, id)) + " at US$$pi in / US$$po out per million tokens (edit prices to match your plan)",
                        style = MaterialTheme.typography.bodySmall)
                    var pin by remember { mutableStateOf(pi.toString()) }; var pout by remember { mutableStateOf(po.toString()) }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(pin, { pin = it }, Modifier.weight(1f), label = { Text("$ in /M") }, singleLine = true)
                        OutlinedTextField(pout, { pout = it }, Modifier.weight(1f), label = { Text("$ out /M") }, singleLine = true)
                        TextButton(onClick = { ProviderSettings.setPrice(ctx, id, pin.toDoubleOrNull() ?: pi, pout.toDoubleOrNull() ?: po); status = "Prices saved" }) { Text("Save") }
                    }
                } }
            }
            OutlinedButton(onClick = { env.navigate("ai_settings") }, modifier = Modifier.fillMaxWidth()) { Text("Gemini key, model and limits") }
            Text("Order now: " + AiRouter.order(ctx).joinToString(" → ") { ProviderKeys.label(it) }.ifBlank { "no connected provider" }, style = MaterialTheme.typography.bodySmall)
        }
    }
}
