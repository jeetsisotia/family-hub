package com.familyhub.app.ui.money

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.familyhub.app.core.theme.GlassFilterChip
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.MerchantRecategorize
import com.familyhub.app.money.MerchantRecategorize.Mode
import com.familyhub.app.money.MerchantRules
import com.familyhub.app.money.Recategorize
import com.familyhub.app.ui.common.formatDate
import kotlinx.coroutines.launch

/**
 * The one merchant categorisation review (2.2), opened from the detail sheet's category picker and from Edit details.
 * Shows every transaction of this merchant in scope with date, amount, payment source, current and proposed category,
 * type, posting status and whether a person chose the current category; lets the person choose only this one, the
 * uncategorised ones, all eligible ones or a hand-picked selection; then confirms, writes in batches with progress,
 * reports exact success and failure counts, retries only what failed and offers Undo. Nothing is written before
 * Review and apply (except the original after Edit details, which the person already saved).
 */
@Composable
fun MerchantCategoryReview(
    auditKey: String,
    original: Rec,
    originalSaved: Boolean,
    category: String,
    all: List<Rec>,
    categoryItems: List<Rec>,
    canRemember: Boolean,
    onRemember: (merchant: String, category: String) -> Unit,
    write: suspend (List<Pair<Rec, Map<String, Any?>>>) -> Set<String>,
    onDone: () -> Unit
): Unit = key(auditKey) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val sync by com.familyhub.app.data.remote.SyncStatus.flow.collectAsState()
    val merchant = MerchantRules.merchantOf(original)
    val name = MerchantRules.label(merchant)
    val deleted = remember(categoryItems) { Recategorize.deletedCategoryNames(categoryItems) }
    val rows = remember(original, category) { MerchantRecategorize.rows(original, all, category, deleted) }
    var mode by remember { mutableStateOf(if (rows.any { it.uncategorised }) Mode.UNCATEGORISED else Mode.ONLY_THIS) }
    var selected by remember { mutableStateOf(MerchantRecategorize.defaultSelection(rows, mode)) }
    var rememberRule by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var period by remember { mutableStateOf("all") }
    var sort by remember { mutableStateOf("new") }
    var shown by remember { mutableIntStateOf(100) }
    var stage by remember { mutableStateOf("choose") }   // choose → confirm → applying → done
    var ok by remember { mutableIntStateOf(0) }
    var failed by remember { mutableStateOf(listOf<Recategorize.Change>()) }
    var applied by remember { mutableStateOf(listOf<Recategorize.Change>()) }
    var total by remember { mutableIntStateOf(0) }
    var undoCount by remember { mutableIntStateOf(-1) }
    val undone = undoCount >= 0
    val latestRows by rememberUpdatedState(all)
    val logIds = remember { mutableListOf<Long>() }

    var reviewed by remember { mutableStateOf(Recategorize.Plan(emptyList(), 0)) }
    var skipped by remember { mutableIntStateOf(0) }
    val now = remember { System.currentTimeMillis() }
    val visible = remember(rows, query, period, sort) {
        val q = query.trim().lowercase()
        rows.filter { r ->
            val d = (r.rec["dateMillis"] as? Number)?.toLong() ?: 0L
            (q.isEmpty() || listOf("title", "merchant", "category", "notes", "account", "card").any { (r.rec[it] as? String).orEmpty().lowercase().contains(q) } ||
                Ledger.amount(r.rec).toString().startsWith(q)) &&
                when (period) { "90" -> d >= now - 90L * 86_400_000L; "year" -> d >= now - 365L * 86_400_000L; else -> true }
        }.let { l -> when (sort) { "old" -> l.reversed(); "amount" -> l.sortedByDescending { Ledger.paiseOf(it.rec) }; else -> l } }
    }
    val tot = MerchantRecategorize.totals(rows, selected)
    fun plan() = MerchantRecategorize.plan(original, originalSaved, rows, if (mode == Mode.ONLY_THIS) emptySet() else selected, category)

    fun start(changes: List<Recategorize.Change>) {
        if (stage == "applying") return
        stage = "applying"; total = changes.size; ok = 0
        scope.launch {
            val progress = Recategorize.CheckedProgress(changes)
            val good = progress.committed
            try {
                progress.applyBatches { batch ->
                    write(batch.map { it.rec to it.fields }).also { ok += it.size }
                }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                // Stop at the first interruption. Retry requires another explicit tap.
            } finally {
                if (good.isNotEmpty()) logIds += CategoryAudit.add(ctx, auditKey, "${good.size} from $name to $category", Recategorize.Plan(good, 0))
            }
            skipped += progress.skipped
            applied = applied + good
            failed = progress.pending
            stage = "done"
        }
    }

    Dialog(onDismissRequest = { if (stage != "applying") onDone() }, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        val focus = androidx.compose.ui.platform.LocalFocusManager.current
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (stage == "applying" || stage == "done") {
                    Text("Use \"$category\" for $name?", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                }
                when (stage) {
                    "applying" -> {
                        Text("Updating $ok of $total…")
                        LinearProgressIndicator(progress = { if (total > 0) ok.toFloat() / total else 0f }, modifier = Modifier.fillMaxWidth())
                    }
                    "done" -> {
                        Text(if (undone) {
                            "Put back $undoCount of ${applied.size}. " +
                                if (undoCount < applied.size) "Skipped changed or unavailable transactions." else ""
                        } else "Updated ${applied.size} transaction${if (applied.size == 1) "" else "s"}." +
                            if (failed.isNotEmpty()) " ${failed.size} could not be confirmed. Check your connection and retry." else "")
                        if (skipped > 0) Text("$skipped skipped because the records changed or are no longer available.")
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (failed.isNotEmpty() && !undone) Button(enabled = sync.online, onClick = {
                                if (stage != "done") return@Button
                                val retry = MerchantRecategorize.remaining(Recategorize.Plan(failed, 0), all, category)
                                skipped += failed.size - retry.size
                                start(retry)
                            }) { Text("Retry ${failed.size}") }
                            if (applied.isNotEmpty() && !undone) OutlinedButton(enabled = sync.online, onClick = {
                                if (stage == "done") {
                                    stage = "applying"
                                    ok = 0
                                    total = applied.size
                                    scope.launch {
                                        try {
                                            for (batch in applied.chunked(Recategorize.CHECKED_BATCH)) {
                                                val safe = Recategorize.safeUndo(batch, latestRows)
                                                if (safe.isNotEmpty()) ok += write(safe).size
                                            }
                                            undoCount = ok
                                            if (ok == total) logIds.forEach { CategoryAudit.markUndone(ctx, auditKey, it) }
                                        } catch (e: kotlinx.coroutines.CancellationException) {
                                            throw e
                                        } catch (e: Exception) {
                                            android.widget.Toast.makeText(ctx, "Put back $ok of $total. Check Recent changes before retrying.", android.widget.Toast.LENGTH_LONG).show()
                                        } finally { stage = "done" }
                                    }
                                }
                            }) { Text("Undo") }
                            TextButton(onClick = onDone) { Text("Close") }
                        }
                        if (applied.isNotEmpty() && !undone) Text("Also listed in Finance → Recent changes, where it can be undone later.", style = MaterialTheme.typography.labelSmall)
                    }
                    else -> {
                        val showRows = mode != Mode.ONLY_THIS && rows.isNotEmpty()
                        // Measure the footer first. Options, filters and transactions share one scroll area.
                        // Keep short reviews compact instead of stretching a few options across the full screen;
                        // long merchant histories remain scrollable and the action row stays fully visible.
                        LazyColumn(Modifier.fillMaxWidth().heightIn(max = 620.dp)) {
                            item {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("Use \"$category\" for $name?", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                                    Text(when {
                                        rows.isEmpty() -> "No other payments from $name were found. You can change this payment only."
                                        else -> "${rows.size} other $name transaction${if (rows.size == 1) "" else "s"}: ${rows.count { it.uncategorised }} without a category, " +
                                            "${rows.count { it.alreadyCorrect }} already $category, ${rows.count { it.manual && !it.alreadyCorrect }} with a category you chose."
                                    }, style = MaterialTheme.typography.bodySmall)
                                    if (originalSaved) Text("This transaction is already saved as $category.", style = MaterialTheme.typography.labelSmall)
                                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        if (rows.isEmpty()) {
                                            Row(Modifier.fillMaxWidth().clickable { mode = Mode.ONLY_THIS; selected = emptySet() }, verticalAlignment = Alignment.CenterVertically) {
                                                RadioButton(selected = true, onClick = { mode = Mode.ONLY_THIS; selected = emptySet() })
                                                Column(Modifier.weight(1f)) {
                                                    Text("Just this payment", style = MaterialTheme.typography.bodyMedium)
                                                    Text("Only this payment will use $category.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                                }
                                            }
                                        } else {
                                            Text("Which payments should use $category?", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                                            val choices = listOf(
                                                Triple(Mode.ONLY_THIS, "Just this payment", "Change only the payment you opened."),
                                                Triple(Mode.UNCATEGORISED, "Payments without a category", "Change only matching payments that do not have a category yet."),
                                                Triple(Mode.ALL_ELIGIBLE, "All matching payments", "Also change automatic categories. Your own category choices stay as they are."),
                                                Triple(Mode.SELECTED, "Let me choose", "Pick exactly which matching payments to change.")
                                            )
                                            choices.forEach { (m, label, help) ->
                                                Row(Modifier.fillMaxWidth().clickable { mode = m; selected = MerchantRecategorize.defaultSelection(rows, m) }.padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                                                    RadioButton(selected = mode == m, onClick = { mode = m; selected = MerchantRecategorize.defaultSelection(rows, m) })
                                                    Column(Modifier.weight(1f)) {
                                                        Text(label, style = MaterialTheme.typography.bodyMedium)
                                                        Text(help, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                                    }
                                                }
                                            }
                                        }
                                    }
                                    if (canRemember) Column {
                                        Row(Modifier.fillMaxWidth().clickable { rememberRule = !rememberRule }, verticalAlignment = Alignment.CenterVertically) {
                                            Checkbox(checked = rememberRule, onCheckedChange = { rememberRule = it })
                                            Text("Automatically use $category for future $name payments", style = MaterialTheme.typography.bodySmall)
                                        }
                                        Text("You can change this later in Category rules.", Modifier.padding(start = 48.dp), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    if (showRows) {
                                        GlassInputField(value = query, onValueChange = { query = it.take(40) }, singleLine = true, label = { Text("Search these transactions") }, modifier = Modifier.fillMaxWidth())
                                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            GlassFilterChip(selected = period == "all", onClick = { period = "all" }, label = { Text("All dates") })
                                            GlassFilterChip(selected = period == "year", onClick = { period = "year" }, label = { Text("Last year") })
                                            GlassFilterChip(selected = period == "90", onClick = { period = "90" }, label = { Text("Last 90 days") })
                                            GlassFilterChip(selected = sort == "new", onClick = { sort = "new" }, label = { Text("Newest") })
                                            GlassFilterChip(selected = sort == "old", onClick = { sort = "old" }, label = { Text("Oldest") })
                                            GlassFilterChip(selected = sort == "amount", onClick = { sort = "amount" }, label = { Text("Amount") })
                                        }
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            Text("${tot.count} selected • ${inr(Ledger.rupees(tot.paise))}", Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
                                            TextButton(onClick = { mode = Mode.SELECTED; selected = selected + visible.filter { !it.alreadyCorrect }.map { it.key } }) { Text("Select all") }
                                            TextButton(onClick = { mode = Mode.SELECTED; selected = selected - visible.map { it.key }.toSet() }) { Text("Clear") }
                                        }
                                    }
                                }
                            }
                            if (showRows) {
                                items(visible.take(shown)) { r ->
                                    val on = r.key in selected
                                    Row(Modifier.fillMaxWidth().clickable(enabled = !r.alreadyCorrect) {
                                        mode = Mode.SELECTED; selected = if (on) selected - r.key else selected + r.key
                                    }.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Checkbox(checked = on || r.alreadyCorrect, enabled = !r.alreadyCorrect, onCheckedChange = {
                                            mode = Mode.SELECTED; selected = if (on) selected - r.key else selected + r.key
                                        })
                                        Column(Modifier.weight(1f)) {
                                            Text(MerchantRules.merchantOf(r.rec).ifBlank { "Payment" }, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
                                            val cur = (r.rec["category"] as? String).orEmpty().ifBlank { "No category" } +
                                                ((r.rec["subcategory"] as? String)?.takeIf { it.isNotBlank() && it != "None" }?.let { " › $it" } ?: "")
                                            Text(listOfNotNull(formatDate((r.rec["dateMillis"] as? Number)?.toLong()), Recategorize.sourceOf(r.rec).ifBlank { (r.rec["paymentMethod"] as? String).orEmpty() }.ifBlank { null },
                                                Ledger.type(r.rec).lowercase().replaceFirstChar { it.uppercase() },
                                                if (Ledger.isPosted(r.rec)) null else "pending or failed").joinToString(" • "),
                                                style = MaterialTheme.typography.labelSmall, color = Color(0xFF8A8A8E), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text(when {
                                                r.alreadyCorrect -> "$cur (already right)"
                                                on -> "$cur → $category"
                                                else -> cur + if (r.manual) " (chosen by you)" else if (r.uncategorised) "" else " (automatic)"
                                            }, style = MaterialTheme.typography.labelSmall, color = if (on) MaterialTheme.colorScheme.primary else Color.Unspecified, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                        Text(inr(Ledger.amount(r.rec)), style = MaterialTheme.typography.labelMedium)
                                    }
                                }
                                if (visible.size > shown) item { TextButton(onClick = { shown += 100 }) { Text("Show more (${visible.size - shown})") } }
                            }
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            val p = plan()
                            Button(modifier = Modifier.weight(1f), enabled = p.count > 0 || (canRemember && rememberRule), onClick = {
                                focus.clearFocus()
                                reviewed = p
                                stage = "confirm"
                            }) {
                                Text(if (p.count == 0) "Remember only" else "Review and apply (${p.count})")
                            }
                            TextButton(onClick = onDone) { Text(if (originalSaved) "Done" else "Cancel") }
                        }
                    }
                }
            }
        }
    }
    if (stage == "confirm") {
        val p = reviewed
        val stale = MerchantRecategorize.remaining(p, all, category).size != p.count
        AlertDialog(
            onDismissRequest = { stage = "choose" },
            title = { Text("Apply \"$category\"?") },
            text = {
                if (stale) Text("These transactions have changed. Close this review and reopen it to see the latest details.")
                else if (p.count > 0 && !sync.online) Text("Reconnect to check and apply these changes.")
                else Text((if (p.count > 0) "${p.count} transaction${if (p.count == 1) "" else "s"} will be checked online before changing to $category. Only the category changes; amounts, dates, accounts and links stay the same. " else "") +
                    (if (canRemember && rememberRule) "New $name transactions will start as $category." else ""))
            },
            confirmButton = {
                if (stale) TextButton(onClick = onDone) { Text("Close review") }
                else TextButton(enabled = p.count == 0 || sync.online, onClick = {
                    if (stage != "confirm") return@TextButton
                    if (canRemember && rememberRule) onRemember(merchant, category)
                    if (p.count == 0) { onDone() } else start(p.changes)
                }) { Text("Apply", fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { stage = "choose" }) { Text("Back") } }
        )
    }
}
