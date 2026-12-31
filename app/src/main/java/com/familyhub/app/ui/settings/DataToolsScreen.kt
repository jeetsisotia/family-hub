package com.familyhub.app.ui.settings

import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import android.net.Uri
import android.util.Base64
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.data.remote.BackupIntegrity as BI
import com.familyhub.app.data.remote.RestorePlan as RP
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.PrivateBin
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.common.plural
import com.familyhub.app.ui.modules.str
import com.google.firebase.Timestamp
import com.google.firebase.auth.FirebaseAuth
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
/** Marks a row of the list that waits in the person's own bin. Never stored. */
private const val BIN_KEY = "_bin"
/** Null for entries marked deleted before the moment was stored: no date is better than a wrong one. */
private fun deletedAt(r: Rec): Long? = (r["deletedAt"] as? Number)?.toLong()

/** Health records that belong to one person ("Only me"), cleared by "Reset my health records". */
private val HEALTH_TYPES = setOf("medicine", "vital", "period", "habit", "health", "workout", "food")

// ---------- backup file format ----------

/** [legacy] writes the v3 timestamp form, which every earlier app version can read. */
private fun toJson(v: Any?, legacy: Boolean = false): Any = when (v) {
    null -> JSONObject.NULL
    is Timestamp -> if (legacy) JSONObject().put("__ts", v.toDate().time) else JSONObject()
        .put("__type", "timestamp")
        .put("seconds", v.seconds)
        .put("nanoseconds", v.nanoseconds)
    is Map<*, *> -> JSONObject().also { o ->
        v.forEach { (k, x) ->
            require(k is String) { "Backup stopped: a record contains a non-text field name." }
            o.put(k, toJson(x, legacy))
        }
    }
    is List<*> -> JSONArray().also { a -> v.forEach { a.put(toJson(it, legacy)) } }
    is Byte, is Short, is Int, is Long, is Float, is Double, is String, is Boolean -> v
    else -> error("Backup stopped: unsupported record value type ${v::class.java.simpleName}.")
}

private fun fromJson(v: Any?): Any? = when (v) {
    null, JSONObject.NULL -> null
    is JSONObject -> when {
        // v4 keeps Firestore Timestamp precision exactly.
        v.length() == 3 && v.optString("__type") == "timestamp" && v.has("seconds") && v.has("nanoseconds") -> {
            val nanos = v.getInt("nanoseconds")
            require(nanos in 0..999_999_999) { "Backup contains an invalid timestamp." }
            Timestamp(v.getLong("seconds"), nanos)
        }
        // v3 compatibility is explicit and remains unverified.
        v.length() == 1 && v.has("__ts") -> Timestamp(Date(v.getLong("__ts")))
        else -> HashMap<String, Any?>().also { m -> v.keys().forEach { k -> m[k] = fromJson(v.get(k)) } }
    }
    is JSONArray -> (0 until v.length()).map { fromJson(v.get(it)) }
    is Number, is String, is Boolean -> v
    else -> error("Backup contains an unsupported JSON value.")
}

data class MemPhoto(val memoryId: String, val private: Boolean, val parts: List<String>)

data class Backup(
    val familyName: String,
    val createdAt: Long,
    val data: Map<String, List<Rec>>,
    val photos: Map<String, String> = emptyMap(),
    val memoryPhotos: Map<String, MemPhoto> = emptyMap(),
    /** Where the file came from (older files do not say): checked before anything is restored. */
    val source: RP.Source = RP.Source(null, null, null),
    val version: Int,
    val integrityVerified: Boolean,
    /** Pictures the entries use that were not on the phone that made the file. */
    val absentPhotos: Set<String> = emptySet(),
    /** Memory photos whose stored parts were not on the server when the file was made. */
    val absentMemoryPhotos: Set<String> = emptySet()
) {
    val count get() = data.values.sumOf { it.size }
}

private fun parseBackup(text: String, integrityVerified: Boolean = false): Backup {
    val o = JSONObject(text)
    require(o.optString("app") == "FamilyHub") { "This is not a Sarah AI backup file." }
    val version = o.optInt("version", -1)
    require(version == BI.VERSION || version == BI.LEGACY_VERSION) { "Unsupported backup version: $version" }
    val cols = o.getJSONObject("collections")
    val data = COLLECTIONS.associateWith { c ->
        val arr = cols.optJSONArray(c) ?: JSONArray()
        (0 until arr.length()).map { i ->
            @Suppress("UNCHECKED_CAST")
            (fromJson(arr.getJSONObject(i)) as? Map<String, Any?>)
                ?: error("Backup record in $c is not an object.")
        }
    }
    val photos = HashMap<String, String>()
    o.optJSONObject("photos")?.let { p -> p.keys().forEach { k -> photos[k] = p.getString(k) } }
    val mem = HashMap<String, MemPhoto>()
    o.optJSONObject("memoryPhotos")?.let { m ->
        m.keys().forEach { k ->
            val e = m.getJSONObject(k)
            val arr = e.getJSONArray("parts")
            mem[k] = MemPhoto(e.getString("memoryId"), e.getBoolean("private"), (0 until arr.length()).map { arr.getString(it) })
        }
    }
    val source = RP.Source(
        o.optString("familyId").ifBlank { null },
        o.optString("familyName").ifBlank { null },
        o.optString("byUid").ifBlank { null }
    )
    val absent = o.optJSONArray("absentPhotos")?.let { a -> (0 until a.length()).map { a.getString(it) }.toSet() }.orEmpty()
    val absentMemory = o.optJSONArray("absentMemoryPhotos")?.let { a -> (0 until a.length()).map { a.getString(it) }.toSet() }.orEmpty()
    return Backup(o.optString("familyName"), o.getLong("createdAt"), data, photos, mem, source, version, integrityVerified, absent, absentMemory)
}

private fun payloadRecords(data: Map<String, List<Rec>>): List<BI.PayloadRecord> =
    data.flatMap { (collection, rows) ->
        rows.map { row ->
            val id = (row["id"] as? String)?.takeIf { it.isNotBlank() }
                ?: error("Backup stopped: a $collection record has no id.")
            BI.PayloadRecord(
                collection,
                if (row[PRIVATE_FLAG] == true) BI.Scope.PERSONAL else BI.Scope.FAMILY,
                id,
                row
            )
        }
    }

private data class ExpectedMemory(val memoryId: String, val private: Boolean, val parts: Int)

private fun expectedMemoryPhotos(data: Map<String, List<Rec>>): Map<String, ExpectedMemory> {
    val expected = linkedMapOf<String, ExpectedMemory>()
    data["items"].orEmpty().filter { it["type"] == "memory" }.forEach { memory ->
        val memoryId = memory["id"] as? String ?: error("Backup stopped: a memory has no id.")
        val private = memory[PRIVATE_FLAG] == true
        com.familyhub.app.data.remote.MemoryRepository.photos(memory).forEach { photo ->
            val value = ExpectedMemory(memoryId, private, photo.parts)
            require(expected.put(photo.id, value) == null) { "Backup contains duplicate memory photo id ${photo.id}." }
        }
    }
    return expected
}

private fun backupInventory(backup: Backup): BI.Inventory {
    val expected = expectedMemoryPhotos(backup.data)
    require(backup.memoryPhotos.keys == expected.keys - backup.absentMemoryPhotos) {
        "Backup memory-photo inventory does not match its memory records."
    }
    expected.filterKeys { it !in backup.absentMemoryPhotos }.forEach { (photoId, want) ->
        val actual = backup.memoryPhotos.getValue(photoId)
        require(actual.memoryId == want.memoryId && actual.private == want.private && actual.parts.size == want.parts) {
            "Backup memory photo $photoId does not match its memory record."
        }
    }
    val local = backup.photos.mapValues { (ref, encoded) ->
        require(ref.startsWith("local:")) { "Backup contains an invalid local photo reference." }
        Base64.decode(encoded, Base64.DEFAULT).also {
            require(it.isNotEmpty()) { "Backup contains an empty local photo." }
        }
    }
    return BI.deriveInventory(
        payloadRecords(backup.data),
        BI.MediaInput(
            localPhotos = local,
            memoryPhotos = backup.memoryPhotos.mapValues { (_, p) -> p.parts.map { it.toByteArray(Charsets.UTF_8) } },
            expectedMemoryPartCounts = expected.mapValues { it.value.parts },
            absentLocalPhotos = backup.absentPhotos,
            absentMemoryPhotos = backup.absentMemoryPhotos
        )
    )
}

private fun readBackup(bytes: ByteArray): Backup = when (val version = BI.classifyVersion(bytes)) {
    BI.VersionStatus.Current -> {
        var parsed: Backup? = null
        when (val checked = BI.verifyThen(
            bytes,
            inventoryReader = { payload ->
                parseBackup(payload.decodeToString()).also { parsed = it }.let(::backupInventory)
            },
            action = { parsed!!.copy(integrityVerified = true) }
        )) {
            is BI.Checked.Success -> checked.value
            is BI.Checked.Rejected -> error(checked.reason)
        }
    }
    is BI.VersionStatus.LegacyUnverified ->
        parseBackup(bytes.decodeToString(), integrityVerified = false)
    is BI.VersionStatus.Unsupported -> error(version.reason)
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
    var raw by remember { mutableStateOf<Map<String, List<Rec>>>(emptyMap()) }
    var reload by remember { mutableStateOf(0) }
    LaunchedEffect(env.familyId, env.uid, reload) {
        val streams = COLLECTIONS.map { collection -> env.repo.observeMerged(env.familyId, env.uid, collection) }
        combine(streams) { rows -> COLLECTIONS.zip(rows.asList()).toMap() }.collect {
            raw = it
        }
    }
    // My own deleted "Only me" entries wait apart from the others; only I can read them.
    var bin by remember(env.uid) { mutableStateOf<List<PrivateBin.Entry>>(emptyList()) }
    LaunchedEffect(env.uid, reload) {
        try {
            env.repo.purgeOldPrivate(env.uid)
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { }
        try { bin = env.repo.privateBin(env.uid) } catch (e: kotlinx.coroutines.CancellationException) { throw e }
        catch (e: Exception) { message = "Your own deleted entries could not be loaded: ${e.message}" }
    }
    fun binRows(entries: List<PrivateBin.Entry>): List<Pair<String, Rec>> =
        entries.map { it.collection to (it.record + mapOf("id" to it.id, PRIVATE_FLAG to true, "deletedAt" to it.deletedAt, BIN_KEY to it.key)) }
    val deleted = remember(raw, bin) {
        (raw.flatMap { (c, l) -> l.filter { it["isDeleted"] == true && it["skipped"] != true && it["movedToPrivate"] != true }.map { c to it } } + binRows(bin))
            .sortedByDescending { (_, r) -> deletedAt(r) ?: 0L }
    }

    fun mayPurge(r: Rec) = env.isAdmin || r[PRIVATE_FLAG] == true
    suspend fun purge(rows: List<Pair<String, Rec>>) {
        val keys = rows.mapNotNull { (_, r) -> r[BIN_KEY] as? String }.toSet()
        env.repo.purgePrivate(env.uid, bin.filter { it.key in keys })
        rows.filter { (_, r) -> r[BIN_KEY] == null }.groupBy({ it.first }, { it.second }).forEach { (c, l) -> env.repo.purgeMany(env.familyId, env.uid, c, l) }
    }

    var pendingReset by remember { mutableStateOf<String?>(null) }
    // Which reset is running, so that my own deleted entries of that kind go too.
    var resetKind by remember { mutableStateOf<String?>(null) }
    // A reset whose backup lacks some pictures of the entries it would delete: runs only after a second, explicit yes.
    var incompleteReset by remember { mutableStateOf<Pair<Map<String, List<Rec>>, Int>?>(null) }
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
    var confirmPurge by remember { mutableStateOf<Pair<String, Rec>?>(null) }
    var confirmEmpty by remember { mutableStateOf(false) }

    /** The v4 payload and unreadable local-photo count. The outer integrity envelope is built afterwards. */
    fun backupJson(records: Map<String, List<Rec>>, memoryPhotos: JSONObject, absentMemory: Set<String>, version: Int = BI.VERSION): Pair<String, Set<String>> {
        val cols = JSONObject()
        records.forEach { (c, l) -> cols.put(c, JSONArray().also { a -> l.forEach { a.put(toJson(it, legacy = version == BI.LEGACY_VERSION)) } }) }
        // Use the integrity engine's recursive, depth-bounded scanner so nested local refs cannot be omitted.
        val refs = BI.localPhotoRefs(payloadRecords(records))
        val photos = JSONObject()
        val exported = com.familyhub.app.ui.common.LocalPhotos.export(context, refs)
        exported.forEach { (k, v) -> photos.put(k, v) }
        // A picture lives only on the phone that added it, so a family backup normally lacks some. They are named in the
        // file and in the message; they never stop the entries from being backed up.
        val absent = refs.filter { it !in exported }.toSet()
        return JSONObject()
            .put("app", "FamilyHub").put("version", version).put("createdAt", System.currentTimeMillis())
            .put("familyId", env.familyId).put("familyName", env.family.name).put("byUid", env.uid)
            .put("collections", cols).put("photos", photos).put("absentPhotos", JSONArray(absent)).put("memoryPhotos", memoryPhotos)
            .put("absentMemoryPhotos", JSONArray(absentMemory)).toString() to absent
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
        busy = true
        scope.launch {
            try {
                var n = 0
                for ((c, l) in records) n += env.repo.purgeMany(env.familyId, env.uid, c, l)
                // A reset means gone: my own entries of this kind do not stay behind in Recently deleted.
                resetKind?.let { kind -> purge(recordsToReset(kind, binRows(bin).groupBy({ it.first }, { it.second })).flatMap { (c, l) -> l.map { c to it } }) }
                message = "Reset done: ${plural(n, "entry", "entries")} deleted. Your backup file has everything that was there."
                reload++
            } catch (e: Exception) {
                message = "Reset stopped: ${e.message}. Only family managers can reset shared data."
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
                val absentMemory = LinkedHashMap<String, Rec>()
                for (r in fresh["items"].orEmpty().filter { it["type"] == "memory" }) {
                    val priv = r[PRIVATE_FLAG] == true
                    for (p in com.familyhub.app.data.remote.MemoryRepository.photos(r)) {
                        val parts = com.familyhub.app.data.remote.MemoryRepository.fetchParts(env.familyId, env.uid, priv, p)
                        // A photo that is no longer stored must not stop every backup: its entry is kept and the photo is named.
                        if (parts.size != p.parts || parts.any { it.isEmpty() }) absentMemory[p.id] = r
                        else memPhotos.put(p.id, JSONObject().put("memoryId", r["id"]).put("private", priv).put("parts", JSONArray(parts)))
                    }
                }
                val noMemoryPhoto = if (absentMemory.isEmpty()) "" else " ${plural(absentMemory.size, "memory photo", "memory photos")} could not be found on the server and " +
                    "${if (absentMemory.size == 1) "is" else "are"} not in the file (" + absentMemory.values.map { it.str("title").ifBlank { "untitled memory" } }.distinct().take(3).joinToString(", ") + ")."
                // Large files are built off the main thread, so the screen keeps responding.
                val (text, absentPictures) = withContext(Dispatchers.Default) { backupJson(fresh, memPhotos, absentMemory.keys) }
                val unreadable = absentPictures.size
                val payload = withContext(Dispatchers.Default) { text.toByteArray(Charsets.UTF_8) }
                if (!BI.fitsVerified(payload.size)) {
                    // Too large to check on a phone. Save it the way earlier versions did instead of refusing it, say
                    // so, and never let such a file authorise a reset.
                    val plain = withContext(Dispatchers.Default) { backupJson(fresh, memPhotos, absentMemory.keys, BI.LEGACY_VERSION).first.toByteArray(Charsets.UTF_8) }
                    require(BI.canReopen(plain.size)) { "it is too large for this phone to restore. Delete pictures you no longer need and try again." }
                    withContext(Dispatchers.IO) {
                        context.contentResolver.openOutputStream(uri)?.use { it.write(plain) } ?: error("Could not open the file")
                    }
                    val saved = withContext(Dispatchers.IO) {
                        runCatching { context.contentResolver.openInputStream(uri)?.use { BI.readBounded(it) } }.getOrNull()
                    }
                    busy = false
                    message = if (saved == null || !saved.contentEquals(plain)) "The backup file could not be read back exactly, so it may be damaged. Save it again." +
                            (if (reset != null) " Nothing was reset." else "")
                        else "Backup saved (${plural(fresh.values.sumOf { it.size }, "entry", "entries")}). It has too many pictures for the full integrity check. It includes your Only me records, so keep it somewhere safe." +
                            (if (unreadable > 0) " ${plural(unreadable, "picture is", "pictures are")} not on this phone and not in the file." else "") + noMemoryPhoto +
                            (if (reset != null) " Nothing was reset: a reset needs a fully checked backup." else "")
                    return@launch
                }
                val envelope = withContext(Dispatchers.Default) {
                    val parsedPayload = parseBackup(text)
                    BI.buildEnvelope(payload, backupInventory(parsedPayload))
                }
                withContext(Dispatchers.IO) {
                    context.contentResolver.openOutputStream(uri)?.use { it.write(envelope) }
                        ?: error("Could not open the file")
                }
                val n = fresh.values.sumOf { it.size }
                // A destructive reset is authorized only by an exact, bounded v4 read-back and manifest verification.
                val readBack = withContext(Dispatchers.IO) {
                    runCatching {
                        context.contentResolver.openInputStream(uri)?.use { readBackup(BI.readBounded(it)) }
                    }.getOrNull()
                }
                if (readBack == null || !readBack.integrityVerified || readBack.version != BI.VERSION || readBack.count != n) {
                    busy = false
                    message = "The backup file could not be verified exactly, so it may be damaged. Save it again" +
                        (if (reset != null) ". Nothing was reset." else ".")
                    return@launch
                }
                message = "Backup saved and integrity checked (${plural(n, "entry", "entries")}" +
                    (if (memPhotos.length() > 0) ", ${plural(memPhotos.length(), "memory photo", "memory photos")}" else "") +
                    "). It includes your Only me records, so keep it somewhere safe." +
                    (if (unreadable > 0) " ${plural(unreadable, "picture is", "pictures are")} not on this phone and not in the file: make a backup on the phone that added ${if (unreadable == 1) "it" else "them"} too." else "") + noMemoryPhoto
                busy = false
                if (reset != null) {
                    resetKind = reset
                    val doomed = recordsToReset(reset, fresh)
                    // What the reset would delete although the file does not hold it.
                    val lostPictures = BI.localPhotoRefs(payloadRecords(doomed)).count { it in absentPictures }
                    val doomedMemories = doomed["items"].orEmpty().map { (it[PRIVATE_FLAG] == true) to it["id"] }.toSet()
                    val lostMemories = absentMemory.values.count { ((it[PRIVATE_FLAG] == true) to it["id"]) in doomedMemories }
                    if (lostPictures + lostMemories == 0) runReset(doomed)
                    else {
                        message += " Nothing has been reset yet."
                        incompleteReset = doomed to (lostPictures + lostMemories)
                    }
                }
            } catch (e: OutOfMemoryError) {
                busy = false
                message = "Could not save the backup: it is too large for this phone's memory. Delete pictures you no longer need and try again." + if (reset != null) " Nothing was reset." else ""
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
                val bytes = withContext(Dispatchers.IO) {
                    context.contentResolver.openInputStream(uri)?.use { BI.readBounded(it) }
                } ?: error("empty file")
                // For v4, readBackup completes exact envelope and derived-manifest verification before preview exists.
                restoreFile = withContext(Dispatchers.Default) { readBackup(bytes) }
            } catch (e: Exception) {
                message = "Could not read that backup: ${e.message}"
            }
        }
    }

    fun fileName() = "familyhub-backup-" + SimpleDateFormat("yyyy-MM-dd-HHmm", Locale.US).format(Date()) + ".json"

    restoreFile?.let { b ->
        val check = RP.familyCheck(b.source, env.familyId)
        var confirmedSource by remember(b) { mutableStateOf(false) }
        var confirmedLegacy by remember(b) { mutableStateOf(false) }
        // Planned on what this phone shows now; planned again on the server's copy just before writing.
        val preview = remember(b, raw, confirmedSource) {
            RP.counts(RP.plan(b.data, raw, b.source, env.familyId, env.uid, confirmedSource))
        }
        val toRestore = preview.getValue(RP.Kind.NEW)
        GlassDialog(
            onDismissRequest = { restoreFile = null },
            title = {
                Text(
                    when {
                        check == RP.FamilyCheck.OTHER_FAMILY -> "This backup is from another family"
                        !b.integrityVerified -> "Restore legacy backup?"
                        else -> "Restore from backup?"
                    }
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Backup of ${b.familyName.ifBlank { "a family" }} from ${formatDate(b.createdAt)}, ${plural(b.count, "entry", "entries")}.")
                    if (!b.integrityVerified) {
                        Text(
                            "Legacy v3 backup — integrity cannot be verified. It can never authorize a reset. " +
                                "Only continue if you trust this file and reviewed its source.",
                            color = MaterialTheme.colorScheme.error,
                            fontWeight = FontWeight.SemiBold
                        )
                        // The sentence is part of the control, so tapping it ticks the box too.
                        Row(Modifier.fillMaxWidth().toggleable(confirmedLegacy, role = Role.Checkbox) { confirmedLegacy = it }.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(confirmedLegacy, null, Modifier.padding(end = 10.dp))
                            Text("I understand this legacy restore remains unverified.", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    when (check) {
                        RP.FamilyCheck.OTHER_FAMILY -> Text(
                            "It was made for ${b.source.familyName ?: "another family"}, not ${env.family.name}. " +
                                "It can only be restored into the family it came from, so nothing will be restored here.",
                            color = MaterialTheme.colorScheme.error
                        )
                        RP.FamilyCheck.UNKNOWN_SOURCE -> Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(confirmedSource, { confirmedSource = it })
                            Text(
                                "This older file does not say which family it is from. Tick only if it is a backup of ${env.family.name}. " +
                                    "\"Only me\" entries in it are not restored.",
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                        RP.FamilyCheck.SAME_FAMILY -> Unit
                    }
                    if (check != RP.FamilyCheck.OTHER_FAMILY) Text(
                        "Adds ${plural(toRestore, "missing entry", "missing entries")}. Entries already here are left exactly as they are" +
                            (preview.getValue(RP.Kind.CONFLICT).let { if (it > 0) " ($it differ from the backup and are kept as they are now)" else "" }) + ". " +
                            listOfNotNull(
                                preview.getValue(RP.Kind.OTHER_SCOPE).takeIf { it > 0 }?.let {
                                    "$it now kept in the other space (Only me or shared) are skipped so they are not copied twice."
                                },
                                preview.getValue(RP.Kind.REFUSED).takeIf {
                                    it > 0 && (check == RP.FamilyCheck.SAME_FAMILY || confirmedSource)
                                }?.let { "$it \"Only me\" entries belong to someone else and are not restored." }
                            ).joinToString(" ")
                    )
                }
            },
            confirmButton = {
                TextButton(
                    enabled = check != RP.FamilyCheck.OTHER_FAMILY &&
                        (check == RP.FamilyCheck.SAME_FAMILY || confirmedSource) &&
                        (b.integrityVerified || confirmedLegacy) &&
                        (toRestore > 0 || b.photos.isNotEmpty() || b.memoryPhotos.isNotEmpty()),
                    onClick = {
                        val sourceOk = confirmedSource
                        val account = FirebaseAuth.getInstance().currentUser
                        if (account == null || account.uid != env.uid) {
                            restoreFile = null
                            message = "Restore not started: the signed-in account changed. Reopen the backup."
                            return@TextButton
                        }
                        restoreFile = null
                        busy = true
                        scope.launch {
                            fun sameSession() = FirebaseAuth.getInstance().currentUser === account &&
                                account.uid == env.uid
                            // Even v3 must have a complete, internally consistent inventory before any side effect.
                            try {
                                withContext(Dispatchers.Default) { backupInventory(b) }
                            } catch (x: Exception) {
                                busy = false
                                message = "Restore not started: ${x.message?.take(160)}"
                                return@launch
                            }
                            if (!sameSession()) {
                                busy = false
                                message = "Restore not started: the signed-in account changed. Reopen the backup."
                                return@launch
                            }
                            // Fresh server state is the authorization and collision preflight; cached preview is never trusted.
                            val fresh = try {
                                COLLECTIONS.associateWith { c -> env.repo.fetchFromServer(env.familyId, env.uid, c) }
                            } catch (e: Exception) {
                                busy = false
                                message = "Restore not started: could not check the server (${e.message?.take(80)}). Connect to the internet and try again."
                                return@launch
                            }
                            if (!sameSession()) {
                                busy = false
                                message = "Restore not started: the signed-in account changed during preflight. Reopen the backup."
                                return@launch
                            }
                            raw = fresh
                            val finalPreview = RP.plan(b.data, fresh, b.source, env.familyId, env.uid, sourceOk)
                            val toAdd = finalPreview.filter { it.kind == RP.Kind.NEW }
                            var created = 0
                            var transactionConflicts = 0
                            var otherScope = 0
                            var failed = 0
                            var firstProblem: String? = null
                            val written = ArrayList<RP.Entry>()
                            for (e in toAdd) {
                                val id = e.rec["id"] as? String
                                if (id == null) {
                                    failed++
                                    continue
                                }
                                try {
                                    when (env.repo.putScopedIfMissing(
                                        env.familyId,
                                        env.uid,
                                        e.collection,
                                        id,
                                        e.rec,
                                        e.rec[PRIVATE_FLAG] == true
                                    )) {
                                        RP.WriteDecision.CREATE -> {
                                            created++
                                            written += e
                                        }
                                        RP.WriteDecision.CONFLICT -> transactionConflicts++
                                        RP.WriteDecision.OTHER_SCOPE -> otherScope++
                                    }
                                } catch (x: Exception) {
                                    failed++
                                    if (firstProblem == null) firstProblem = x.message?.take(120)
                                }
                                if (!sameSession()) break
                            }
                            if (!sameSession()) {
                                busy = false
                                message = "Restore stopped: the signed-in account changed. ${plural(created, "entry was", "entries were")} created, but nothing is claimed verified. Reopen the backup to check the remainder."
                                reload++
                                return@launch
                            }

                            // Server read-back must show exact backup values before media for those records is eligible.
                            val afterRecords = try {
                                COLLECTIONS.associateWith { c -> env.repo.fetchFromServer(env.familyId, env.uid, c) }
                            } catch (_: Exception) {
                                busy = false
                                message = "Restore pending verification: ${plural(created, "entry was", "entries were")} created, but the server could not be read back. No pictures were imported."
                                reload++
                                return@launch
                            }
                            // A picture comes back if any entry this person can see on the server still uses it, also when
                            // that entry was edited after the backup. Pictures already on the phone are never replaced.
                            val allowedLocalRefs = BI.localPhotoRefs(payloadRecords(afterRecords))
                            val serverMemory = runCatching { expectedMemoryPhotos(afterRecords) }.getOrDefault(emptyMap())
                            val localToImport = b.photos.filterKeys { it in allowedLocalRefs }
                            val beforeLocal = withContext(Dispatchers.IO) {
                                com.familyhub.app.ui.common.LocalPhotos.export(context, localToImport.keys)
                            }
                            if (!sameSession()) {
                                busy = false
                                message = "Restore stopped before pictures: the signed-in account changed. No full-success claim was made."
                                reload++
                                return@launch
                            }

                            withContext(Dispatchers.IO) {
                                com.familyhub.app.ui.common.LocalPhotos.import(context, localToImport)
                            }
                            val localReadBack = withContext(Dispatchers.IO) {
                                com.familyhub.app.ui.common.LocalPhotos.export(context, localToImport.keys)
                            }
                            fun samePhoto(ref: String): Boolean = runCatching {
                                Base64.decode(localToImport.getValue(ref), Base64.DEFAULT).contentEquals(
                                    Base64.decode(localReadBack.getValue(ref), Base64.DEFAULT)
                                )
                            }.getOrDefault(false)
                            var exactLocal = localToImport.keys.count(::samePhoto)
                            val newlyImported = localReadBack.keys - beforeLocal.keys

                            val expectedMemory = expectedMemoryPhotos(b.data)
                            var exactMemory = 0
                            var memoryPending = 0
                            var newlyWrittenMemory = 0
                            for ((photoId, mp) in b.memoryPhotos) {
                                val expected = expectedMemory[photoId]
                                if (expected == null || serverMemory[photoId] != expected || !sameSession()) {
                                    memoryPending++
                                    continue
                                }
                                try {
                                    val wrote = com.familyhub.app.data.remote.MemoryRepository.restoreParts(
                                        env.familyId, env.uid, mp.private, mp.memoryId, photoId, mp.parts
                                    )
                                    if (wrote) newlyWrittenMemory++
                                    val fetched = com.familyhub.app.data.remote.MemoryRepository.fetchParts(
                                        env.familyId,
                                        env.uid,
                                        mp.private,
                                        com.familyhub.app.data.remote.MemoryRepository.Photo(photoId, expected.parts, 0, 0, "")
                                    )
                                    if (fetched == mp.parts) exactMemory++ else memoryPending++
                                } catch (_: Exception) {
                                    memoryPending++
                                }
                            }

                            // Recheck both account identity and exact record values after media work. A changed/deleted
                            // record cannot leave a newly imported local file presented as successfully restored.
                            val finalRecords = if (sameSession()) runCatching {
                                COLLECTIONS.associateWith { c -> env.repo.fetchFromServer(env.familyId, env.uid, c) }
                            }.getOrNull() else null
                            val finalPlan = finalRecords?.let {
                                RP.plan(b.data, it, b.source, env.familyId, env.uid, sourceOk)
                            }
                            val finalExact = finalPlan?.filter { it.kind == RP.Kind.IDENTICAL }.orEmpty()
                            val finalExactKeys = finalExact.map { it.collection to it.key }.toSet()
                            val finalWrittenExact = written.count { (it.collection to it.key) in finalExactKeys }
                            val finalAllowedRefs = if (finalRecords != null) {
                                BI.localPhotoRefs(payloadRecords(finalRecords))
                            } else emptySet()
                            // Without a final server answer nothing is known to be unused, so nothing is removed.
                            val orphanLocal = if (finalRecords == null) emptySet() else newlyImported - finalAllowedRefs
                            if (orphanLocal.isNotEmpty()) {
                                withContext(Dispatchers.IO) {
                                    orphanLocal.forEach { com.familyhub.app.ui.common.LocalPhotos.delete(context, it) }
                                }
                            }
                            val finalLocalReadBack = withContext(Dispatchers.IO) {
                                com.familyhub.app.ui.common.LocalPhotos.export(context, b.photos.keys)
                            }
                            exactLocal = b.photos.keys.count { ref ->
                                ref in finalAllowedRefs && runCatching {
                                    Base64.decode(b.photos.getValue(ref), Base64.DEFAULT).contentEquals(
                                        Base64.decode(finalLocalReadBack.getValue(ref), Base64.DEFAULT)
                                    )
                                }.getOrDefault(false)
                            }

                            // restoreParts=false only means part zero already existed. Re-fetch every expected part
                            // after the final record check and compare exact values before calling a memory photo verified.
                            exactMemory = 0
                            if (finalRecords != null && sameSession()) {
                                val finalMemory = runCatching { expectedMemoryPhotos(finalRecords) }.getOrDefault(emptyMap())
                                for ((photoId, mp) in b.memoryPhotos) {
                                    val expected = expectedMemory[photoId]
                                    if (expected == null || finalMemory[photoId] != expected) continue
                                    val fetched = runCatching {
                                        com.familyhub.app.data.remote.MemoryRepository.fetchParts(
                                            env.familyId,
                                            env.uid,
                                            mp.private,
                                            com.familyhub.app.data.remote.MemoryRepository.Photo(photoId, expected.parts, 0, 0, "")
                                        )
                                    }.getOrNull()
                                    if (fetched == mp.parts) exactMemory++
                                }
                            }
                            memoryPending = b.memoryPhotos.size - exactMemory
                            // Pictures of entries that no longer exist are not waiting for anything.
                            val localPending = (if (finalRecords == null) b.photos.size else b.photos.keys.count { it in finalAllowedRefs }) - exactLocal
                            val totalPending = failed + transactionConflicts + otherScope +
                                (written.size - finalWrittenExact) + localPending + memoryPending
                            val sessionOk = sameSession()
                            busy = false
                            message = when {
                                !b.integrityVerified ->
                                    "Legacy v3 restore remains unverified: ${plural(created, "entry was", "entries were")} created; " +
                                        "$exactLocal phone pictures and $exactMemory memory pictures matched read-back. " +
                                        "Integrity cannot be verified" +
                                        (if (totalPending > 0 || !sessionOk) "; $totalPending items are pending or conflicted. Restore again after checking the account and connection." else ".") +
                                        (firstProblem?.let { " First problem: ${it.trimEnd('.')}." } ?: "")
                                sessionOk && totalPending == 0 && finalRecords != null ->
                                    "Restore verified: ${plural(finalWrittenExact, "new entry", "new entries")} matched exact server values; " +
                                        "$exactLocal phone pictures and $exactMemory memory pictures matched exact read-back."
                                else ->
                                    "Restore incomplete: ${plural(created, "entry was", "entries were")} created, but $totalPending items are pending, conflicted, or unverified. " +
                                        "$exactLocal phone pictures and $exactMemory memory pictures matched read-back." +
                                        (if (newlyWrittenMemory > exactMemory) " Some newly written memory parts may be orphaned; cleanup can remove them after review." else "") +
                                        (firstProblem?.let { " First problem: ${it.trimEnd('.')}." } ?: "") +
                                        " Reopen Restore to safely retry."
                            }
                            raw = finalRecords ?: afterRecords
                            reload++
                        }
                    }
                ) { Text("Restore", fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(onClick = { restoreFile = null }) {
                    Text(if (check == RP.FamilyCheck.OTHER_FAMILY) "Close" else "Cancel")
                }
            }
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
    incompleteReset?.let { (records, lost) ->
        GlassDialog(
            onDismissRequest = { incompleteReset = null; message = "Backup saved. Nothing was reset." },
            title = { Text("${plural(lost, "picture is", "pictures are")} not in this backup") },
            text = { Text("The reset would delete the entries that use ${if (lost == 1) "it" else "them"}, and this backup file cannot bring ${if (lost == 1) "it" else "them"} back. " +
                "To keep ${if (lost == 1) "it" else "them"}, stop here and make a backup on the phone that added ${if (lost == 1) "it" else "them"}.") },
            confirmButton = { TextButton(onClick = { incompleteReset = null; runReset(records) }) { Text("Reset without them", color = MaterialTheme.colorScheme.error) } },
            dismissButton = { TextButton(onClick = { incompleteReset = null; message = "Backup saved. Nothing was reset." }) { Text("Don't reset", fontWeight = FontWeight.Bold) } }
        )
    }
    askReset?.let { kind ->
        val what = when {
            kind == "finance" -> "all Finance entries (shared ones and your Only me ones)"
            kind == "health" -> "your own health records (medicines, health readings, periods, habits, workouts, doctor records)"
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
                    Text("This deletes $what for good, for everyone in the family. First you save a backup file; the reset runs only after it is saved." +
                        if (kind != "all") " Your own entries of this kind in Recently deleted are removed too; they are not in the backup." else "")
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
            text = { Text("\"${r.str("title").ifBlank { r.str("name") }.ifBlank { "This entry" }}\" will be removed ${if (r[PRIVATE_FLAG] == true) "for good" else "for everyone"} and cannot be brought back.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmPurge = null
                    scope.launch {
                        try { if (r[BIN_KEY] != null) purge(listOf(c to r)) else env.repo.purgeScoped(env.familyId, env.uid, c, r); reload++ } catch (e: Exception) { message = "Could not delete: ${e.message}" }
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
            text = {
                val own = deleted.count { (_, r) -> r[PRIVATE_FLAG] == true }
                val shared = if (env.isAdmin) deleted.size - own else 0
                Text(listOfNotNull(
                    if (shared > 0) "${plural(shared, "shared entry", "shared entries")} will be removed for everyone." else null,
                    if (own > 0) "${plural(own, "Only me entry", "Only me entries")} of yours will be removed." else null,
                    "This cannot be undone."
                ).joinToString(" "))
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmEmpty = false
                    busy = true
                    scope.launch {
                        try {
                            val rows = deleted.filter { (_, r) -> mayPurge(r) }
                            purge(rows)
                            message = if (rows.size == deleted.size) "Recently deleted is empty." else "Your own deleted entries are gone. Only a manager can remove shared ones."
                        } catch (e: Exception) { message = "Could not empty it: ${e.message}" }
                        busy = false
                        reload++
                    }
                }) { Text("Delete all for good", color = MaterialTheme.colorScheme.error) }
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
                        if (env.isAdmin) "As a manager you clean the whole family's." else "Only the ones you added.") {
                    OutlinedButton(enabled = !busy, onClick = {
                        busy = true
                        scope.launch {
                            message = try {
                                val memories = env.repo.fetchFromServer(env.familyId, env.uid, "items").filter { it["type"] == "memory" } +
                                    // Photos of my own memories in Recently deleted are kept as well.
                                    env.repo.privateBin(env.uid).filter { it.record["type"] == "memory" }.map { it.record }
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
                    if (env.isAdmin) "You are ${if (env.isOwner) "the family owner" else "a family manager"} of ${env.family.name}."
                    else "Backups, restores, resets and deleting for good are done by ${env.family.name}'s managers.",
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
                    if (deleted.any { (_, r) -> mayPurge(r) }) TextButton(onClick = { confirmEmpty = true }) { Text("Empty", color = MaterialTheme.colorScheme.error) }
                }
            }
            if (deleted.isEmpty()) item { Text("Nothing here. Shared entries anyone deletes wait here until a manager removes them for good. Your own Only me entries wait here too, most of them for ${PrivateBin.DAYS} days, and only you see them.", style = MaterialTheme.typography.bodySmall) }
            items(deleted.take(300)) { (c, r) ->
                GlassCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp)) {
                    Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(r.str("title").ifBlank { r.str("name") }.ifBlank { r.str("destination") }.ifBlank { "Untitled" }, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                listOfNotNull(
                                    when (c) { "expenses" -> "Finance"; "events" -> "Calendar"; "tasks" -> "Tasks"; "trips" -> "Trips"; else -> r.str("type").replaceFirstChar { it.uppercase() } },
                                    deletedAt(r)?.let { "deleted " + formatDate(it) },
                                    if (r[PRIVATE_FLAG] == true) "Only me" else null,
                                    bin.firstOrNull { it.key == r[BIN_KEY] }?.let { plural(it.daysLeft(System.currentTimeMillis()), "day", "days") + " left" }
                                ).joinToString(" • "),
                                style = MaterialTheme.typography.labelSmall
                            )
                        }
                        TextButton(onClick = {
                            scope.launch {
                                try {
                                    val waiting = bin.firstOrNull { it.key == r[BIN_KEY] }
                                    if (waiting != null) env.repo.restorePrivate(env.uid, waiting) else env.repo.restoreScoped(env.familyId, env.uid, c, r)
                                    reload++; Toast.makeText(context, "Restored", Toast.LENGTH_SHORT).show() }
                                catch (e: Exception) { message = "Could not restore: ${e.message}" }
                            }
                        }) { Text("Restore") }
                        if (mayPurge(r)) IconButton(onClick = { confirmPurge = c to r }) { Icon(Icons.Outlined.DeleteForever, "Delete for good", tint = Color(0xFFD93025)) }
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
