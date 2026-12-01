package com.familyhub.app.ui.home

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.agent.AgentLogic
import com.familyhub.app.core.agent.AgentStore
import com.familyhub.app.core.platform.AuditLog
import com.familyhub.app.core.platform.AutomationStore
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.modules.allAlerts
import com.familyhub.app.ui.modules.str
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private data class Note(val group: String, val title: String, val sub: String, val at: Long, val icon: ImageVector, val route: String)

/** Everything that wants your attention, grouped: needs you, due soon, messages, and what AI and automations did. */
@Composable
fun NotificationCentreScreen(env: AppEnv) {
    val ctx = LocalContext.current
    LaunchedEffect(env.uid) { AutomationStore.load(ctx); AgentStore.load(ctx, env.uid); AuditLog.load(ctx) }
    val pending by AutomationStore.pending.collectAsState()
    val tasks by AgentStore.tasks(env.uid).collectAsState()
    val audit by AuditLog.entries.collectAsState()
    val approvals by key(env.uid, env.familyId) {
        remember(env.repo) { env.repo.observeFamilyApprovals(env.familyId, env.uid) }.collectAsState(initial = emptyList())
    }
    val now = System.currentTimeMillis()
    val df = remember { SimpleDateFormat("d MMM, h:mm a", Locale.getDefault()) }
    val notes = remember(env.data, pending, tasks, audit, approvals) {
        val out = ArrayList<Note>()
        approvals.filter { it.str("status") == "pending" && it.str("requesterUid") != env.uid }
            .forEach { out.add(Note("Needs you", it.str("title"), "Request from " + it.str("requesterName"), (it["createdAt"] as? Number)?.toLong() ?: now, Icons.Outlined.PanTool, "approvals")) }
        tasks.filter { it.state == AgentLogic.TaskState.NEEDS_YOU }
            .forEach { out.add(Note("Needs you", it.title, it.currentStep?.title.orEmpty(), it.updatedAt, Icons.Outlined.SmartToy, "agent")) }
        pending.forEach { out.add(Note("Needs you", it.title, it.ruleName, it.at, Icons.Outlined.Bolt, "automations")) }
        runCatching { allAlerts(env.data) }.getOrDefault(emptyList()).filter { it.dateMillis <= now + 7 * 86_400_000L }
            .forEach { out.add(Note(if (it.overdue) "Overdue" else "Due this week", it.title, it.label, it.dateMillis, if (it.overdue) Icons.Outlined.ErrorOutline else Icons.Outlined.Event, it.route)) }
        audit.take(15).forEach { out.add(Note("AI and automations", it.what, it.actor + " · " + it.result, it.at, Icons.Outlined.AutoAwesome, "privacy")) }
        out
    }
    val order = listOf("Needs you", "Overdue", "Due this week", "AI and automations")
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Notifications", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 100.dp)) {
            if (notes.isEmpty()) item { Text("You're all caught up.", color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(16.dp)) }
            order.forEach { g ->
                val l = notes.filter { it.group == g }.let { if (g == "AI and automations") it.sortedByDescending { n -> n.at } else it.sortedBy { n -> n.at } }
                if (l.isNotEmpty()) {
                    item(key = "h$g") { Text(g, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 12.dp, bottom = 4.dp)) }
                    items(l) { n ->
                        ListItem(headlineContent = { Text(n.title, maxLines = 1) }, supportingContent = { Text(n.sub + " · " + df.format(Date(n.at)), maxLines = 1) },
                            leadingContent = { Icon(n.icon, null, tint = if (g == "Overdue" || g == "Needs you") MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary) },
                            modifier = Modifier.clickable { env.navigate(n.route) })
                    }
                }
            }
        }
    }
}
