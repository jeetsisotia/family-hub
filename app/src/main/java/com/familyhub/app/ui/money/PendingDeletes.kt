package com.familyhub.app.ui.money

import android.content.Context
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject

/**
 * Deletes the server has not answered yet, remembered on the phone so the outcome survives the app being closed or killed.
 *
 * A delete is written to the local cache at once and sent to the server later. If the app dies in between, Firestore
 * re-sends the write on the next start, but when the server then REFUSES it the SDK just drops it and the entry quietly
 * comes back: nobody is told. This marker closes that gap. It is written when the user confirms a delete, removed when
 * the server accepts it, and checked the next time Finance opens: if the server still has the entry, the user gets a
 * dialog (not a toast, not tied to the screen that started the delete) that must be acknowledged.
 *
 * Only ids and the title are kept (no amounts, no personal data beyond what the list already shows on this phone).
 */
object PendingDeletes {
    private const val PREFS = "pending_deletes"
    private const val KEY = "items"

    data class Item(val familyId: String, val uid: String, val docId: String, val private: Boolean, val title: String)

    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    @Synchronized private fun all(c: Context): List<Item> = runCatching {
        val a = JSONArray(prefs(c).getString(KEY, "[]"))
        (0 until a.length()).map { i ->
            val o = a.getJSONObject(i)
            Item(o.getString("f"), o.getString("u"), o.getString("d"), o.getBoolean("p"), o.optString("t"))
        }
    }.getOrDefault(emptyList())

    @Synchronized private fun save(c: Context, items: List<Item>) {
        val a = JSONArray()
        items.forEach { a.put(JSONObject().put("f", it.familyId).put("u", it.uid).put("d", it.docId).put("p", it.private).put("t", it.title)) }
        prefs(c).edit().putString(KEY, a.toString()).apply()
    }

    fun add(c: Context, item: Item) = synchronized(this) { save(c, all(c).filterNot { it.sameDoc(item) } + item) }
    fun remove(c: Context, item: Item) = synchronized(this) { save(c, all(c).filterNot { it.sameDoc(item) }) }
    private fun Item.sameDoc(o: Item) = familyId == o.familyId && uid == o.uid && docId == o.docId && private == o.private

    private fun ref(db: FirebaseFirestore, i: Item) =
        if (i.private) db.collection("users").document(i.uid).collection("expenses").document(i.docId)
        else db.collection("families").document(i.familyId).collection("expenses").document(i.docId)

    /**
     * Settles every remembered delete for this user. Returns the entries the server did NOT delete (refused), after
     * dropping the markers that are resolved. Markers stay when the server cannot be reached yet.
     */
    suspend fun reconcile(c: Context, uid: String): List<Item> = withContext(Dispatchers.IO) {
        val mine = all(c).filter { it.uid == uid }
        if (mine.isEmpty()) return@withContext emptyList()
        val db = FirebaseFirestore.getInstance()
        // Let the SDK finish sending what it still holds; a refused write is dropped, an accepted one acknowledged.
        withTimeoutOrNull(15_000) { runCatching { db.waitForPendingWrites().await() } }
        val refused = mutableListOf<Item>()
        for (i in mine) {
            val snap = withTimeoutOrNull(10_000) { runCatching { ref(db, i).get(Source.SERVER).await() }.getOrNull() } ?: continue
            val deleted = !snap.exists() || snap.getBoolean("isDeleted") == true
            if (deleted) remove(c, i) else { refused += i; remove(c, i) }
        }
        refused
    }
}

/** Shows, once per refused delete, that the entry was NOT deleted. Place once on the Finance home. */
@Composable
fun PendingDeleteNotices(uid: String) {
    val ctx = LocalContext.current
    var refused by remember { mutableStateOf<List<PendingDeletes.Item>>(emptyList()) }
    LaunchedEffect(uid) { refused = PendingDeletes.reconcile(ctx, uid) }
    if (refused.isNotEmpty()) {
        AlertDialog(
            onDismissRequest = {},
            title = { Text("Delete not completed") },
            text = {
                Text(refused.joinToString("\n") { "“${it.title.ifBlank { "An entry" }}” was not deleted: the server refused the change, so the entry is back in your list." })
            },
            confirmButton = { TextButton(onClick = { refused = emptyList() }) { Text("OK") } },
        )
    }
}
