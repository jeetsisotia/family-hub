package com.familyhub.app.ui.money

import com.familyhub.app.core.theme.GlassDialog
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.Duplicates
import com.familyhub.app.money.FinanceMonth
import com.familyhub.app.money.Ledger
import com.familyhub.app.ui.home.Space
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.num
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** "Not duplicates" choices and a log of removals (for Undo), kept on this phone. */
object DuplicatePrefs {
    fun scope(env: AppEnv, personal: Boolean) =
        JSONArray().put(env.uid).put(if (personal) "" else env.familyId).put(personal).toString()

    private fun prefs(ctx: Context, scope: String) =
        ctx.getSharedPreferences("duplicates", Context.MODE_PRIVATE) to scope

    fun excluded(ctx: Context, scope: String): Set<String> =
        prefs(ctx, scope).let { (p, key) -> p.getStringSet("excluded:" + key, emptySet()).orEmpty() }

    fun exclude(ctx: Context, scope: String, key: String) {
        val (p, storedKey) = prefs(ctx, scope)
        p.edit().putStringSet("excluded:" + storedKey, excluded(ctx, scope) + key).apply()
    }

    data class Removal(val at: Long, val label: String, val ids: List<Pair<String, Boolean>>, val keepId: String, val undone: Boolean)

    fun log(ctx: Context, scope: String): List<Removal> = try {
        val (p, key) = prefs(ctx, scope)
        val arr = JSONArray(p.getString("log:" + key, "[]"))
        (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            val ids = o.getJSONArray("ids")
            Removal(
                o.getLong("at"), o.getString("label"),
                (0 until ids.length()).map { ids.getJSONObject(it).let { x -> x.getString("id") to x.optBoolean("private") } },
                o.optString("keep"), o.optBoolean("undone")
            )
        }.sortedByDescending { it.at }
    } catch (_: Exception) { emptyList() }

    private fun saveLog(ctx: Context, scope: String, list: List<Removal>) {
        val arr = JSONArray()
        list.sortedByDescending { it.at }.take(20).forEach { r ->
            arr.put(JSONObject().put("at", r.at).put("label", r.label).put("keep", r.keepId).put("undone", r.undone)
                .put("ids", JSONArray().apply { r.ids.forEach { (id, p) -> put(JSONObject().put("id", id).put("private", p)) } }))
        }
        val (p, key) = prefs(ctx, scope)
        p.edit().putString("log:" + key, arr.toString()).apply()
    }

    fun add(ctx: Context, scope: String, r: Removal) = saveLog(ctx, scope, log(ctx, scope) + r)
    fun markUndone(ctx: Context, scope: String, at: Long) = saveLog(ctx, scope, log(ctx, scope).map { if (it.at == at) it.copy(undone = true) else it })
}

/**
 * Finance → Duplicates: entries that look like one payment saved more than once, with why, how sure, and which
 * one to keep. Nothing is removed without a confirmation that says how many; removed entries go to Recently
 * deleted, remember which entry was kept, and can be put back from here.
 */
@Composable
fun DuplicatesScreen(env: AppEnv) {
    val personal = !Space.family.value || env.familyId.isBlank()
    val scope = DuplicatePrefs.scope(env, personal)
    key(scope) { DuplicateReview(env, personal, scope) }
}

@Composable
private fun DuplicateReview(env: AppEnv, personal: Boolean, scope: String) {
    val ctx = LocalContext.current
    var tick by remember { mutableIntStateOf(0) }
    val expenses = remember(env.data, personal) { env.data["expenses"].orEmpty().filter { Ledger.isPersonal(it) == personal } }
    val excluded = remember(tick) { DuplicatePrefs.excluded(ctx, scope) }
    val groups = remember(expenses, excluded) { Duplicates.find(expenses, excluded) }
    // Per group: which entry to keep and which to remove (the suggestion until changed).
    val keepChoice = remember { mutableStateMapOf<String, String>() }
    val removeChoice = remember { mutableStateMapOf<String, Set<String>>() }
    var confirm by remember { mutableStateOf<Pair<Duplicates.Group, List<Rec>>?>(null) }
    val log = remember(tick) { DuplicatePrefs.log(ctx, scope) }
    val fmt = remember { SimpleDateFormat("d MMM yyyy, h:mm a", Locale.getDefault()) }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Duplicates", onBack = env.onBack, compact = true)
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 48.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                Text(
                    "Pick the entry to keep with the round button; ticked entries are removed. " +
                        "Entries with the same amount and direction within a day and a half, plus the same reference, card ending " +
                        "or shop. Amount alone is never enough. Check each one: nothing is removed until you confirm, and removed " +
                        "entries go to Recently deleted.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.65f)
                )
            }
            if (groups.isEmpty()) item {
                GlassCard(Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.CheckCircle, null, tint = Color(0xFF34C759)); Spacer(Modifier.width(10.dp))
                        Text("No suspected duplicates.")
                    }
                }
            }
            items(groups, key = { it.key }) { g ->
                val keepId = keepChoice[g.key] ?: g.keep.str("id")
                val removeIds = removeChoice[g.key] ?: g.records.map { it.str("id") }.filter { it != keepId }.toSet()
                GlassCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            val high = g.confidence == Duplicates.Confidence.HIGH
                            Text(
                                if (high) "Very likely" else "Possible",
                                color = Color.White, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.clip(RoundedCornerShape(6.dp))
                                    .background(if (high) Color(0xFFFF9500) else Color(0xFF8E8E93)).padding(horizontal = 8.dp, vertical = 2.dp)
                            )
                            Spacer(Modifier.width(8.dp))
                            Text("${g.records.size} entries", style = MaterialTheme.typography.bodySmall)
                        }
                        Spacer(Modifier.height(6.dp))
                        g.reasons.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall) }
                        g.cautions.forEach {
                            Text("! $it", style = MaterialTheme.typography.bodySmall, color = Color(0xFFFF3B30))
                        }
                        Spacer(Modifier.height(6.dp))
                        g.records.forEach { r ->
                            val id = r.str("id")
                            val isKeep = id == keepId
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable {
                                    keepChoice[g.key] = id
                                    removeChoice[g.key] = g.records.map { it.str("id") }.filter { it != id }.toSet()
                                }.padding(vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                RadioButton(selected = isKeep, onClick = {
                                    keepChoice[g.key] = id
                                    removeChoice[g.key] = g.records.map { it.str("id") }.filter { it != id }.toSet()
                                })
                                Column(Modifier.weight(1f)) {
                                    Text(r.str("title").ifBlank { r.str("merchant") }.ifBlank { "Entry" }, maxLines = 1, overflow = TextOverflow.Ellipsis,
                                        fontWeight = if (isKeep) FontWeight.SemiBold else FontWeight.Normal)
                                    Text(
                                        listOf(Duplicates.origin(r), FinanceMonth.categoryOf(r), r.lng("dateMillis")?.let { fmt.format(Date(it)) })
                                            .filterNotNull().joinToString(" · "),
                                        style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis
                                    )
                                }
                                Column(horizontalAlignment = Alignment.End, modifier = Modifier.padding(start = 6.dp)) {
                                    Text(inr(r.num("amountInr") ?: 0.0), fontWeight = FontWeight.SemiBold)
                                    Text(
                                        if (isKeep) "Keep" else if (id in removeIds) "Remove" else "Leave",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (isKeep) Color(0xFF34C759) else if (id in removeIds) Color(0xFFFF3B30) else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                                    )
                                }
                                if (!isKeep) Checkbox(checked = id in removeIds, onCheckedChange = { on ->
                                    removeChoice[g.key] = if (on) removeIds + id else removeIds - id
                                })
                            }
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            TextButton(onClick = { DuplicatePrefs.exclude(ctx, scope, g.key); tick++ }) { Text("Not duplicates") }
                            Spacer(Modifier.width(6.dp))
                            Button(enabled = removeIds.isNotEmpty(), onClick = {
                                confirm = g to g.records.filter { it.str("id") in removeIds && it.str("id") != keepId }
                            }) { Text("Remove ${removeIds.size}") }
                        }
                    }
                }
            }
            if (log.isNotEmpty()) {
                item { Text("Removed recently", style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(start = 4.dp, top = 8.dp)) }
                item {
                    GlassCard(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(vertical = 4.dp)) {
                            log.take(8).forEach { r ->
                                Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text(r.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(fmt.format(Date(r.at)) + if (r.undone) " · put back" else "", style = MaterialTheme.typography.bodySmall)
                                    }
                                    if (!r.undone) TextButton(onClick = { undoRemoval(env, ctx, scope, r) { tick++ } }) { Text("Undo") }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    confirm?.let { (g, remove) ->
        val keep = g.records.firstOrNull { it.str("id") == (keepChoice[g.key] ?: g.keep.str("id")) } ?: g.keep
        GlassDialog(
            onDismissRequest = { confirm = null },
            title = { Text("Remove ${remove.size} ${if (remove.size == 1) "entry" else "entries"}?") },
            text = {
                Text(
                    "Keeps \"${keep.str("title").ifBlank { "Entry" }}\" (${inr(keep.num("amountInr") ?: 0.0)}). The other " +
                        "${remove.size} move to Recently deleted, where they can be restored, and you can undo it here. " +
                        "Totals, budgets and Insights update at once."
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirm = null
                    removeDuplicates(env, ctx, keep, remove) { tick++ }
                }) { Text("Remove ${remove.size}", color = Color(0xFFFF3B30), fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("Cancel") } }
        )
    }
}

/** Removes confirmed duplicates (to Recently deleted), with permission re-checked and a log for Undo. */
fun removeDuplicates(env: AppEnv, ctx: Context, keep: Rec, remove: List<Rec>, onDone: () -> Unit = {}) {
    if (remove.isEmpty()) return
    val personal = Ledger.isPersonal(keep)
    if (!personal && !canEditMoney(env)) {
        Toast.makeText(ctx, "Finance editing is turned off for you. Ask a family manager.", Toast.LENGTH_LONG).show(); return
    }
    val now = System.currentTimeMillis()
    val app = ctx.applicationContext
    env.scope.launch {
        try {
            env.repo.reviewDuplicates(env.familyId, env.uid, keep, remove)
            DuplicatePrefs.add(
                ctx, DuplicatePrefs.scope(env, personal), DuplicatePrefs.Removal(
                    now, "${remove.size} duplicate${if (remove.size == 1) "" else "s"} of ${keep.str("title").ifBlank { "an entry" }}",
                    remove.map { it.str("id") to (it[PRIVATE_FLAG] == true) }, keep.str("id"), false
                )
            )
            onDone()
            val n = remove.size
            Toast.makeText(app, "Moved $n to Recently deleted.", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(app, "Could not remove: ${e.message?.take(80)}", Toast.LENGTH_LONG).show()
        }
    }
}

private fun undoRemoval(env: AppEnv, ctx: Context, scope: String, r: DuplicatePrefs.Removal, onDone: () -> Unit) {
    val recs = r.ids.map { (id, p) -> mapOf<String, Any?>("id" to id, PRIVATE_FLAG to p) }
    val app = ctx.applicationContext
    env.scope.launch {
        try {
            val keep = mapOf("id" to r.keepId, PRIVATE_FLAG to (r.ids.firstOrNull()?.second == true))
            env.repo.reviewDuplicates(env.familyId, env.uid, keep, recs, undo = true)
            DuplicatePrefs.markUndone(ctx, scope, r.at)
            onDone()
            val n = recs.size
            Toast.makeText(app, "Put back $n.", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(app, "Undo failed: ${e.message?.take(80)}", Toast.LENGTH_LONG).show()
        }
    }
}
