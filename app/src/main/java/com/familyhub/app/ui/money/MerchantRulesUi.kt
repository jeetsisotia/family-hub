package com.familyhub.app.ui.money

import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassFilterChip
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.FinanceMonth
import com.familyhub.app.money.MerchantRules
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.launch

/**
 * Money 2.2: the merchant rules SARAH uses to categorise new transactions, in one place. Each rule can have its category
 * changed, be turned off (kept, but used for nothing), be deleted after a confirmation, or be applied again to that
 * merchant's existing entries through the same preview as everywhere else (nothing changes before Apply).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MerchantRulesScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val items = env.data["items"].orEmpty()
    val ledger = env.data["expenses"].orEmpty()
    val rules = MerchantRules.all(items)
    var changing by remember { mutableStateOf<Rec?>(null) }
    var deleting by remember { mutableStateOf<Rec?>(null) }
    var reapply by remember { mutableStateOf<Rec?>(null) }

    fun update(rule: Rec, fields: Map<String, Any?>, done: String) {
        env.scope.launch {
            try {
                env.repo.saveScoped(env.familyId, env.uid, "items", rule, fields + ("updatedAt" to System.currentTimeMillis()), rule[PRIVATE_FLAG] == true)
                Toast.makeText(ctx, done, Toast.LENGTH_SHORT).show()
            } catch (e: Exception) { Toast.makeText(ctx, "Not saved: " + (e.message ?: "try again"), Toast.LENGTH_LONG).show() }
        }
    }

    reapply?.let { rule ->
        val covered = MerchantRules.covered(rule, ledger)
        val latest = covered.maxByOrNull { it.lng("dateMillis") ?: 0L }
        if (latest == null) { reapply = null; Toast.makeText(ctx, "No entries from this merchant yet.", Toast.LENGTH_SHORT).show() }
        else {
            MerchantCategoryReview(
                auditKey = CategoryAudit.key(env.uid, env.familyId),
                original = latest, originalSaved = false, category = rule.str("category"), all = ledger, categoryItems = items,
                canRemember = false, onRemember = { _, _ -> },
                write = { changes -> env.repo.setFieldsMany(env.familyId, env.uid, "expenses", changes) },
                onDone = { reapply = null }
            )
            return
        }
    }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Category rules", onBack = env.onBack, compact = true) {}
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Text("When you choose \"Remember for this merchant\", new transactions from it get that category. " +
                    "Rules are private to you. Turning a rule off keeps it but stops it categorising anything.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (rules.isEmpty()) item { Text("No rules yet.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            items(rules, key = { (if (it[PRIVATE_FLAG] == true) "p:" else "f:") + it.str("id") }) { rule ->
                val off = rule["disabled"] == true
                val count = MerchantRules.covered(rule, ledger).size
                GlassCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(rule.str("title").ifBlank { rule.str("merchant") }, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                            if (off) Text("Off", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.error)
                        }
                        Text("→ " + rule.str("category") + " · " + com.familyhub.app.ui.common.plural(count, "entry", "entries") + " from this merchant",
                            style = MaterialTheme.typography.bodySmall)
                        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                            TextButton(onClick = { changing = rule }) { Text("Category") }
                            TextButton(onClick = { update(rule, mapOf("disabled" to !off), if (off) "Rule turned on" else "Rule turned off") }) { Text(if (off) "Turn on" else "Turn off") }
                            TextButton(enabled = !off && count > 0, onClick = { reapply = rule }) { Text("Reapply") }
                            TextButton(onClick = { deleting = rule }) { Text("Delete", color = MaterialTheme.colorScheme.error) }
                        }
                    }
                }
            }
        }
    }

    changing?.let { rule ->
        val options = categoriesFor(items, FinanceMonth.Kind.EXPENSE) + categoriesFor(items, FinanceMonth.Kind.INCOME)
        var pick by remember(rule) { mutableStateOf(rule.str("category")) }
        AlertDialog(onDismissRequest = { changing = null }, title = { Text("Category for " + rule.str("title")) },
            text = {
                FlowRow(Modifier.verticalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    options.distinctBy { FinanceMonth.normName(it) }.forEach { c -> GlassFilterChip(selected = pick == c, onClick = { pick = c }, label = { Text(c) }) }
                }
            },
            confirmButton = { TextButton(enabled = pick.isNotBlank() && pick != rule.str("category"), onClick = {
                update(rule, mapOf("category" to pick), "Rule updated. Use Reapply to change past entries."); changing = null
            }) { Text("Save") } },
            dismissButton = { TextButton(onClick = { changing = null }) { Text("Cancel") } })
    }

    deleting?.let { rule ->
        AlertDialog(onDismissRequest = { deleting = null }, title = { Text("Delete this rule?") },
            text = { Text("New transactions from " + rule.str("title") + " will no longer get " + rule.str("category") + " automatically. Past entries keep their categories.") },
            confirmButton = { TextButton(onClick = {
                deleting = null
                env.scope.launch {
                    try { env.repo.deleteScoped(env.familyId, env.uid, "items", rule); Toast.makeText(ctx, "Rule deleted", Toast.LENGTH_SHORT).show() }
                    catch (e: Exception) { Toast.makeText(ctx, "Not deleted: " + (e.message ?: "try again"), Toast.LENGTH_LONG).show() }
                }
            }) { Text("Delete", color = MaterialTheme.colorScheme.error) } },
            dismissButton = { TextButton(onClick = { deleting = null }) { Text("Cancel") } })
    }
}
