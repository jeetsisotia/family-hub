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
 * This is a status marker, not a queued operation or a replay journal. Older writes may be queued by Firestore,
 * while Money lifecycle transactions require an online acknowledgement. After interruption, read the server to
 * report whether the record is still present; do not replay or infer a refusal from an unknown result.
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
     * Checks remembered deletions for this account. Reports entries still live when checked.
     * Markers stay when the server cannot be reached or queued SDK writes are not settled.
     */
    suspend fun reconcile(c: Context, uid: String, familyId: String): List<Item> = withContext(Dispatchers.IO) {
        val mine = all(c).filter { it.uid == uid && (it.private || it.familyId == familyId) }
        if (mine.isEmpty()) return@withContext emptyList()
        val account = com.google.firebase.auth.FirebaseAuth.getInstance().currentUser
        if (account?.uid != uid) return@withContext emptyList()
        val db = FirebaseFirestore.getInstance()
        // A timed-out queue or an account replacement is not evidence that a request failed.
        val settled = withTimeoutOrNull(15_000) { runCatching { db.waitForPendingWrites().await() }.isSuccess } == true
        if (!settled) return@withContext emptyList()
        val refused = mutableListOf<Item>()
        for (i in mine) {
            if (com.google.firebase.auth.FirebaseAuth.getInstance().currentUser !== account) return@withContext emptyList()
            val snap = withTimeoutOrNull(10_000) { runCatching { ref(db, i).get(Source.SERVER).await() }.getOrNull() } ?: continue
            if (com.google.firebase.auth.FirebaseAuth.getInstance().currentUser !== account) return@withContext emptyList()
            val deleted = !snap.exists() || snap.getBoolean("isDeleted") == true
            if (deleted) remove(c, i) else { refused += i; remove(c, i) }
        }
        refused
    }
}

/** Reports entries still present during a server check. Place once on the Finance home. */
@Composable
fun PendingDeleteNotices(uid: String, familyId: String) {
    val ctx = LocalContext.current
    var refused by remember(uid, familyId) { mutableStateOf<List<PendingDeletes.Item>>(emptyList()) }
    LaunchedEffect(uid, familyId) { refused = PendingDeletes.reconcile(ctx, uid, familyId) }
    if (refused.isNotEmpty()) {
        AlertDialog(
            onDismissRequest = {},
            title = { Text("Delete not completed") },
            text = {
                Text(refused.joinToString("\n") { "“${it.title.ifBlank { "An entry" }}” was still present when the server was checked. Review the entry before attempting another delete." })
            },
            confirmButton = { TextButton(onClick = { refused = emptyList() }) { Text("OK") } },
        )
    }
}
