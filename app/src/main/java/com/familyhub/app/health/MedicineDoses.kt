package com.familyhub.app.health

import android.util.Log
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeoutOrNull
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

    /** How long a change waits for the server before it is also kept on this phone. A notification button has about ten seconds in all. */
    private const val SERVER_ANSWER_MS = 4_000L

    suspend fun set(ref: DocumentReference, slot: String, take: Boolean): Outcome {
        val id = (if (take) "tk-" else "ud-") + UUID.randomUUID().toString().take(12)
        val now = System.currentTimeMillis()
        return save(ref) { doc -> if (take) MedicineLedger.take(doc, slot, now, id) else MedicineLedger.undo(doc, slot, now, id) }
    }

    /** Skip a dose on purpose (H10): recorded in history, no stock change, no reminder repeats. */
    suspend fun skip(ref: DocumentReference, slot: String): Outcome {
        val id = "sk-" + UUID.randomUUID().toString().take(12)
        val now = System.currentTimeMillis()
        return save(ref) { doc -> MedicineLedger.skip(doc, slot, now, id) }
    }

    /**
     * One transaction when the server answers. With no connection, or no answer in time, the same change is decided from this phone's
     * copy and queued, so closing the app or the end of a notification button cannot lose it. The slow attempt is not cancelled: the
     * event's id is fixed before the first attempt, so if both arrive they are the same event, never a second dose.
     */
    private suspend fun save(ref: DocumentReference, plan: (Map<String, Any?>) -> MedicineLedger.Plan?): Outcome {
        val changed = try {
            withTimeoutOrNull(SERVER_ANSWER_MS) {
                FirebaseFirestore.getInstance().runTransaction { tr ->
                    val p = plan(tr.get(ref).data.orEmpty()) ?: return@runTransaction false
                    tr.update(ref, p.updates)
                    true
                }.await()
            } ?: return queue(ref, plan)
        } catch (e: FirebaseFirestoreException) {
            if (e.code != FirebaseFirestoreException.Code.UNAVAILABLE) throw e
            return queue(ref, plan)
        }
        return if (changed) Outcome.CHANGED else Outcome.ALREADY
    }

    private suspend fun queue(ref: DocumentReference, plan: (Map<String, Any?>) -> MedicineLedger.Plan?): Outcome {
        val doc = try { ref.get(Source.CACHE).await().data.orEmpty() }
        catch (e: FirebaseFirestoreException) { throw IllegalStateException("This medicine is not on the phone yet. Try again when online.") }
        val p = plan(doc) ?: return Outcome.ALREADY
        // Not awaited: an offline write completes when it reaches the server. The phone's copy changes at once, so a
        // second tap reads the new state and changes nothing. Plain values only (no increments): the stock is derived.
        ref.update(p.updates).addOnFailureListener { Log.w("MedicineDoses", "queued medicine change refused: ${it.message}") }
        return Outcome.QUEUED_OFFLINE
    }
}
