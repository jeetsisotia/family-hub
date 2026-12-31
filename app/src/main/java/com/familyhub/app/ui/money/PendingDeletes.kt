package com.familyhub.app.ui.money

import android.content.Context
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.platform.LocalContext
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/**
 * Deletes the server has not answered yet, remembered on the phone so the outcome survives the app being closed or killed.
 *
 * A delete is written to the local cache at once and sent to the server later. If the app dies in between, Firestore
 * re-sends the write on the next start, but when the server then REFUSES it the SDK just drops it and the entry quietly
 * comes back: nobody is told. This marker closes that gap. It is written when the user confirms a delete, removed when
 * the server accepts it, and checked again in the active account/family: once all pending writes drain, if the
 * server still has the entry, the user gets a durable dialog that must be acknowledged.
 *
 * Only ids, title, attempt identity and outcome are kept (no amounts).
 */
object PendingDeletes {
    private const val PREFS = "pending_deletes"
    private const val KEY = "items"

    data class Item(val familyId: String, val uid: String, val docId: String, val private: Boolean, val title: String,
                    val attempt: String = UUID.randomUUID().toString(), val refused: Boolean = false)

    private val active = mutableSetOf<String>()
    private val changes = MutableStateFlow(0L)
    val revision = changes.asStateFlow()

    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    @Synchronized private fun all(c: Context): List<Item> = runCatching {
        val a = JSONArray(prefs(c).getString(KEY, "[]"))
        (0 until a.length()).map { i ->
            val o = a.getJSONObject(i)
            Item(o.getString("f"), o.getString("u"), o.getString("d"), o.getBoolean("p"), o.optString("t"), o.optString("a"), o.optBoolean("r"))
        }
    }.getOrDefault(emptyList())

    @Synchronized private fun save(c: Context, items: List<Item>) {
        val a = JSONArray()
        items.forEach { a.put(JSONObject().put("f", it.familyId).put("u", it.uid).put("d", it.docId).put("p", it.private).put("t", it.title).put("a", it.attempt).put("r", it.refused)) }
        prefs(c).edit().putString(KEY, a.toString()).apply()
        changes.value += 1
    }

    // One unresolved attempt per scoped document. A stale callback cannot remove a newer attempt.
    fun add(c: Context, item: Item): Boolean = synchronized(this) {
        val rows = all(c)
        if (rows.any { it.sameDoc(item) }) return@synchronized false
        active += item.attempt
        save(c, rows + item)
        true
    }
    fun remove(c: Context, item: Item) = synchronized(this) {
        val rows = all(c)
        val remaining = rows.filterNot { it.sameAttempt(item) }
        if (remaining.size != rows.size) save(c, remaining)
    }
    fun markRefused(c: Context, item: Item) = synchronized(this) {
        val rows = all(c)
        if (rows.any { it.sameAttempt(item) && !it.refused }) {
            save(c, rows.map { if (it.sameAttempt(item)) it.copy(refused = true) else it })
        }
    }
    fun release(item: Item) = synchronized(this) { active.remove(item.attempt) }
    private fun Item.sameDoc(o: Item) = uid == o.uid && docId == o.docId && private == o.private &&
        (private || familyId == o.familyId)
    private fun Item.inScope(uid: String, familyId: String) = this.uid == uid && (private || this.familyId == familyId)
    private fun Item.sameAttempt(o: Item) = sameDoc(o) && attempt == o.attempt
    fun notices(c: Context, uid: String, familyId: String) =
        all(c).filter { it.inScope(uid, familyId) && it.refused }
    fun acknowledge(c: Context, shown: List<Item>) = synchronized(this) {
        val rows = all(c)
        val remaining = rows.filterNot { row -> row.refused && shown.any { it.sameAttempt(row) } }
        if (remaining.size != rows.size) save(c, remaining)
    }

    private fun ref(db: FirebaseFirestore, i: Item) =
        if (i.private) db.collection("users").document(i.uid).collection("expenses").document(i.docId)
        else db.collection("families").document(i.familyId).collection("expenses").document(i.docId)

    /** Only resolve abandoned attempts after the SDK confirms pending writes have drained. */
    suspend fun reconcile(c: Context, uid: String, familyId: String) = withContext(Dispatchers.IO) {
        val mine = synchronized(this@PendingDeletes) {
            all(c).filter { it.inScope(uid, familyId) && !it.refused && it.attempt !in active }
        }
        if (mine.isEmpty()) return@withContext
        val db = FirebaseFirestore.getInstance()
        val drained = try {
            withTimeoutOrNull(15_000) { db.waitForPendingWrites().await(); true } == true
        } catch (_: CancellationException) { currentCoroutineContext().ensureActive(); false }
          catch (_: Exception) { false }
        if (!drained) return@withContext
        for (i in mine) {
            val snap = try {
                withTimeoutOrNull(10_000) { ref(db, i).get(Source.SERVER).await() }
            } catch (_: CancellationException) { currentCoroutineContext().ensureActive(); null }
              catch (_: Exception) { null }
            currentCoroutineContext().ensureActive()
            if (snap == null || snap.metadata.hasPendingWrites()) continue
            if (!snap.exists() || snap.getBoolean("isDeleted") == true) remove(c, i)
            else markRefused(c, i)
        }
    }
}

/** A scoped, durable notice, independent of the screen that initiated the delete. */
@Composable
fun PendingDeleteNotices(uid: String, familyId: String, canSeeFamilyFinance: Boolean) {
    val ctx = LocalContext.current
    val revision by PendingDeletes.revision.collectAsState()
    val refused = androidx.compose.runtime.remember(uid, familyId, revision) {
        PendingDeletes.notices(ctx, uid, familyId)
    }
    LaunchedEffect(uid, familyId) {
        while (true) {
            PendingDeletes.reconcile(ctx, uid, familyId)
            delay(30_000)
        }
    }
    if (refused.isNotEmpty()) {
        AlertDialog(
            onDismissRequest = {},
            title = { Text("Delete not completed") },
            text = {
                Text(refused.joinToString("\n") {
                    val title = if (it.private || canSeeFamilyFinance) it.title else ""
                    val label = if (title.isBlank()) "An entry" else "“$title”"
                    "$label was not deleted. Check the entry before trying again."
                })
            },
            confirmButton = { TextButton(onClick = { PendingDeletes.acknowledge(ctx, refused) }) { Text("OK") } },
        )
    }
}
