package com.familyhub.app.health

import android.util.Log
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import kotlinx.coroutines.tasks.await
import java.util.UUID

/**
 * The one way to mark a medicine dose taken or not taken, used by Health, notification buttons and SARAH (A02).
 * Every take and undo is an event with its own id, written under its own field of the record ([MedicineLedger]), and stock is
 * the replay of those events. Online it is a single transaction (a repeated tap or replayed notification changes nothing).
 * Offline the event is decided from this phone's copy and queued; two phones offline marking the same dose each write their own
 * event and the replay counts the dose once, and an undo only ever reverses the take it names (MEDENG-1, H4).
 */
object MedicineDoses {
    enum class Outcome { CHANGED, ALREADY, QUEUED_OFFLINE }

    private fun plan(doc: Map<String, Any?>, slot: String, take: Boolean, id: String): MedicineLedger.Plan? =
        if (take) MedicineLedger.take(doc, slot, System.currentTimeMillis(), id) else MedicineLedger.undo(doc, slot, System.currentTimeMillis(), id)

    suspend fun set(ref: DocumentReference, slot: String, take: Boolean): Outcome {
        val id = (if (take) "tk-" else "ud-") + UUID.randomUUID().toString().take(12)
        return try {
            val changed = FirebaseFirestore.getInstance().runTransaction { tr ->
                val p = plan(tr.get(ref).data.orEmpty(), slot, take, id) ?: return@runTransaction false
                tr.update(ref, p.updates)
                true
            }.await()
            if (changed) Outcome.CHANGED else Outcome.ALREADY
        } catch (e: FirebaseFirestoreException) {
            if (e.code != FirebaseFirestoreException.Code.UNAVAILABLE) throw e
            offline(ref, slot, take, id)
        }
    }

    private suspend fun offline(ref: DocumentReference, slot: String, take: Boolean, id: String): Outcome {
        val doc = try { ref.get(Source.CACHE).await().data.orEmpty() }
        catch (e: Exception) { throw IllegalStateException("This medicine is not on the phone yet. Try again when online.") }
        val p = plan(doc, slot, take, id) ?: return Outcome.ALREADY
        check(!p.requiresOnline) { "Connect to the internet to undo this historical dose safely." }
        // Not awaited: an offline write completes when it reaches the server. The phone's copy changes at once, so a
        // second tap reads the new state and changes nothing. Plain values only (no increments): the stock is derived.
        ref.update(p.updates).addOnFailureListener { Log.w("MedicineDoses", "queued dose update refused: ${it.message}") }
        return Outcome.QUEUED_OFFLINE
    }

    /**
     * Any other change to the medicine record, decided from the newest copy: [change] gives the fields to write, or null when there is
     * nothing to do. Online it is one transaction; offline it is decided from this phone's copy and queued, like a dose.
     */
    suspend fun update(ref: DocumentReference, change: (Map<String, Any?>) -> Map<String, Any?>?): Outcome = try {
        val changed = FirebaseFirestore.getInstance().runTransaction { tr ->
            val fields = change(tr.get(ref).data.orEmpty()) ?: return@runTransaction false
            tr.update(ref, fields)
            true
        }.await()
        if (changed) Outcome.CHANGED else Outcome.ALREADY
    } catch (e: FirebaseFirestoreException) {
        if (e.code != FirebaseFirestoreException.Code.UNAVAILABLE) throw e
        val doc = try { ref.get(Source.CACHE).await().data.orEmpty() } catch (x: Exception) { throw IllegalStateException("This medicine is not on the phone yet. Try again when online.") }
        val fields = change(doc)
        if (fields == null) Outcome.ALREADY else {
            ref.update(fields).addOnFailureListener { Log.w("MedicineDoses", "queued medicine update refused: ${it.message}") }
            Outcome.QUEUED_OFFLINE
        }
    }

    /** Skip a dose on purpose (H10): recorded in history, no stock change, no reminder repeats. */
    suspend fun skip(ref: DocumentReference, slot: String): Outcome {
        val id = "sk-" + UUID.randomUUID().toString().take(12)
        return try {
            val changed = FirebaseFirestore.getInstance().runTransaction { tr ->
                val p = MedicineLedger.skip(tr.get(ref).data.orEmpty(), slot, System.currentTimeMillis(), id) ?: return@runTransaction false
                tr.update(ref, p.updates); true
            }.await()
            if (changed) Outcome.CHANGED else Outcome.ALREADY
        } catch (e: FirebaseFirestoreException) {
            if (e.code != FirebaseFirestoreException.Code.UNAVAILABLE) throw e
            val doc = try { ref.get(Source.CACHE).await().data.orEmpty() } catch (x: Exception) { throw IllegalStateException("This medicine is not on the phone yet. Try again when online.") }
            val p = MedicineLedger.skip(doc, slot, System.currentTimeMillis(), id) ?: return Outcome.ALREADY
            ref.update(p.updates).addOnFailureListener { Log.w("MedicineDoses", "queued skip refused: ${it.message}") }
            Outcome.QUEUED_OFFLINE
        }
    }
}
