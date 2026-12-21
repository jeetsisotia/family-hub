package com.familyhub.app.ui.settings

import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.data.remote.RestorePlan as RP
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.common.plural
import com.familyhub.app.ui.modules.str
import com.google.firebase.Timestamp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val COLLECTIONS = listOf("items", "events", "expenses", "tasks", "trips")

/** Health records that belong to one person ("Only me"), cleared by "Reset my health records". */
private val HEALTH_TYPES = setOf("medicine", "vital", "period", "habit", "health", "workout", "food")

// ---------- backup file format ----------

private fun toJson(v: Any?): Any = when (v) {
    null -> JSONObject.NULL
    is Timestamp -> JSONObject().put("__ts", v.toDate().time)
    is Map<*, *> -> JSONObject().also { o -> v.forEach { (k, x) -> if (k is String) o.put(k, toJson(x)) } }
    is List<*> -> JSONArray().also { a -> v.forEach { a.put(toJson(it)) } }
    is Number, is String, is Boolean -> v
    else -> v.toString()
}

private fun fromJson(v: Any?): Any? = when (v) {
    null, JSONObject.NULL -> null
    is JSONObject -> if (v.length() == 1 && v.has("__ts")) Timestamp(Date(v.getLong("__ts")))
    else HashMap<String, Any?>().also { m -> v.keys().forEach { k -> m[k] = fromJson(v.get(k)) } }
    is JSONArray -> (0 until v.length()).map { fromJson(v.get(it)) }
    else -> v
}

data class MemPhoto(val memoryId: String, val private: Boolean, val parts: List<String>)

data class Backup(val familyName: String, val createdAt: Long, val data: Map<String, List<Rec>>, val photos: Map<String, String> = emptyMap(),
                  val memoryPhotos: Map<String, MemPhoto> = emptyMap(),
                  /** Where the file came from (older files do not say): checked before anything is restored. */
                  val source: com.familyhub.app.data.remote.RestorePlan.Source = com.familyhub.app.data.remote.RestorePlan.Source(null, null, null)) {
    val count get() = data.values.sumOf { it.size }
}

private fun parseBackup(text: String): Backup {
    val o = JSONObject(text)
    require(o.optString("app") == "FamilyHub") { "This is not a Sarah AI backup file." }
    val cols = o.getJSONObject("collections")
    val data = COLLECTIONS.associateWith { c ->
        val arr = cols.optJSONArray(c) ?: JSONArray()
        (0 until arr.length()).mapNotNull { i -> @Suppress("UNCHECKED_CAST") (fromJson(arr.getJSONObject(i)) as? Map<String, Any?>) }
    }
    // Pictures kept on the phone (receipts, payment proofs), by their reference.
    val photos = HashMap<String, String>()
    o.optJSONObject("photos")?.let { p -> p.keys().forEach { k -> photos[k] = p.optString(k) } }
    val mem = HashMap<String, MemPhoto>()
    o.optJSONObject("memoryPhotos")?.let { m ->
        m.keys().forEach { k ->
            val e = m.optJSONObject(k) ?: return@forEach
            val arr = e.optJSONArray("parts") ?: return@forEach
            mem[k] = MemPhoto(e.optString("memoryId"), e.optBoolean("private"), (0 until arr.length()).map { arr.optString(it) })
        }
    }
    val source = com.familyhub.app.data.remote.RestorePlan.Source(
        o.optString("familyId").ifBlank { null }, o.optString("familyName").ifBlank { null }, o.optString("byUid").ifBlank { null })
    return Backup(o.optString("familyName"), o.optLong("createdAt"), data, photos, mem, source)
}

/**
 * Backup, restore, recently deleted and resets. Backups, restores, deleting for good and resets are for
 * the family's admins (the Super Admin who created it, and Family Admins), and always ask first.
 */
@Composable
fun DataToolsScreen(env: AppEnv) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    // Everything you can see, deleted entries included (they are not in env.data).
    var raw by remember(env.uid, env.familyId) { mutableStateOf<Map<String, List<Rec>>>(emptyMap()) }
    var reload by remember { mutableStateOf(0) }
    LaunchedEffect(env.familyId, env.uid, reload) {
        val streams = COLLECTIONS.map { collection -> env.repo.observeMerged(env.familyId, env.uid, collection) }
        combine(streams) { rows -> COLLECTIONS.zip(rows.asList()).toMap() }.collect {
            raw = it
        }
    }
    val deleted = remember(raw) {
        raw.flatMap { (c, l) -> l.filter { it["isDeleted"] == true && it["skipped"] != true && it["movedToPrivate"] != true &&
            !it.containsKey("scopeMovedToKind") && !it.containsKey("scopeMovedToFamilyId") }.map { c to it } }
            .sortedByDescending { (_, r) -> (r["deletedAt"] as? Number)?.toLong() ?: 0L }
    }

    // Protected Money records retain their history; do not offer unsupported hard deletion.
    fun protectedDeletion(r: Rec): Boolean = r.containsKey("scopeSchema") || r.containsKey("scopeMoveId")
    val hasProtectedDeleted = deleted.any { (_, r) -> protectedDeletion(r) }

    var pendingReset by remember { mutableStateOf<String?>(null) }
    var askSettings by remember { mutableStateOf(false) }
    val ctxR = androidx.compose.ui.platform.LocalContext.current
    if (askSettings) GlassDialog(onDismissRequest = { askSettings = false }, title = { Text("Reset app settings?") },
        text = { Text("Themes, text size, Home layout and quick actions, language, haptics, morning brief, saved city, and task history on this phone go back to the defaults. " +
            "Your data, sign-in and connected-app tokens are not touched. The app restarts.") },
        confirmButton = { TextButton(onClick = {
            askSettings = false
            com.familyhub.app.core.platform.AppReset.resetSettings(ctxR)
            (ctxR as? android.app.Activity)?.recreate()
        }) { Text("Reset settings", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton(onClick = { askSettings = false }) { Text("Cancel") } })
    var typed by remember { mutableStateOf("") }
    var restoreFile by remember { mutableStateOf<Backup?>(null) }
    var confirmPurge by remember(env.uid, env.familyId) { mutableStateOf<Pair<String, Rec>?>(null) }
    var confirmEmpty by remember(env.uid, env.familyId) { mutableStateOf(false) }

    /** The backup text and how many pictures the entries refer to that could not be read from this phone. */
    fun backupJson(records: Map<String, List<Rec>>, memoryPhotos: JSONObject): Pair<String, Int> {
        val cols = JSONObject()
        records.forEach { (c, l) -> cols.put(c, JSONArray().also { a -> l.forEach { a.put(toJson(it)) } }) }
        // Pictures saved on this phone that the entries refer to go into the file too, so a backup moved to a
        // new phone brings them along. The file stays wherever you save it; nothing is uploaded by the app.
        val refs = records.values.flatten().flatMap { r -> r.values.mapNotNull { v -> (v as? String)?.takeIf { com.familyhub.app.ui.common.LocalPhotos.isLocal(it) } } }
        val photos = JSONObject()
        val exported = com.familyhub.app.ui.common.LocalPhotos.export(context, refs)
        exported.forEach { (k, v) -> photos.put(k, v) }
        val unreadable = refs.distinct().count { it !in exported }
        return JSONObject()
            .put("app", "FamilyHub").put("version", 3).put("createdAt", System.currentTimeMillis())
            .put("familyId", env.familyId).put("familyName", env.family.name).put("byUid", env.uid)
            .put("collections", cols).put("photos", photos).put("memoryPhotos", memoryPhotos).toString() to unreadable
    }

    /** Entries of one kind (one section of the app), deleted ones included. */
    fun ofKind(def: com.familyhub.app.ui.modules.ModuleDef, records: Map<String, List<Rec>> = raw): List<Rec> {
        val wanted = def.typeValue
        return records[def.collection].orEmpty().filter { r ->
            wanted == null || (r.str("type").ifBlank { if (def.defaultType) wanted else "" }) == wanted
        }
    }

    fun recordsToReset(kind: String, records: Map<String, List<Rec>> = raw): Map<String, List<Rec>> = when {
        kind == "finance" -> mapOf("expenses" to records["expenses"].orEmpty())
        kind == "health" -> mapOf("items" to records["items"].orEmpty().filter { it[PRIVATE_FLAG] == true && it.str("type") in HEALTH_TYPES })
        kind == "mine" -> records.mapValues { (_, l) -> l.filter { it[PRIVATE_FLAG] == true } }
        kind.startsWith("kind:") -> com.familyhub.app.ui.modules.ModuleByRoute[kind.removePrefix("kind:")]
            ?.let { mapOf(it.collection to ofKind(it, records)) }.orEmpty()
        else -> records.mapValues { (_, l) -> l.filter { it[PRIVATE_FLAG] != true } }
    }

    fun runReset(records: Map<String, List<Rec>>) {
        // Do not purge other sections before discovering an accounting dependency.
        if (records["expenses"].orEmpty().any { com.familyhub.app.money.LoanPayments.protectedEntry(it) }) {
            message = "Reset stopped before deleting anything. Linked payments and loan history need reconciliation."
            busy = false
            return
        }
        busy = true
        scope.launch {
            try {
                var n = 0
                for ((c, l) in records) n += env.repo.purgeMany(env.familyId, env.uid, c, l)
                message = "Reset done: ${plural(n, "entry", "entries")} deleted. Your backup file has everything that was there."
                reload++
            } catch (e: Exception) {
                message = "Reset stopped: ${e.message}. Only family admins can reset shared data."
            }
            busy = false
        }
    }

    // Save a backup file; after a reset was asked for, the reset runs only once the backup is saved.
    val saveBackup = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri: Uri? ->
        val reset = pendingReset
        pendingReset = null
        if (uri == null) { if (reset != null) message = "Reset cancelled: the backup was not saved."; return@rememberLauncherForActivityResult }
        busy = true
        scope.launch {
            // A backup is read fresh from the server: the screen's live data may come from the phone's cache or be
            // incomplete after a lost connection, and a reset that follows must never trust an incomplete backup.
            val fresh = try {
                COLLECTIONS.associateWith { c -> env.repo.fetchFromServer(env.familyId, env.uid, c) }
            } catch (e: Exception) {
                try { android.provider.DocumentsContract.deleteDocument(context.contentResolver, uri) } catch (_: Exception) { }
                busy = false
                message = "Backup not saved: could not read everything from the server (${e.message?.take(80)}). " +
                    "Connect to the internet and try again." + if (reset != null) " Nothing was reset." else ""
                return@launch
            }
            raw = fresh
            try {
                // Memory photos are kept in Firestore parts; the backup carries them so a restore brings them back.
                val memPhotos = JSONObject()
                for (r in fresh["items"].orEmpty().filter { it["type"] == "memory" }) {
                    val priv = r[PRIVATE_FLAG] == true
                    for (p in com.familyhub.app.data.remote.MemoryRepository.photos(r)) {
                        val parts = com.familyhub.app.data.remote.MemoryRepository.fetchParts(env.familyId, env.uid, priv, p)
                        memPhotos.put(p.id, JSONObject().put("memoryId", r["id"]).put("private", priv).put("parts", JSONArray(parts)))
                    }
                }
                val (text, unreadable) = backupJson(fresh, memPhotos)
                withContext(Dispatchers.IO) { context.contentResolver.openOutputStream(uri)?.use { it.write(text.toByteArray()) } ?: error("Could not open the file") }
                val n = fresh.values.sumOf { it.size }
                // Read the saved file back: a reset only follows a backup that opens and holds every entry.
                val readBack = withContext(Dispatchers.IO) {
                    runCatching { context.contentResolver.openInputStream(uri)?.use { parseBackup(it.readBytes().decodeToString()) } }.getOrNull()
                }
                if (readBack == null || readBack.count != n) {
                    busy = false
                    message = "The backup file could not be read back completely, so it may be damaged. Save it again" +
                        (if (reset != null) ". Nothing was reset." else ".")
                    return@launch
                }
                message = "Backup saved and checked (${plural(n, "entry", "entries")}" + (if (memPhotos.length() > 0) ", ${plural(memPhotos.length(), "memory photo", "memory photos")}" else "") +
                    "). It includes your Only me records, so keep it somewhere safe." +
                    (if (unreadable > 0) " ${plural(unreadable, "picture", "pictures")} could not be read from this phone and are not in it." else "")
                busy = false
                if (reset != null) runReset(recordsToReset(reset, fresh))
            } catch (e: Exception) {
                busy = false
                message = "Could not save the backup: ${e.message}" + if (reset != null) ". Nothing was reset." else ""
            }
        }
    }

    val openBackup = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            try {
                val text = withContext(Dispatchers.IO) { context.contentResolver.openInputStream(uri)?.use { String(it.readBytes()) } } ?: error("empty file")
                restoreFile = withContext(Dispatchers.Default) { parseBackup(text) }
            } catch (e: Exception) {
                message = "Could not read that backup: ${e.message}"
            }
        }
    }

    fun fileName() = "familyhub-backup-" + SimpleDateFormat("yyyy-MM-dd-HHmm", Locale.US).format(Date()) + ".json"

    restoreFile?.let { b ->
        val check = RP.familyCheck(b.source, env.familyId)
        var confirmedSource by remember(b) { mutableStateOf(false) }
        // Planned on what this phone shows now; planned again on the server's copy just before writing.
        val preview = remember(b, raw, confirmedSource) { RP.counts(RP.plan(b.data, raw, b.source, env.familyId, env.uid, confirmedSource)) }
        val toRestore = preview.getValue(RP.Kind.NEW)
        GlassDialog(
            onDismissRequest = { restoreFile = null },
            title = { Text(if (check == RP.FamilyCheck.OTHER_FAMILY) "This backup is from another family" else "Restore from backup?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Backup of ${b.familyName.ifBlank { "a family" }} from ${formatDate(b.createdAt)}, ${plural(b.count, "entry", "entries")}.")
                    when (check) {
                        RP.FamilyCheck.OTHER_FAMILY -> Text("It was made for ${b.source.familyName ?: "another family"}, not ${env.family.name}. " +
                            "It can only be restored into the family it came from, so nothing will be restored here.", color = MaterialTheme.colorScheme.error)
                        RP.FamilyCheck.UNKNOWN_SOURCE -> Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(confirmedSource, { confirmedSource = it })
                            Text("This older file does not say which family it is from. Tick only if it is a backup of ${env.family.name}. " +
                                "\"Only me\" entries in it are not restored.", style = MaterialTheme.typography.bodySmall)
                        }
                        RP.FamilyCheck.SAME_FAMILY -> Unit
                    }
                    if (check != RP.FamilyCheck.OTHER_FAMILY) Text(
                        "Adds ${plural(toRestore, "missing entry", "missing entries")}. Entries already here are left exactly as they are" +
                            (preview.getValue(RP.Kind.CONFLICT).let { if (it > 0) " ($it differ from the backup and are kept as they are now)" else "" }) + ". " +
                            listOfNotNull(
                                preview.getValue(RP.Kind.OTHER_SCOPE).takeIf { it > 0 }?.let { "$it now kept in the other space (Only me or shared) are skipped so they are not copied twice." },
                                preview.getValue(RP.Kind.REFUSED).takeIf { it > 0 && (check == RP.FamilyCheck.SAME_FAMILY || confirmedSource) }?.let { "$it \"Only me\" entries belong to someone else and are not restored." }
                            ).joinToString(" "))
                }
            },
            confirmButton = {
                TextButton(enabled = check != RP.FamilyCheck.OTHER_FAMILY && (check == RP.FamilyCheck.SAME_FAMILY || confirmedSource) &&
                    (toRestore > 0 || b.photos.isNotEmpty() || b.memoryPhotos.isNotEmpty()), onClick = {
                    val sourceOk = confirmedSource
                    restoreFile = null
                    busy = true
                    scope.launch {
                        // What already exists is checked on the server, so an entry that only looked missing (phone
                        // cache, lost connection) is never written over with an older copy from the backup.
                        val fresh = try {
                            COLLECTIONS.associateWith { c -> env.repo.fetchFromServer(env.familyId, env.uid, c) }
                        } catch (e: Exception) {
                            busy = false
                            message = "Restore not started: could not check the server (${e.message?.take(80)}). Connect to the internet and try again."
                            return@launch
                        }
                        raw = fresh
                        val toAdd = RP.plan(b.data, fresh, b.source, env.familyId, env.uid, sourceOk).filter { it.kind == RP.Kind.NEW }
                        val pics = withContext(Dispatchers.IO) { com.familyhub.app.ui.common.LocalPhotos.import(context, b.photos) }
                        var ok = 0
                        var failed = 0
                        val written = ArrayList<RP.Entry>()
                        for (e in toAdd) {
                            val id = e.rec["id"] as? String ?: continue
                            try {
                                env.repo.putScoped(env.familyId, env.uid, e.collection, id, e.rec, e.rec[PRIVATE_FLAG] == true); ok++; written.add(e)
                            } catch (x: Exception) { failed++ }
                        }
                        // Memory photos whose parts are missing on the server are written back (never over existing ones),
                        // and only for memories that belong to this family and this person's scope.
                        var memPics = 0
                        val memKeys = written.filter { it.collection == "items" }.map { it.key }.toSet() + fresh["items"].orEmpty().mapNotNull(RP::key)
                        for ((photoId, mp) in b.memoryPhotos) {
                            if ((if (mp.private) "private:" else "family:") + mp.memoryId !in memKeys) continue
                            try {
                                if (com.familyhub.app.data.remote.MemoryRepository.restoreParts(env.familyId, env.uid, mp.private, mp.memoryId, photoId, mp.parts)) memPics++
                            } catch (x: Exception) { failed++ }
                        }
                        // Check on the server that every restored entry is really there, by its scoped identity.
                        val verify = if (written.isEmpty()) "" else try {
                            val after = written.map { it.collection }.distinct().associateWith { c -> env.repo.fetchFromServer(env.familyId, env.uid, c) }
                            val missing = RP.missingAfter(written, after).size
                            if (missing == 0) " Verified on the server." else " $missing not found on the server yet; try Restore again."
                        } catch (x: Exception) { " Could not check the server yet (offline?); they will sync when you're online." }
                        busy = false
                        message = "Restored ${plural(ok, "entry", "entries")}" + (if (pics > 0) " and ${plural(pics, "picture", "pictures")}" else "") +
                            (if (memPics > 0) " and ${plural(memPics, "memory photo", "memory photos")}" else "") +
                            (if (failed > 0) "; $failed could not be restored (Restore again retries only those)." else ".") + verify
                        reload++
                    }
                }) { Text("Restore", fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { restoreFile = null }) { Text(if (check == RP.FamilyCheck.OTHER_FAMILY) "Close" else "Cancel") } }
        )
    }

    var askReset by remember { mutableStateOf<String?>(null) }
    // Choose one section to reset, such as Reminders, Credit cards or Shopping.
    var pickKind by remember { mutableStateOf(false) }
    if (pickKind) {
        val kinds = com.familyhub.app.ui.modules.AllModules
            .map { it to ofKind(it).size }
            .filter { (d, n) -> n > 0 && d.collection != "expenses" }
            .sortedBy { it.first.title }
        GlassDialog(
            onDismissRequest = { pickKind = false },
            title = { Text("Reset which kind?") },
            text = {
                Column(
                    modifier = Modifier.heightIn(max = 420.dp).verticalScroll(androidx.compose.foundation.rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    if (kinds.isEmpty()) Text("There is nothing to reset.")
                    kinds.take(40).forEach { (d, n) ->
                        TextButton(onClick = { pickKind = false; askReset = "kind:" + d.route }, modifier = Modifier.fillMaxWidth()) {
                            Text(d.title, modifier = Modifier.weight(1f))
                            Text(plural(n, "entry", "entries"), style = MaterialTheme.typography.labelSmall)
                        }
                    }
                    Text("Finance entries have their own reset above.", style = MaterialTheme.typography.labelSmall)
                }
            },
            confirmButton = { TextButton(onClick = { pickKind = false }) { Text("Cancel") } }
        )
    }
    askReset?.let { kind ->
        val what = when {
            kind == "finance" -> "all Finance entries (shared ones and your Only me ones)"
            kind == "health" -> "your own health records (medicines, vitals, periods, habits, workouts, doctor records)"
            kind == "mine" -> "all your Only me records in every section (money, health, notes, documents…); shared family data stays"
            kind.startsWith("kind:") -> "all ${com.familyhub.app.ui.modules.ModuleByRoute[kind.removePrefix("kind:")]?.title ?: "these"} entries (shared ones and your Only me ones)"
            else -> "everything shared in ${env.family.name} (your Only me records stay)"
        }
        val n = recordsToReset(kind).values.sumOf { it.size }
        GlassDialog(
            onDismissRequest = { askReset = null; typed = "" },
            title = { Text("Reset ${plural(n, "entry", "entries")}?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("This deletes $what for good, for everyone in the family. First you save a backup file; the reset runs only after it is saved.")
                    Text("Type RESET to continue.", fontWeight = FontWeight.SemiBold)
                    GlassInputField(typed, { typed = it }, singleLine = true)
                }
            },
            confirmButton = {
                TextButton(enabled = typed.trim() == "RESET" && n > 0, onClick = {
                    askReset = null
                    typed = ""
                    pendingReset = kind
                    saveBackup.launch(fileName())
                }) { Text("Back up and reset", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { askReset = null; typed = "" }) { Text("Cancel") } }
        )
    }
    confirmPurge?.let { (c, r) ->
        GlassDialog(
            onDismissRequest = { confirmPurge = null },
            title = { Text("Delete for good?") },
            text = { Text("\"${r.str("title").ifBlank { r.str("name") }.ifBlank { "This entry" }}\" will be removed for everyone and cannot be brought back.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmPurge = null
                    scope.launch {
                        try { env.repo.purgeScoped(env.familyId, env.uid, c, r); reload++ } catch (e: Exception) { message = "Could not delete: ${e.message}" }
                    }
                }) { Text("Delete for good", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { confirmPurge = null }) { Text("Cancel") } }
        )
    }
    if (confirmEmpty) {
        GlassDialog(
            onDismissRequest = { confirmEmpty = false },
            title = { Text("Empty Recently deleted?") },
            text = { Text(if (hasProtectedDeleted) "Protected Money entries cannot be permanently removed. Restore them individually if needed."
                else "${plural(deleted.size, "entry", "entries")} will be removed for everyone and cannot be brought back. Back up first if you might need them.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmEmpty = false
                    busy = true
                    scope.launch {
                        try {
                            check(!hasProtectedDeleted) { "Protected Money entries cannot be permanently removed." }
                            deleted.groupBy({ it.first }, { it.second }).forEach { (c, l) -> env.repo.purgeMany(env.familyId, env.uid, c, l) }
                            message = "Recently deleted is empty."
                        } catch (e: Exception) { message = "Could not empty it: ${e.message}" }
                        busy = false
                        reload++
                    }
                }, enabled = !hasProtectedDeleted) { Text("Delete all for good", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { confirmEmpty = false }) { Text("Cancel") } }
        )
    }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Data & backup", onBack = env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                com.familyhub.app.ui.common.SyncBadge(always = true)
                Text(
                    "Changes you make offline are kept on this phone and sent when you're back online. If someone else " +
                        "changed an entry while you were editing it, the app asks before saving over their change.",
                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp)
                )
            }
            item {
                ToolCard(Icons.Outlined.CleaningServices, "Free up photo storage",
                    "Removes memory photo pieces that no memory uses any more (a memory deleted for good, or a photo whose " +
                        "upload stopped halfway). Photos of memories in Recently deleted are kept. " +
                        if (env.isAdmin) "As an admin you clean the whole family's." else "Only the ones you added.") {
                    OutlinedButton(enabled = !busy, onClick = {
                        busy = true
                        scope.launch {
                            message = try {
                                val memories = env.repo.fetchFromServer(env.familyId, env.uid, "items").filter { it["type"] == "memory" }
                                val n = com.familyhub.app.data.remote.MemoryRepository.cleanupOrphans(env.familyId, env.uid, env.isAdmin, memories)
                                if (n == 0) "Nothing to clean up." else "Removed ${plural(n, "unused photo piece", "unused photo pieces")}."
                            } catch (e: Exception) { "Could not clean up: ${e.message?.take(80)}. Connect to the internet and try again." }
                            busy = false
                        }
                    }) { Text("Clean up") }
                }
            }
            item {
                Text(
                    if (env.isAdmin) "You are ${if (env.isOwner) "the Super Admin" else "a Family Admin"} of ${env.family.name}."
                    else "Backups, restores, resets and deleting for good are done by ${env.family.name}'s admins.",
                    style = MaterialTheme.typography.bodyMedium
                )
            }
            if (busy) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
            message?.let { m -> item { Text(m, fontWeight = FontWeight.Medium) } }
            if (env.isAdmin) {
                item {
                    ToolCard(Icons.Outlined.CloudDownload, "Back up", "Save every entry you can see (shared and your Only me ones) to a file on this phone or Drive.") {
                        Button(onClick = { saveBackup.launch(fileName()) }, enabled = !busy && raw.isNotEmpty()) { Text("Save backup file") }
                    }
                }
                item {
                    ToolCard(Icons.Outlined.Restore, "Restore", "Add back entries from a backup file. Entries you already have are not changed.") {
                        OutlinedButton(onClick = { openBackup.launch(arrayOf("application/json", "text/*", "application/octet-stream")) }, enabled = !busy) { Text("Choose backup file") }
                    }
                }
                item {
                    ToolCard(Icons.Outlined.DeleteSweep, "Reset", "Start fresh. A backup file is saved first, and you type RESET to confirm.") {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedButton(onClick = { askReset = "finance" }, enabled = !busy) { Text("Reset Finance entries") }
                            OutlinedButton(onClick = { askReset = "health" }, enabled = !busy) { Text("Reset my health records") }
                            OutlinedButton(onClick = { pickKind = true }, enabled = !busy) { Text("Reset one kind (reminders, cards…)") }
                            OutlinedButton(onClick = { askReset = "mine" }, enabled = !busy) { Text("Reset all my personal (Only me) data", color = MaterialTheme.colorScheme.error) }
                            OutlinedButton(onClick = { askReset = "all" }, enabled = !busy) { Text("Reset all shared family data", color = MaterialTheme.colorScheme.error) }
                            OutlinedButton(onClick = { askSettings = true }, enabled = !busy) { Text("Reset app settings on this phone") }
                        }
                    }
                }
            }
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("RECENTLY DELETED (${deleted.size})", style = MaterialTheme.typography.labelMedium, modifier = Modifier.weight(1f))
                    if (env.isAdmin && deleted.isNotEmpty()) TextButton(onClick = { confirmEmpty = true }, enabled = !hasProtectedDeleted) { Text("Empty", color = MaterialTheme.colorScheme.error) }
                }
            }
            if (deleted.isEmpty()) item { Text("Nothing here. Recoverable personal and shared entries appear here after deletion.", style = MaterialTheme.typography.bodySmall) }
            if (hasProtectedDeleted) item { Text("Protected Money entries can be restored when eligible, but cannot be permanently deleted.", style = MaterialTheme.typography.bodySmall) }
            items(deleted.take(300)) { (c, r) ->
                GlassCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp)) {
                    Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(r.str("title").ifBlank { r.str("name") }.ifBlank { r.str("destination") }.ifBlank { "Untitled" }, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                listOfNotNull(
                                    when (c) { "expenses" -> "Finance"; "events" -> "Calendar"; "tasks" -> "Tasks"; "trips" -> "Trips"; else -> r.str("type").replaceFirstChar { it.uppercase() } },
                                    (r["deletedAt"] as? Number)?.toLong()?.let { "deleted " + formatDate(it) },
                                    if (r[PRIVATE_FLAG] == true) "Only me" else null
                                ).joinToString(" • "),
                                style = MaterialTheme.typography.labelSmall
                            )
                        }
                        val ordinaryMovedDeletion = c == "expenses" && r.containsKey("scopeMoveId") &&
                            r.containsKey("scopeMovedFromKind") && !r.containsKey("scopeMovedToKind") &&
                            !r.containsKey("scopeMovedToFamilyId") && (r["deletedAt"] as? Long)?.let { it > 0L } == true &&
                            (r["deletedByUid"] as? String)?.isNotBlank() == true
                        if ((!r.containsKey("scopeMoveId") || ordinaryMovedDeletion) &&
                            !r.containsKey("scopeMovedToKind") && !r.containsKey("scopeMovedToFamilyId") &&
                            !(c == "items" && protectedDeletion(r))) TextButton(onClick = {
                            scope.launch {
                                try { env.repo.restoreScoped(env.familyId, env.uid, c, r); reload++; Toast.makeText(context, "Restored", Toast.LENGTH_SHORT).show() }
                                catch (e: Exception) { message = "Could not restore: ${e.message}" }
                            }
                        }) { Text("Restore") }
                        if (env.isAdmin && !protectedDeletion(r)) IconButton(onClick = { confirmPurge = c to r }) { Icon(Icons.Outlined.DeleteForever, "Delete for good", tint = Color(0xFFD93025)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun ToolCard(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, text: String, actions: @Composable () -> Unit) {
    GlassCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(icon, null); Spacer(Modifier.width(8.dp)); Text(title, fontWeight = FontWeight.Bold)
            }
            Text(text, style = MaterialTheme.typography.bodySmall)
            actions()
        }
    }
}
