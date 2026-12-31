package com.familyhub.app.ui.money

import com.familyhub.app.core.theme.GlassBottomSheet
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassFilterChip
import com.familyhub.app.core.theme.GlassInputField
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.FinanceMonth
import com.familyhub.app.money.Recategorize
import com.familyhub.app.money.Ledger
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.num
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * A record of each bulk category change, kept on this phone (last 20), so it can be checked and undone.
 * Undo checks the exact scoped version in the local snapshot before writing.
 */
object CategoryAudit {
    private const val PREFS = "category_audit"
    // Legacy logs lack ownership and version information. Never assign them to the next sign-in.
    fun key(uid: String, familyId: String) = "log:${uid.length}:$uid:$familyId"
    private const val KEEP = 20

    data class Entry(val at: Long, val label: String, val count: Int, val undone: Boolean, val json: JSONObject)

    fun list(ctx: Context, key: String): List<Entry> = try {
        val arr = JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(key, "[]"))
        (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Entry(o.getLong("at"), o.getString("label"), o.getJSONArray("rows").length(), o.optBoolean("undone"), o)
        }.sortedByDescending { it.at }
    } catch (_: Exception) { emptyList() }

    private fun save(ctx: Context, key: String, entries: List<JSONObject>) {
        val arr = JSONArray()
        entries.sortedByDescending { it.getLong("at") }.take(KEEP).forEach { arr.put(it) }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(key, arr.toString()).apply()
    }

    fun add(ctx: Context, key: String, label: String, plan: Recategorize.Plan, cardId: String? = null): Long {
        val previous = list(ctx, key)
        val at = maxOf(System.currentTimeMillis(), (previous.firstOrNull()?.at ?: 0L) + 1)
        val rows = JSONArray()
        plan.changes.forEach { c ->
            rows.put(JSONObject().apply {
                put("id", c.rec["id"] as? String)
                put("private", c.rec[PRIVATE_FLAG] == true)
                put("set", c.fields["category"] as? String)
                put("stamp", c.fields["updatedAt"])
                put("oldConfirmed", c.undo["categoryConfirmed"] ?: JSONObject.NULL)
                put("oldCategory", c.undo["category"] ?: JSONObject.NULL)
                put("oldSub", c.undo["subcategory"] ?: JSONObject.NULL)
            })
        }
        val o = JSONObject().put("at", at).put("label", label).put("rows", rows)
        if (cardId != null) o.put("cardId", cardId)
        save(ctx, key, previous.map { it.json } + o)
        return at
    }

    fun markUndone(ctx: Context, key: String, at: Long) {
        save(ctx, key, list(ctx, key).map { if (it.at == at) it.json.put("undone", true) else it.json })
    }

    /** The changes that put an entry back, for records that still carry the category this change set. */
    fun undoChanges(entry: Entry, current: List<Rec>): List<Pair<Rec, Map<String, Any?>>> {
        if (entry.undone) return emptyList()
        val rows = entry.json.getJSONArray("rows")
        val changes = (0 until rows.length()).mapNotNull { i ->
            val row = rows.getJSONObject(i)
            if (!row.has("stamp") || !row.has("private")) return@mapNotNull null
            Recategorize.Change(
                mapOf("id" to row.optString("id"), PRIVATE_FLAG to row.getBoolean("private")),
                mapOf("category" to row.getString("set"), "subcategory" to "None",
                    "categoryConfirmed" to true, "updatedAt" to row.getLong("stamp")),
                mapOf("category" to (row.opt("oldCategory") as? String),
                    "subcategory" to (row.opt("oldSub") as? String),
                    "categoryConfirmed" to (row.opt("oldConfirmed") as? Boolean))
            )
        }
        return Recategorize.safeUndo(changes, current)
    }
}

/** True if this person may change family money entries (Finance editing is on for them, and they are approved). */
fun canEditMoney(env: AppEnv): Boolean {
    val me = env.members.firstOrNull { it.uid == env.uid }
    return me != null && me.status == "ACTIVE" && me.canEditFinance
}

/**
 * Writes a category plan after the person confirmed it. Checks permission again just before writing, keeps a
 * record for Undo, and reports the real result. The screen updates at once from the phone's copy.
 */
fun applyCategoryPlan(env: AppEnv, ctx: Context, plan: Recategorize.Plan, label: String, onDone: (Long?) -> Unit = {}) {
    if (plan.count == 0) { Toast.makeText(ctx, "Nothing to change.", Toast.LENGTH_SHORT).show(); onDone(null); return }
    if (!canEditMoney(env)) {
        Toast.makeText(ctx, "Finance editing is turned off for you. Ask a family manager.", Toast.LENGTH_LONG).show()
        onDone(null); return
    }
    val at = CategoryAudit.add(ctx, CategoryAudit.key(env.uid, env.familyId), label, plan)
    onDone(at)
    val app = ctx.applicationContext
    env.scope.launch {
        try {
            val n = env.repo.setFieldsMany(env.familyId, env.uid, "expenses", plan.changes.map { it.rec to it.fields })
            Toast.makeText(app, "Updated $n ${if (n == 1) "transaction" else "transactions"}.", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(app, "Some changes could not be saved: ${e.message?.take(80)}", Toast.LENGTH_LONG).show()
        }
    }
}

/** Undoes one logged change. */
fun undoCategoryChange(env: AppEnv, ctx: Context, entry: CategoryAudit.Entry, finished: () -> Unit = {}) {
    val key = CategoryAudit.key(env.uid, env.familyId)
    if (!canEditMoney(env) || CategoryAudit.list(ctx, key).none { it.at == entry.at && !it.undone && it.json.toString() == entry.json.toString() }) {
        finished()
        return
    }
    val changes = CategoryAudit.undoChanges(entry, env.data["expenses"].orEmpty())
    if (changes.isEmpty()) { Toast.makeText(ctx, "Nothing to undo: entries changed or are unavailable.", Toast.LENGTH_LONG).show(); finished(); return }
    val app = ctx.applicationContext
    env.scope.launch {
        try {
            var n = 0
            for (batch in changes.chunked(Recategorize.CHECKED_BATCH)) {
                n += env.repo.commitReviewedCategories(env.familyId, env.uid, batch).size
            }
            if (n == entry.count) CategoryAudit.markUndone(app, key, entry.at)
            Toast.makeText(app, "Put back $n of ${entry.count}." + if (n < entry.count) " Skipped changed or unavailable transactions." else "", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(app, "Undo incomplete. Check Finance before retrying. ${e.message?.take(60)}", Toast.LENGTH_LONG).show()
        } finally { finished() }
    }
}

/** Pick a category (built-in and the family's own) for a kind. */
@Composable
fun CategoryPickerDialog(env: AppEnv, kind: FinanceMonth.Kind, title: String, onDismiss: () -> Unit, onPick: (String) -> Unit) {
    val items = env.data["items"].orEmpty()
    val expenses = env.data["expenses"].orEmpty()
    var adding by remember { mutableStateOf(false) }
    CategoryPickerSheet(items, kind, title, current = "", recentFrom = expenses, onDismiss = onDismiss, onNew = { adding = true }, onPick = onPick)
    if (adding) CategoryDialog(env, null, if (kind == FinanceMonth.Kind.INCOME) "Income" else "Spending", { adding = false }) { name ->
        adding = false; onPick(name)
    }
}

/**
 * Categories most recently chosen for entries of [kind], newest first, only ones still offered for that kind
 * (UAT build 244: the picker opens with the person's recent choices at the top).
 */
fun recentCategories(records: List<Rec>, allowed: List<String>, kind: FinanceMonth.Kind, max: Int = 6): List<String> {
    val ok = allowed.associateBy { FinanceMonth.normName(it) }
    return records.asSequence()
        .filter { !it.bool("isDeleted") && (if (kind == FinanceMonth.Kind.INCOME) it.str("type") == "INCOME" else it.str("type") != "INCOME") }
        .filter { it["categoryConfirmed"] == true || !Recategorize.imported(it) }
        .sortedByDescending { (it["updatedAt"] as? Number)?.toLong() ?: it.lng("dateMillis") ?: 0L }
        .mapNotNull { ok[FinanceMonth.normName(it.str("category"))] }
        .distinct().take(max).toList()
}

/**
 * The one category picker (D01, UAT build 244): a solid sheet with search, Recent, Built-in and the family's own
 * categories, offering only categories that fit the entry ([kind]: an income-only category such as Salary is never
 * offered for a spend). Built from [items], so a category created a moment ago is there at once.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CategoryPickerSheet(
    items: List<Rec>,
    kind: FinanceMonth.Kind,
    title: String,
    current: String,
    recentFrom: List<Rec> = emptyList(),
    onDismiss: () -> Unit,
    onNew: (() -> Unit)? = null,
    onPick: (String) -> Unit
) {
    val all = remember(items, kind) { categoriesFor(items, kind) }
    val builtIn = if (kind == FinanceMonth.Kind.INCOME) incomeCategories else spendingCategories
    val builtInNorm = remember(builtIn) { builtIn.map { FinanceMonth.normName(it) }.toSet() }
    val own = remember(all) { all.filter { FinanceMonth.normName(it) !in builtInNorm } }
    val recent = remember(recentFrom, all, kind) { recentCategories(recentFrom, all, kind) }
    var query by remember { mutableStateOf("") }
    val q = query.trim()
    fun match(c: String) = q.isEmpty() || c.contains(q, ignoreCase = true)
    GlassBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 20.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(bottom = 8.dp))
            GlassInputField(
                value = query, onValueChange = { query = it }, singleLine = true,
                label = { Text("Search categories") },
                leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
                trailingIcon = { if (query.isNotEmpty()) IconButton(onClick = { query = "" }) { Icon(Icons.Outlined.Close, contentDescription = "Clear search") } },
                shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()
            )
            LazyColumn(modifier = Modifier.fillMaxWidth().heightIn(max = 460.dp).padding(top = 6.dp)) {
                fun section(label: String, list: List<String>, keyPrefix: String) {
                    val shown = list.filter { match(it) }
                    if (shown.isEmpty()) return
                    item(key = "h$keyPrefix") {
                        Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                            modifier = Modifier.padding(top = 10.dp, bottom = 2.dp))
                    }
                    items(shown, key = { "$keyPrefix:$it" }) { c ->
                        val sel = FinanceMonth.normName(c) == FinanceMonth.normName(current)
                        Row(
                            Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(12.dp)).clickable { onPick(c) }
                                .background(if (sel) MaterialTheme.colorScheme.primary.copy(alpha = 0.10f) else androidx.compose.ui.graphics.Color.Transparent)
                                .padding(horizontal = 6.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            CategoryBadge(c, items, 30); Spacer(Modifier.width(12.dp))
                            Text(c, modifier = Modifier.weight(1f))
                            if (sel) Icon(Icons.Outlined.Check, contentDescription = "Current category", tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
                if (q.isEmpty()) section("Recent", recent, "r")
                section("Your categories", own, "o")
                section("Built in", builtIn, "b")
                if (q.isNotEmpty() && all.none { match(it) }) item {
                    Text("No category called \"$q\".", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(vertical = 12.dp))
                }
                if (onNew != null) item {
                    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable { onNew() }.padding(horizontal = 6.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Add, null); Spacer(Modifier.width(12.dp)); Text("New category", fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

/** "Move 12 transactions to Dining?" with what is left alone. */
@Composable
fun ConfirmCategoryPlan(env: AppEnv, plan: Recategorize.Plan, target: String, onDismiss: () -> Unit,
                        onSaved: (Long, Set<String>) -> Unit): Unit = key(plan, target, env.uid, env.familyId) {
    val sync by com.familyhub.app.data.remote.SyncStatus.flow.collectAsState()
    var pending by remember { mutableStateOf(plan.changes) }
    var moved by remember { mutableIntStateOf(0) }
    var conflicts by remember { mutableIntStateOf(0) }
    var paused by remember { mutableStateOf(false) }
    val app = LocalContext.current.applicationContext
    val saveScope = rememberCoroutineScope()
    var busy by remember(plan, env.uid, env.familyId) { mutableStateOf(false) }
    fun save() {
        if (busy || !sync.online) return
        if (!canEditMoney(env)) {
            Toast.makeText(app, "Finance editing is turned off.", Toast.LENGTH_LONG).show()
            return
        }
        busy = true
        val key = CategoryAudit.key(env.uid, env.familyId)
        saveScope.launch {
            val progress = Recategorize.CheckedProgress(pending)
            val committed = progress.committed
            var auditAt: Long? = null
            try {
                progress.applyBatches { batch ->
                    env.repo.commitReviewedCategories(env.familyId, env.uid, batch.map { it.rec to it.fields })
                }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                paused = true
            } finally {
                busy = false
                if (committed.isNotEmpty()) {
                    auditAt = CategoryAudit.add(app, key, "${committed.size} to $target", Recategorize.Plan(committed, 0))
                }
            }
            pending = progress.pending
            moved += committed.size
            conflicts += progress.skipped
            auditAt?.let { onSaved(it, committed.map { c -> Ledger.instrumentRouteKey(c.rec) }.toSet()) }
            if (pending.isEmpty()) {
                val detail = if (conflicts > 0) " $conflicts changed or unavailable entries skipped." else ""
                Toast.makeText(app, "Moved $moved of ${plan.count}.$detail", Toast.LENGTH_LONG).show()
                onDismiss()
            }
        }
    }
    GlassDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text(if (plan.count == 0) "Nothing to change" else if (paused) "Finish moving to $target?" else "Move ${plan.count} ${if (plan.count == 1) "transaction" else "transactions"} to $target?") },
        text = {
            Text(
                buildString {
                    if (paused) append("$moved moved, $conflicts skipped, ${pending.size} unconfirmed. Check your connection and permissions. Retry checks only unconfirmed entries.\n\n")
                    if (!sync.online && plan.count > 0) append("Reconnect to continue.\n\n")
                    if (plan.count > 0) append("We check online and skip entries that have changed. Only the category changes. You can undo this from Finance → Categories → Recent changes.")
                    if (plan.skipped > 0) append("\n\n${plan.skipped} left as they are (already in $target, deleted, or a transfer or card payment).")
                }
            )
        },
        confirmButton = { if (plan.count > 0) TextButton(enabled = !busy && sync.online, onClick = { save() }) { Text(if (busy) "Saving…" else if (paused) "Retry ${pending.size}" else "Move ${plan.count}", fontWeight = FontWeight.Bold) } },
        dismissButton = { TextButton(enabled = !busy, onClick = onDismiss) { Text(if (paused) "Close" else if (plan.count > 0) "Cancel" else "OK") } }
    )
}

/**
 * "Apply to existing transactions": choose past entries for [category], one by one or all shown, then confirm.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ApplyToExistingSheet(env: AppEnv, category: String, kind: FinanceMonth.Kind, onDismiss: () -> Unit) {
    val expenses = env.data["expenses"].orEmpty()
    var query by remember { mutableStateOf("") }
    var onlyUncat by remember { mutableStateOf(true) }
    var period by remember { mutableStateOf("All time") }
    var picked by remember(env.uid, env.familyId, category, kind) { mutableStateOf(setOf<String>()) }
    var confirm by remember(env.uid, env.familyId, category, kind) { mutableStateOf<Recategorize.Plan?>(null) }
    val now = remember { System.currentTimeMillis() }
    val range = when (period) {
        "This month" -> FinanceMonth.month(now)
        "Last 3 months" -> FinanceMonth.Range(FinanceMonth.month(now, -2).from, FinanceMonth.month(now).to)
        else -> FinanceMonth.Range(0L, Long.MAX_VALUE)
    }
    val shown = remember(expenses, query, onlyUncat, period, kind, category) {
        Recategorize.eligible(expenses, kind, range.from, range.to, query, onlyUncat, exclude = category)
            .distinctBy { Ledger.instrumentRouteKey(it) }
    }
    val fmt = remember { SimpleDateFormat("d MMM yyyy", Locale.getDefault()) }
    GlassBottomSheet(onDismissRequest = onDismiss) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
            Text("Apply \"$category\" to existing transactions", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(8.dp))
            GlassInputField(
                value = query, onValueChange = { query = it }, singleLine = true, placeholder = { Text("Search name, shop, amount") },
                leadingIcon = { Icon(Icons.Outlined.Search, null) }, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()
            )
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                listOf("All time", "Last 3 months", "This month").forEach { p ->
                    GlassFilterChip(selected = period == p, onClick = { period = p }, label = { Text(p) })
                }
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("Only uncategorised", modifier = Modifier.weight(1f))
                Switch(checked = onlyUncat, onCheckedChange = { onlyUncat = it })
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("${shown.size} shown · ${picked.size} selected", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                TextButton(onClick = { picked = picked + shown.map { Ledger.instrumentRouteKey(it) } }, enabled = shown.isNotEmpty()) { Text("Select all shown") }
                if (picked.isNotEmpty()) TextButton(onClick = { picked = emptySet() }) { Text("Clear") }
            }
            LazyColumn(Modifier.fillMaxWidth().heightIn(max = 380.dp)) {
                if (shown.isEmpty()) item { Text("No matching transactions.", Modifier.padding(16.dp)) }
                items(shown, key = { Ledger.instrumentRouteKey(it) }) { r ->
                    val id = Ledger.instrumentRouteKey(r)
                    Row(
                        Modifier.fillMaxWidth().clickable { picked = if (id in picked) picked - id else picked + id }.padding(vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Checkbox(checked = id in picked, onCheckedChange = { picked = if (it) picked + id else picked - id })
                        Column(Modifier.weight(1f)) {
                            Text(r.str("title").ifBlank { r.str("merchant") }.ifBlank { "Entry" }, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                listOf(FinanceMonth.categoryOf(r), Recategorize.sourceOf(r), r.lng("dateMillis")?.let { fmt.format(Date(it)) })
                                    .filterNotNull().filter { it.isNotBlank() }.joinToString(" · "),
                                style = MaterialTheme.typography.bodySmall, maxLines = 1
                            )
                        }
                        Text(inr(r.num("amountInr") ?: 0.0), fontWeight = FontWeight.SemiBold)
                    }
                }
            }
            Button(
                onClick = { confirm = Recategorize.forRoutes(expenses, picked, category) },
                enabled = picked.isNotEmpty(),
                modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp)
            ) { Text(if (picked.isEmpty()) "Select transactions" else "Apply to ${picked.size}") }
        }
    }
    confirm?.let { p ->
        ConfirmCategoryPlan(env, p, category, { confirm = null }) { _, saved ->
            picked = picked - saved
            if (picked.isEmpty()) onDismiss()
        }
    }
}

/** The last bulk category changes on this phone, each with Undo. */
@Composable
fun RecentCategoryChanges(env: AppEnv) {
    val ctx = LocalContext.current
    var tick by remember { mutableIntStateOf(0) }
    val key = CategoryAudit.key(env.uid, env.familyId)
    var busy by remember(key) { mutableStateOf(false) }
    val log = remember(key, tick) { CategoryAudit.list(ctx, key) }
    val fmt = remember { SimpleDateFormat("d MMM, h:mm a", Locale.getDefault()) }
    if (log.isEmpty()) {
        Text("No bulk changes yet.", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(12.dp)); return
    }
    Column {
        log.take(8).forEach { e ->
            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Moved " + e.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(fmt.format(Date(e.at)) + if (e.undone) " · undone" else "", style = MaterialTheme.typography.bodySmall)
                }
                if (!e.undone) TextButton(enabled = !busy, onClick = {
                    if (!busy) {
                        busy = true
                        undoCategoryChange(env, ctx, e) { busy = false; tick++ }
                    }
                }) { Text("Undo") }
            }
        }
    }
}
