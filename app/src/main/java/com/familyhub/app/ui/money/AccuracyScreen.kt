package com.familyhub.app.ui.money

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.money.Accuracy
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import kotlinx.coroutines.launch

/** Accuracy check: everything that can make balances or card figures wrong, most important first, each with a fix. */
@Composable
fun AccuracyScreen(env: AppEnv) {
    // Worked out away from the screen thread, so long histories don't make scrolling stutter.
    val issues by produceState<List<Accuracy.Issue>?>(null, env.data) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { Accuracy.check(env.data["items"].orEmpty(), env.data["expenses"].orEmpty()) }
    }
    val list = issues.orEmpty()
    val fixes by produceState(emptyList<Accuracy.Fix>(), env.data) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { Accuracy.autoFixes(env.data["expenses"].orEmpty(), System.currentTimeMillis(), env.data["items"].orEmpty()) }
    }
    val scope = rememberCoroutineScope()
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var confirm by remember { mutableStateOf(false) }
    var msg by remember { mutableStateOf("") }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false }, title = { Text("Fix ${fixes.size} entries?") },
        text = { Text("Opening balances from your bank's figures: ${fixes.count { it.collection == "items" }}. Link to card or account: ${fixes.count { it.why.startsWith("Linked") }}. Duplicate copies (${fixes.count { it.why.startsWith("Duplicate") }}) move to Recently deleted, keeping the most detailed one. Card bill payments " +
            "(${fixes.count { it.why.startsWith("Card bill") }}) stop counting as spending. You can restore anything from Data, backup & reset → Recently deleted.") },
        confirmButton = { TextButton(onClick = {
            confirm = false
            scope.launch {
                msg = try {
                    val (acc, ent) = fixes.partition { it.collection == "items" }
                    val n = env.repo.setFieldsMany(env.familyId, env.uid, "expenses", ent.map { it.rec to it.fields }) +
                        (if (acc.isEmpty()) 0 else env.repo.setFieldsMany(env.familyId, env.uid, "items", acc.map { it.rec to it.fields }))
                    com.familyhub.app.core.theme.Haptics.success(ctx); "Fixed $n entries."
                } catch (e: Exception) { com.familyhub.app.core.theme.Haptics.attention(ctx); "Couldn't fix: ${e.message}" }
            }
        }) { Text("Fix") } }, dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } })
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Accuracy check", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                GlassCard(strong = true) {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(if (list.isEmpty()) Icons.Outlined.Verified else Icons.Outlined.FactCheck, null,
                            tint = if (list.isEmpty()) Color(0xFF30D158) else MaterialTheme.colorScheme.primary, modifier = Modifier.size(32.dp))
                        Spacer(Modifier.width(12.dp))
                        Column {
                            Text(if (issues == null) "Checking…" else if (list.isEmpty()) "Everything matches" else "${list.size} things to fix", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                            Text(if (list.isEmpty()) "Balances, cards and entries look consistent." else "Fix the red ones first: they change your balances.",
                                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            if (fixes.isNotEmpty()) item {
                Button(onClick = { confirm = true }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.AutoFixHigh, null); Spacer(Modifier.width(8.dp)); Text("Fix ${fixes.size} automatically") }
            }
            if (msg.isNotBlank()) item { Text(msg, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary) }
            items(list) { i ->
                GlassCard(onClick = { env.navigate(i.route) }) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(when (i.severity) { 1 -> Icons.Outlined.ErrorOutline; 2 -> Icons.Outlined.WarningAmber; else -> Icons.Outlined.Info }, null,
                            tint = when (i.severity) { 1 -> Color(0xFFFF453A); 2 -> Color(0xFFFF9F0A); else -> MaterialTheme.colorScheme.onSurfaceVariant })
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(i.title, fontWeight = FontWeight.SemiBold)
                            Text(i.detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Icon(Icons.Outlined.ChevronRight, null)
                    }
                }
            }
            item {
                Text("Tip: connect Gmail or import bank and card statements regularly. Each import also records what the bank reported, so Sarah AI can tell you when it differs.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
