package com.familyhub.app.ui.ai

import com.familyhub.app.data.remote.ChatSyncMath
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.SetOptions
import org.json.JSONArray

/**
 * AI conversations synced with the person's own account, so a conversation started on Android continues on the web
 * or desktop and back. Path: users/{uid}/aiChats/{conversationId} (Firestore rules: owner only; no rule change).
 *
 * Document: t title, u updatedAt (ms), p pinned, ar archived, del deleted (tombstone), n message count,
 * m messages as JSON text (same format as ChatStore and the web app), dev last device, at server time.
 * Firestore's offline cache queues writes made without a connection and sends them when back online.
 */
object ChatCloud {
    data class Remote(val stamp: ChatSyncMath.Stamp, val conversation: Conversation?)

    private fun col(uid: String) = FirebaseFirestore.getInstance().collection("users").document(uid).collection("aiChats")

    fun push(uid: String, c: Conversation) {
        val msgs = c.messages.takeLast(200).map { ChatStore.messageJson(it).toString() }
        val from = ChatSyncMath.trimToBytes(msgs.map { it.length * 2 })
        val m = JSONArray(); msgs.drop(from).forEach { m.put(org.json.JSONObject(it)) }
        col(uid).document(c.id).set(mapOf(
            "t" to c.title, "u" to c.updatedAt, "p" to c.pinned, "ar" to c.archived, "del" to false,
            "n" to m.length(), "m" to m.toString(), "dev" to "android", "at" to FieldValue.serverTimestamp()
        ), SetOptions.merge())
    }

    /** Leaves a tombstone so the other devices delete it too; the messages are removed from the cloud. */
    fun delete(uid: String, id: String, at: Long = System.currentTimeMillis()) {
        col(uid).document(id).set(mapOf("t" to "", "u" to at, "p" to false, "ar" to false, "del" to true, "n" to 0,
            "m" to "[]", "dev" to "android", "at" to FieldValue.serverTimestamp()))
    }

    fun listen(uid: String, onChange: (List<Remote>) -> Unit): ListenerRegistration =
        col(uid).addSnapshotListener { snap, err ->
            if (err != null || snap == null) return@addSnapshotListener
            onChange(snap.documents.mapNotNull { d ->
                try {
                    val u = d.getLong("u") ?: 0L
                    val del = d.getBoolean("del") == true
                    val conv = if (del) null else Conversation(d.id, d.getString("t").orEmpty(), u,
                        ChatStore.messagesFrom(JSONArray(d.getString("m") ?: "[]")),
                        d.getBoolean("p") == true, d.getBoolean("ar") == true)
                    Remote(ChatSyncMath.Stamp(d.id, u, del), conv)
                } catch (e: Exception) { null }
            })
        }

    private fun key(m: UMsg) = (if (m.fromUser) "me:" else "ai:") + m.text

    /**
     * Applies the cloud copies to this device's list and sends what the cloud lacks.
     * Returns the merged list (newest first).
     */
    fun merge(uid: String, local: List<Conversation>, remote: List<Remote>, deletedHere: Map<String, Long>): List<Conversation> {
        val stamps = local.map { ChatSyncMath.Stamp(it.id, it.updatedAt) } +
            deletedHere.filterKeys { id -> local.none { it.id == id } }.map { ChatSyncMath.Stamp(it.key, it.value, true) }
        val plan = ChatSyncMath.plan(stamps, remote.map { it.stamp })
        val byRemote = remote.associateBy { it.stamp.id }
        val out = local.associateBy { it.id }.toMutableMap()
        plan.dropLocal.forEach { out.remove(it) }
        plan.takeRemote.forEach { id ->
            val r = byRemote[id]?.conversation ?: return@forEach
            val mine = out[id]
            out[id] = if (mine == null) r else {
                // Both changed: keep the newer copy, and add messages only this device had.
                val extra = ChatSyncMath.extraFromOlder(r.messages.map(::key), mine.messages.map(::key))
                if (extra.isEmpty()) r
                else {
                    val lead = ChatSyncMath.leadingRun(extra)
                    r.copy(messages = extra.take(lead).map { mine.messages[it] } + r.messages + extra.drop(lead).map { mine.messages[it] },
                        updatedAt = maxOf(r.updatedAt, mine.updatedAt) + 1)
                }
                    .also { push(uid, it) }
            }
        }
        plan.push.forEach { id ->
            val c = out[id]
            if (c != null) push(uid, c) else deletedHere[id]?.let { delete(uid, id, it) }
        }
        return out.values.sortedWith(compareByDescending<Conversation> { it.pinned }.thenByDescending { it.updatedAt })
    }
}
