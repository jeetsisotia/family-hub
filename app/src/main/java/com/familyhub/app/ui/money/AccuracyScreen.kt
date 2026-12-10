package com.familyhub.app.ui.money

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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.SegmentedControl
import com.familyhub.app.money.Accuracy
import com.familyhub.app.money.FinanceMonth
import com.familyhub.app.money.Ledger
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.ui.home.Space
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import kotlinx.coroutines.launch

/** Accuracy check: everything that can make balances or card figures wrong, most important first, each with a fix. */
@Composable
fun AccuracyScreen(env: AppEnv, initialFamily: Boolean = Space.family.value) {
    var family by remember(env.uid, env.familyId) { mutableStateOf(initialFamily && env.familyId.isNotBlank()) }
    val context = androidx.compose.ui.platform.LocalContext.current
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Review transactions", env.onBack)
        if (env.familyId.isNotBlank()) {
            Box(Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
                SegmentedControl(listOf("Personal", "Family"), if (family) "Family" else "Personal", {
                    family = it == "Family"
                    Space.set(context, family)
                })
            }
        }
        key(env.uid, env.familyId, family) { TransactionReview(env, family) }
    }
}

@Composable
private fun TransactionReview(env: AppEnv, family: Boolean) {
    val data = remember(env.data, family) {
        env.data.mapValues { (_, records) -> records.filter { Ledger.isPersonal(it) != family } }
    }
    val transactions = data["expenses"].orEmpty()
    val instruments = data["items"].orEmpty()
    val issues by produceState<List<Accuracy.Issue>?>(null, data) {
        value = withContext(Dispatchers.Default) { Accuracy.check(instruments, transactions) }
    }
    val groups by produceState(emptyList<Accuracy.ReviewGroup>(), data) {
        value = withContext(Dispatchers.Default) { Accuracy.reviewGroups(instruments, transactions) }
    }
    val linkIssue = issues.orEmpty().firstOrNull { it.route == "accuracy" }
    val list = issues.orEmpty().filter { it.route !in setOf("transactions_untagged", "transactions_uncategorised", "accuracy") }
    val fixes by produceState(emptyList<Accuracy.Fix>(), data) {
        value = withContext(Dispatchers.Default) { Accuracy.linkFixes(instruments, transactions) }
    }
    val scope = rememberCoroutineScope()
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var confirm by remember(env.uid, env.familyId, family) { mutableStateOf(false) }
    var msg by remember(env.uid, env.familyId, family) { mutableStateOf("") }
    var selectedGroup by remember(env.uid, env.familyId, family) { mutableStateOf("") }
    var open by remember(env.uid, env.familyId, family) { mutableStateOf<Rec?>(null) }
    var editing by remember(env.uid, env.familyId, family) { mutableStateOf<Rec?>(null) }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false }, title = { Text("Fix ${fixes.size} entries?") },
        text = { Text("Apply the suggested payment sources and methods to these entries in this space?") },
        confirmButton = { TextButton(onClick = {
            confirm = false
            scope.launch {
                msg = try {
                    val n = env.repo.setFieldsMany(env.familyId, env.uid, "expenses", fixes.map { it.rec to it.fields })
                    com.familyhub.app.core.theme.Haptics.success(ctx); "Fixed $n entries."
                } catch (e: Exception) { com.familyhub.app.core.theme.Haptics.attention(ctx); "Couldn't fix: ${e.message}" }
            }
        }) { Text("Fix") } }, dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } })
    Column(Modifier.fillMaxSize()) {
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                GlassCard(strong = true) {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(if (list.isEmpty() && groups.isEmpty()) Icons.Outlined.Verified else Icons.Outlined.FactCheck, null,
                            tint = if (list.isEmpty() && groups.isEmpty()) Color(0xFF30D158) else MaterialTheme.colorScheme.primary, modifier = Modifier.size(32.dp))
                        Spacer(Modifier.width(12.dp))
                        Column {
                            Text(if (family) "Family" else "Personal", fontWeight = FontWeight.Bold,
                                style = MaterialTheme.typography.titleMedium)
                            Text(when {
                                issues == null -> "Checking transactions…"
                                list.isEmpty() && groups.isEmpty() -> "No issues to review."
                                else -> "Choose a group or review an account discrepancy."
                            },
                                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            if (fixes.isNotEmpty()) item {
                GlassCard(onClick = { confirm = true }) {
                    Column(Modifier.padding(14.dp)) {
                        Text(linkIssue?.title ?: "Review suggested payment sources", fontWeight = FontWeight.SemiBold)
                        Text("Review suggested payment sources (" + fixes.size + ")", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            if (msg.isNotBlank()) item { Text(msg, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary) }
            items(groups, key = { it.title }) { group ->
                TextButton(onClick = { selectedGroup = if (selectedGroup == group.title) "" else group.title },
                    modifier = Modifier.fillMaxWidth()) {
                    Text(group.title + " (" + group.entries.size + ")", modifier = Modifier.weight(1f))
                    Icon(if (selectedGroup == group.title) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null)
                }
            }
            val expanded = groups.firstOrNull { it.title == selectedGroup }
            if (expanded != null) items(expanded.entries, key = { "review:" + it.str("id") }) { entry ->
                GlassCard(onClick = { open = entry }) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(entry.str("title").ifBlank { "Transaction" }, modifier = Modifier.weight(1f))
                        Icon(Icons.Outlined.ChevronRight, null)
                    }
                }
            }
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
                Text("Tip: connect Gmail or import bank and card statements regularly. Each import also records what the bank reported, so SARAH AI can tell you when it differs.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
    open?.let { entry ->
        if (Ledger.type(entry) == "TRANSFER" && Ledger.isPosted(entry)) TransferReviewDialog(env, entry, instruments) { open = null }
        else TransactionDetails(env, entry, transactions, { open = null }) { editing = it }
    }
    editing?.let { entry -> TransactionForm(env, entry, FinanceMonth.Kind.EXPENSE) { editing = null } }

}

@Composable
private fun TransferReviewDialog(env: AppEnv, entry: Rec, items: List<Rec>, dismiss: () -> Unit) {
    val accounts = items.filter { Ledger.live(it) && it.str("type") == "account" && Ledger.id(it).isNotBlank() }
    fun existing(id: String, label: String): Rec? = accounts.singleOrNull {
        if (entry.str(id).isNotBlank()) Ledger.id(it) == entry.str(id)
        else entry.str(label).isNotBlank() && it.str("title") == entry.str(label)
    }
    val fixedFrom = existing("accountId", "account")
    val fixedTo = existing("toAccountId", "toAccount")
    var from by remember(entry) { mutableStateOf(fixedFrom) }
    var to by remember(entry) { mutableStateOf(fixedTo) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    AlertDialog(
        onDismissRequest = { if (!saving) dismiss() },
        title = { Text("Reconcile transfer") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(entry.str("title").ifBlank { "Transfer" })
                Text("From", style = MaterialTheme.typography.labelLarge)
                accounts.filter { fixedFrom == null || it == fixedFrom }.forEach { account ->
                    FilterChip(selected = from == account, onClick = { from = account },
                        label = { Text(account.str("title")) }, enabled = !saving && to != account)
                }
                Text("To", style = MaterialTheme.typography.labelLarge)
                accounts.filter { fixedTo == null || it == fixedTo }.forEach { account ->
                    FilterChip(selected = to == account, onClick = { to = account },
                        label = { Text(account.str("title")) }, enabled = !saving && from != account)
                }
                if (accounts.size < 2) Text("Add two accounts in this space to match this transfer.")
                if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
            }
        },
        confirmButton = {
            TextButton(enabled = !saving && from != null && to != null && from != to, onClick = {
                val source = from ?: return@TextButton
                val destination = to ?: return@TextButton
                saving = true
                error = ""
                scope.launch {
                    try {
                        env.repo.reconcileTransfer(env.familyId, env.uid, entry, source, destination)
                        dismiss()
                    } catch (cancelled: kotlinx.coroutines.CancellationException) {
                        throw cancelled
                    } catch (e: Exception) {
                        error = e.message ?: "Could not reconcile this transfer. Try again."
                    } finally {
                        saving = false
                    }
                }
            }) { Text("Save accounts") }
        },
        dismissButton = { TextButton(onClick = dismiss, enabled = !saving) { Text("Cancel") } }
    )
}
