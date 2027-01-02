package com.familyhub.app.ui.modules

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateMap
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.platform.RecordTemplates
import com.familyhub.app.core.security.AccountScope
import com.familyhub.app.core.theme.GlassFilterChip
import com.familyhub.app.core.theme.GlassInputField

/** Templates of one account on this phone. The file is not part of Android's backup (see backup_rules.xml). */
private class TemplateStore(ctx: Context, uid: String) {
    private val prefs = ctx.applicationContext.getSharedPreferences("record_templates", Context.MODE_PRIVATE)
    private val slot = AccountScope.key(uid)?.let { "v1_$it" }
    fun read(): List<RecordTemplates.Template> = slot?.let { RecordTemplates.read(prefs.getString(it, null)) }.orEmpty()
    /** True only when it is really written. */
    fun write(all: List<RecordTemplates.Template>): Boolean = slot != null && prefs.edit().putString(slot, RecordTemplates.write(all)).commit()
}

/** Dates are left out, so a template never brings an old day back; photos are left out because they are large. */
private fun templateFields(def: ModuleDef) = def.fields.map { f ->
    RecordTemplates.Field(f.key, f.type != FieldType.DATE && f.type != FieldType.PHOTO && f.key != def.doneKey && f.key != def.softDeleteKey)
}

/** On a new entry: start from a template. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun TemplatePicker(def: ModuleDef, uid: String, draft: SnapshotStateMap<String, Any?>, nums: SnapshotStateMap<String, String>) {
    if (!RecordTemplates.allowed(def.route)) return
    val ctx = LocalContext.current
    val store = remember(uid) { TemplateStore(ctx, uid) }
    var all by remember(uid) { mutableStateOf(store.read()) }
    val mine = RecordTemplates.forRoute(all, def.route)
    if (mine.isEmpty()) return
    var used by remember { mutableStateOf<String?>(null) }
    var before by remember { mutableStateOf<Pair<Map<String, Any?>, Map<String, String>>?>(null) }
    var removing by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf(false) }

    fun restore() {
        val (d, n) = before ?: return
        draft.clear(); draft.putAll(d); nums.clear(); nums.putAll(n)
    }

    fun use(t: RecordTemplates.Template) {
        // A second template starts from the form as it was before the first, so two are never mixed.
        if (before == null) before = draft.toMap() to nums.toMap() else restore()
        val numbers = def.fields.filter { it.type == FieldType.NUMBER }.map { it.key }.toSet()
        RecordTemplates.usable(t, templateFields(def)).forEach { (k, v) -> if (k in numbers) nums[k] = v.toString() else draft[k] = v }
        // Made from an "Only me" entry: the new one starts as "Only me" too.
        if (t.private) draft["visibility"] = VIS_PRIVATE
        used = t.id; removing = false
    }

    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("Start from a template", style = MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            mine.forEach { t ->
                GlassFilterChip(selected = used == t.id, onClick = { use(t) }, label = { Text(t.name, maxLines = 1, overflow = TextOverflow.Ellipsis) })
            }
        }
        val current = mine.firstOrNull { it.id == used }
        if (current != null) {
            Text("Filled in. Check the date before you save.", style = MaterialTheme.typography.bodySmall)
            Row {
                TextButton(onClick = { restore(); before = null; used = null; removing = false }) { Text("Undo template") }
                TextButton(onClick = {
                    if (!removing) removing = true
                    else {
                        val rest = store.read().filter { it.id != current.id }
                        if (store.write(rest)) { all = rest; used = null; before = null; removing = false; problem = false } else problem = true
                    }
                }) { Text(if (removing) "Tap again to remove it" else "Remove template") }
            }
        }
        if (problem) Text("This could not be changed on the phone. Try again.", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
    }
}

/** Below the fields, on a new or an opened entry: keep what is filled in for the next time. */
@Composable
internal fun TemplateKeeper(def: ModuleDef, uid: String, draft: Map<String, Any?>, nums: Map<String, String>) {
    if (!RecordTemplates.allowed(def.route)) return
    val ctx = LocalContext.current
    val store = remember(uid) { TemplateStore(ctx, uid) }
    var naming by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var note by remember { mutableStateOf<String?>(null) }

    if (!naming) {
        TextButton(onClick = {
            name = draft[def.titleKey]?.toString().orEmpty().take(RecordTemplates.MAX_NAME); note = null; naming = true
        }) { Text("Keep as a template") }
        note?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        GlassInputField(value = name, onValueChange = { name = it.take(RecordTemplates.MAX_NAME); note = null }, label = { Text("Template name") },
            singleLine = true, modifier = Modifier.fillMaxWidth())
        Text("Kept on this phone only, for your account. Dates and photos are left out.", style = MaterialTheme.typography.bodySmall)
        note?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
        Row {
            TextButton(onClick = {
                // A field that is hidden right now is not kept: the person cannot see what it holds.
                val shown = def.fields.filter { it.showIf?.invoke(draft) != false }.map { it.key }.toSet()
                val numbers = def.fields.filter { it.type == FieldType.NUMBER }.associate { it.key to nums[it.key].orEmpty() }
                // The next trip starts with nothing packed.
                val values = RecordTemplates.keepable(templateFields(def).filter { it.key in shown }, draft, numbers)
                    .mapValues { (k, v) -> if (k == "packingNotes" && v is String) com.familyhub.app.family.TickList.fresh(v) else v }
                val all = store.read()
                val no = RecordTemplates.refusal(def.route, name, values, all)
                val made = RecordTemplates.Template(java.util.UUID.randomUUID().toString(), def.route, name.trim(), draft["visibility"] == VIS_PRIVATE, values)
                when {
                    no != null -> note = no
                    store.write(all + made) -> { note = "Template kept. Save the entry itself as usual."; naming = false }
                    else -> note = "This could not be kept on the phone. Try again."
                }
            }) { Text("Keep template") }
            TextButton(onClick = { naming = false; note = null }) { Text("Not now") }
        }
    }
}
