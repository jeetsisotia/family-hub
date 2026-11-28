package com.familyhub.app.ui.platform

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.horizontalScroll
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
import com.familyhub.app.core.ai.AiRouter
import com.familyhub.app.core.ai.GeminiClient
import com.familyhub.app.core.ai.ProviderKeys
import com.familyhub.app.core.ai.ProviderSettings
import com.familyhub.app.core.platform.AiRouting
import com.familyhub.app.core.platform.AuditLog
import com.familyhub.app.core.platform.EmergencyStop
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/**
 * Personal AI memory: things you ask the assistant to remember, kept on this phone, separate for Personal and for
 * each family. You can review, edit, pause, delete and export them. Nothing is remembered unless you add it.
 */
object AiMemory {
    data class Item(val id: String, val text: String, val category: String, val space: String)
    val CATEGORIES = listOf("Preference", "Routine", "Goal", "Project", "Important date", "Working style", "Other")

    private fun p(ctx: Context) = ctx.applicationContext.getSharedPreferences("fh_ai_memory", Context.MODE_PRIVATE)

    fun all(ctx: Context): List<Item> = runCatching {
        val a = JSONArray(p(ctx).getString("items", "[]"))
        (0 until a.length()).map { a.getJSONObject(it) }.map { Item(it.optString("id"), it.optString("t"), it.optString("c"), it.optString("s")) }
    }.getOrDefault(emptyList())

    fun save(ctx: Context, l: List<Item>) {
        val a = JSONArray(); l.forEach { a.put(JSONObject().put("id", it.id).put("t", it.text).put("c", it.category).put("s", it.space)) }
        p(ctx).edit().putString("items", a.toString()).apply()
    }

    var Context.memoryPaused: Boolean
        get() = p(this).getBoolean("paused", false)
        set(v) { p(this).edit().putBoolean("paused", v).apply() }

    /** What goes to the AI: Personal memories plus those for the current family, unless paused. */
    fun prompt(ctx: Context, familyId: String): String {
        if (with(this) { ctx.memoryPaused }) return ""
        val l = all(ctx).filter { it.space == "personal" || it.space == familyId }
        if (l.isEmpty()) return ""
        return "\n\nThe user asked you to remember (use only when relevant; never repeat back unasked):\n" + l.take(40).joinToString("\n") { "- [${it.category}] ${it.text}" }
    }
}

@Composable
fun AiMemoryScreen(env: AppEnv) {
    val ctx = LocalContext.current
    var items by remember { mutableStateOf(AiMemory.all(ctx)) }
    var paused by remember { mutableStateOf(with(AiMemory) { ctx.memoryPaused }) }
    var text by remember { mutableStateOf("") }
    var cat by remember { mutableStateOf(AiMemory.CATEGORIES[0]) }
    var personal by remember { mutableStateOf(true) }
    var editing by remember { mutableStateOf<AiMemory.Item?>(null) }
    fun store(l: List<AiMemory.Item>) { items = l; AiMemory.save(ctx, l) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("AI memory", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Text("The assistant remembers only what you add here. It stays on this phone and is sent with your chats (to the provider that answers) unless you pause it.",
                    style = MaterialTheme.typography.bodySmall)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Pause memory", Modifier.weight(1f)); Switch(paused, { paused = it; with(AiMemory) { ctx.memoryPaused = it } })
                }
            }
            item {
                GlassCard { Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth(), label = { Text(if (editing != null) "Edit memory" else "Remember that…") })
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        AiMemory.CATEGORIES.forEach { c -> FilterChip(cat == c, { cat = c }, label = { Text(c) }) }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(personal, { personal = true }, label = { Text("Personal") })
                        FilterChip(!personal, { personal = false }, label = { Text(env.family.name.ifBlank { "This family" }) })
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(enabled = text.isNotBlank(), onClick = {
                            val sp = if (personal) "personal" else env.familyId
                            val e = editing
                            store(if (e != null) items.map { if (it.id == e.id) it.copy(text = text.trim(), category = cat, space = sp) else it }
                                  else items + AiMemory.Item("m" + System.currentTimeMillis(), text.trim(), cat, sp))
                            text = ""; editing = null
                        }) { Text(if (editing != null) "Save" else "Remember") }
                        if (editing != null) TextButton(onClick = { editing = null; text = "" }) { Text("Cancel") }
                    }
                } }
            }
            items(items, key = { it.id }) { m ->
                ListItem(headlineContent = { Text(m.text) }, supportingContent = { Text(m.category + " · " + if (m.space == "personal") "Personal" else "Family") },
                    trailingContent = { Row {
                        TextButton(onClick = { editing = m; text = m.text; cat = m.category; personal = m.space == "personal" }) { Text("Edit") }
                        TextButton(onClick = { store(items - m) }) { Text("Delete") }
                    } })
            }
            if (items.isNotEmpty()) item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = {
                        val t = items.joinToString("\n") { "[${it.category}] ${it.text}" }
                        ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t), "Export AI memory"))
                    }) { Text("Export") }
                    OutlinedButton(onClick = { store(emptyList()) }) { Text("Delete all") }
                }
            }
        }
    }
}

// ---------- Model lab and second opinion ----------

private data class LabResult(val provider: String, val text: String, val model: String, val ms: Long, val tokens: Long, val usd: Double, val failed: Boolean)

/**
 * Ask the same question to the AI providers you connected and compare the answers, speed, tokens and estimated cost.
 * Nothing is sent until you confirm, and family data is never added here.
 */
@Composable
fun ModelLabScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val connected = remember { ProviderKeys.connected(ctx) }
    var chosen by remember { mutableStateOf(connected) }
    var q by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf(false) }
    var running by remember { mutableStateOf(false) }
    val results = remember { mutableStateListOf<LabResult>() }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Model lab", env.onBack)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Compare answers from your connected providers for a second opinion. Each provider is billed to your own key. No FamilyHub data is included.",
                style = MaterialTheme.typography.bodySmall)
            if (connected.size < 2) Text("Connect at least two providers in Profile → AI providers to compare.", color = MaterialTheme.colorScheme.error)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                connected.forEach { id -> FilterChip(id in chosen, { chosen = if (id in chosen) chosen - id else chosen + id }, label = { Text(ProviderKeys.label(id)) }) }
            }
            OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth().heightIn(min = 100.dp), label = { Text("Your question") })
            Button(enabled = q.isNotBlank() && chosen.isNotEmpty() && !running && !EmergencyStop.on.value, onClick = { confirm = true }, modifier = Modifier.fillMaxWidth()) {
                Text(if (running) "Asking…" else "Ask ${chosen.size} provider(s)")
            }
            results.forEach { r ->
                GlassCard { Column(Modifier.padding(14.dp)) {
                    Text(ProviderKeys.label(r.provider) + if (r.failed) " · failed" else " · " + r.model, fontWeight = FontWeight.Bold)
                    Text("${r.ms / 1000.0}s · ${r.tokens} tokens · est. US$" + "%.5f".format(r.usd), style = MaterialTheme.typography.labelSmall)
                    Text(r.text, style = MaterialTheme.typography.bodyMedium)
                } }
            }
            if (results.size >= 2 && results.count { !it.failed } >= 2) Text("Where they disagree, check a reliable source before acting. Faster or cheaper is not the same as right.",
                style = MaterialTheme.typography.bodySmall)
        }
    }
    if (confirm) AlertDialog(
        onDismissRequest = { confirm = false },
        title = { Text("Send to ${chosen.size} provider(s)?") },
        text = { Text("Your question goes to " + chosen.joinToString { ProviderKeys.label(it) } + ". Don't include passwords, codes or private details.") },
        confirmButton = { TextButton(onClick = {
            confirm = false; running = true; results.clear()
            scope.launch {
                for (id in chosen) {
                    val t0 = System.currentTimeMillis()
                    val r = try {
                        val rep = AiRouter.provider(id).chat(GeminiClient.ChatRequest("You are a careful assistant. Say when you are unsure.", listOf(GeminiClient.Msg(true, listOf(GeminiClient.Part(text = q))))))
                        val (pi, po) = ProviderSettings.price(ctx, id)
                        LabResult(id, rep.text, rep.model, System.currentTimeMillis() - t0, rep.tokens, AiRouting.cost(rep.tokens / 2, rep.tokens / 2, pi, po), false)
                    } catch (e: Exception) { LabResult(id, e.message ?: "Failed", "", System.currentTimeMillis() - t0, 0, 0.0, true) }
                    results.add(r)
                }
                AuditLog.add(ctx, "Model lab", "Compared ${chosen.size} providers", "Done")
                running = false
            }
        }) { Text("Send") } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } }
    )
}
