package com.familyhub.app.health

import android.util.Log
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import kotlinx.coroutines.tasks.await

/**
 * The one way to mark a medicine dose taken or not taken, used by Health, notification buttons and SARAH (A02).
 * Online it is a single transaction: read the dose, apply [DoseRules], write once — so repeated taps, a replayed
 * notification or two paths at once change stock exactly once. Offline it decides from this phone's copy and queues one
 * guarded write (stock moved by the same difference), which is sent when the phone is back online.
 * Remaining limit (documented): two phones both offline marking the same dose can each take one off.
 */
object MedicineDoses {
    enum class Outcome { CHANGED, ALREADY, QUEUED_OFFLINE }

    suspend fun set(ref: DocumentReference, slot: String, take: Boolean): Outcome {
        return try {
            val changed = FirebaseFirestore.getInstance().runTransaction { tr ->
                val c = DoseRules.change(tr.get(ref).data.orEmpty(), slot, take) ?: return@runTransaction false
                tr.update(ref, DoseRules.updates(slot, c))
                true
            }.await()
            if (changed) Outcome.CHANGED else Outcome.ALREADY
        } catch (e: FirebaseFirestoreException) {
            if (e.code != FirebaseFirestoreException.Code.UNAVAILABLE) throw e
            offline(ref, slot, take)
        }
    }

    private suspend fun offline(ref: DocumentReference, slot: String, take: Boolean): Outcome {
        val doc = try { ref.get(Source.CACHE).await().data.orEmpty() }
        catch (e: Exception) { throw IllegalStateException("This medicine is not on the phone yet. Try again when online.") }
        val c = DoseRules.change(doc, slot, take) ?: return Outcome.ALREADY
        val updates = HashMap<String, Any>()
        updates["taken.$slot"] = c.taken
        updates["stockUsed.$slot"] = c.stockUsed
        val before = (doc["stock"] as? Number)?.toDouble()
        if (c.stock != null && before != null) updates["stock"] = FieldValue.increment(c.stock - before)
        // Not awaited: an offline write completes when it reaches the server. The phone's copy changes at once, so a
        // second tap reads the new state and changes nothing.
        ref.update(updates).addOnFailureListener { Log.w("MedicineDoses", "queued dose update refused: ${it.message}") }
        return Outcome.QUEUED_OFFLINE
    }
}
