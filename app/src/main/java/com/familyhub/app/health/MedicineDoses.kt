package com.familyhub.app.health

import android.content.Context
import android.util.Log
import com.familyhub.app.data.remote.SyncStatus
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import com.familyhub.app.health.inventory.Qty
import java.math.BigDecimal
import java.net.URLDecoder
import java.net.URLEncoder
import java.time.ZoneId
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * The one way to mark a medicine dose taken or not taken, used by Health, notification buttons and SARAH (A02).
 * Every take and undo is an event with its own id, written under its own field of the record ([MedicineLedger]), and stock is
 * the replay of those events. Online it is a single transaction (a repeated tap or replayed notification changes nothing).
 * Offline the event is decided from this phone's copy and queued; two phones offline marking the same dose each write their own
 * event and the replay counts the dose once, and an undo only ever reverses the take it names (MEDENG-1, H4).
 *
 * A tap is never held only in memory: it is noted on this phone first, and the note is removed once the change is saved, queued
 * or refused. If the app is killed in between, [resume] finishes it with the same event id.
 */
object MedicineDoses {
    enum class Outcome { CHANGED, ALREADY, QUEUED_OFFLINE }

    /** How long a change waits for the server before it is also kept on this phone. A notification button has about ten seconds in all. */
    private const val SERVER_ANSWER_MS = 4_000L

    private enum class Kind(val prefix: String) { TAKE("tk-"), UNDO("ud-"), SKIP("sk-") }

    /** What a dose taken when needed adds: the real moment, and the amount in the unit the person saw. */
    private class Needed(val at: Long, val amount: BigDecimal?, val unit: String)

    /** One tap. [id] and [at] are fixed before the first attempt, so however often it is tried it is the same event. */
    private class Tap(val id: String, val kind: Kind, val slot: String, val at: Long, val needed: Needed? = null) {
        fun plan(doc: Map<String, Any?>): MedicineLedger.Plan? = when {
            MedicineLedger.recorded(doc, id) -> null
            needed != null -> AsNeeded.take(doc, slot, needed.at, needed.amount, needed.unit, at, id)
            kind == Kind.TAKE -> MedicineLedger.take(doc, slot, at, id)
            kind == Kind.UNDO -> MedicineLedger.undo(doc, slot, at, id)
            else -> MedicineLedger.skip(doc, slot, at, id)
        }
    }

    suspend fun set(ref: DocumentReference, slot: String, take: Boolean): Outcome = mark(ref, slot, if (take) Kind.TAKE else Kind.UNDO)

    /** A dose of a medicine without fixed times, taken at [at]. ALREADY = that minute is marked. */
    suspend fun takeAsNeeded(ref: DocumentReference, at: Long, zone: ZoneId, amount: BigDecimal? = null, unit: String = ""): Outcome =
        mark(ref, AsNeeded.slotAt(at, zone), Kind.TAKE, Needed(at, amount, unit))

    /** Skip a dose on purpose (H10): recorded in history, no stock change, no reminder repeats. */
    suspend fun skip(ref: DocumentReference, slot: String): Outcome = mark(ref, slot, Kind.SKIP)

    /**
     * Any other change to the medicine record, decided from the newest copy: [change] gives the fields to write, or null when there is
     * nothing to do. It may run more than once for one tap, so it must give null once its own change is in the record.
     */
    suspend fun update(ref: DocumentReference, change: (Map<String, Any?>) -> Map<String, Any?>?): Outcome =
        lasting { save(ref) { doc -> change(doc)?.let { MedicineLedger.Plan(it) } } }

    private suspend fun mark(ref: DocumentReference, slot: String, kind: Kind, needed: Needed? = null): Outcome = lasting {
        val tap = Tap(kind.prefix + UUID.randomUUID().toString().take(12), kind, slot, System.currentTimeMillis(), needed)
        Notes.add(tap, ref.path)
        // Saved, queued or refused with a message: in each case the person or the phone has the answer. Only a killed app leaves the note.
        // An attempt whose answer came too late may have saved it: then this tap finds its own event, and that is "saved", not "already marked".
        val own = AtomicBoolean(false)
        try {
            val done = save(ref) { doc -> if (MedicineLedger.recorded(doc, tap.id)) own.set(true); tap.plan(doc) }
            if (done == Outcome.ALREADY && own.get()) Outcome.CHANGED else done
        } finally { Notes.remove(tap.id) }
    }

    /** Leaving the screen must not stop a save half way: it runs to its end whoever asked for it. */
    private suspend fun lasting(work: suspend () -> Outcome): Outcome = withContext(NonCancellable + Dispatchers.IO) { work() }

    /**
     * Finishes taps that were cut off when the app was killed. Called when the app opens and by the background check. A tap is dropped
     * when it is already in the record, when a later decision was made for that dose, or when the medicine is gone.
     */
    suspend fun resume() {
        lasting {
            val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return@lasting Outcome.ALREADY
            for (n in Notes.interrupted(uid)) {
                try {
                    save(FirebaseFirestore.getInstance().document(n.path)) { doc ->
                        if (doc.isEmpty() || MedicineLedger.decidedAfter(doc, n.tap.slot, n.tap.at)) null else n.tap.plan(doc)
                    }
                    Notes.remove(n.tap.id)
                } catch (e: Exception) {
                    val gone = e is DoseRights.Refused || e is FirebaseFirestoreException &&
                        e.code in setOf(FirebaseFirestoreException.Code.NOT_FOUND, FirebaseFirestoreException.Code.PERMISSION_DENIED)
                    if (gone) Notes.remove(n.tap.id)
                    Log.w("MedicineDoses", "interrupted dose ${if (gone) "dropped" else "kept for later"}: ${e.javaClass.simpleName}")
                }
            }
            Outcome.ALREADY
        }
    }

    /**
     * One transaction when the server answers. With no connection, or no answer in time, the same change is decided from this phone's
     * copy and queued. The slow attempt is then given up: a retry of it writes nothing, so it can never act on a newer dose.
     */
    private suspend fun save(ref: DocumentReference, plan: (Map<String, Any?>) -> MedicineLedger.Plan?): Outcome {
        if (!SyncStatus.flow.value.online) return queue(ref, plan, afterAttempt = false)
        val givenUp = AtomicBoolean(false)
        val attempt = FirebaseFirestore.getInstance().runTransaction { tr ->
            val doc = tr.get(ref).data.orEmpty()
            val p = if (givenUp.get()) null else plan(doc)
            if (p != null) tr.update(ref, p.updates)
            p != null
        }
        val changed = try {
            withTimeoutOrNull(SERVER_ANSWER_MS) { attempt.await() }
                // Not stored on this phone, so it cannot be queued: the attempt is the only way, and it gets a little longer.
                ?: if (onPhone(ref)) null else withTimeoutOrNull(SERVER_ANSWER_MS) { attempt.await() }
        } catch (e: FirebaseFirestoreException) {
            if (e.code == FirebaseFirestoreException.Code.PERMISSION_DENIED && DoseRights.ofFamily(ref.path)) throw DoseRights.Refused()
            if (e.code != FirebaseFirestoreException.Code.UNAVAILABLE) throw e
            return queue(ref, plan, afterAttempt = false)
        }
        if (changed == null) { givenUp.set(true); return queue(ref, plan, afterAttempt = true) }
        return if (changed) Outcome.CHANGED else Outcome.ALREADY
    }

    private suspend fun onPhone(ref: DocumentReference): Boolean =
        try { ref.get(Source.CACHE).await().exists() } catch (e: FirebaseFirestoreException) { false }

    /** Whether this phone already knows that the person may only view this family medicine. */
    private suspend fun refusedHere(ref: DocumentReference): Boolean {
        val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return false
        val family = ref.parent.parent?.takeIf { it.parent.id == "families" } ?: return false
        suspend fun copy(of: DocumentReference): Map<String, Any?>? =
            try { of.get(Source.CACHE).await().data } catch (e: FirebaseFirestoreException) { null }
        return DoseRights.knownRefused(ref.path, uid, copy(family), copy(family.collection("members").document(uid)))
    }

    private suspend fun queue(ref: DocumentReference, plan: (Map<String, Any?>) -> MedicineLedger.Plan?, afterAttempt: Boolean): Outcome {
        val doc = try { ref.get(Source.CACHE).await().data.orEmpty() }
        catch (e: FirebaseFirestoreException) { throw IllegalStateException(
            if (afterAttempt) "No answer yet. This may already be saved: check the dose before you tap again."
            else "This medicine is not on the phone yet. Try again when online."
        ) }
        // Queued, the server would refuse it later without a word, while this phone showed the dose as marked.
        if (refusedHere(ref)) throw DoseRights.Refused()
        val p = plan(doc) ?: return Outcome.ALREADY
        check(!p.requiresOnline) {
            if (afterAttempt) "Not confirmed yet: the server did not answer. Check this dose again when the connection is better."
            else "Connect to the internet to undo this historical dose safely."
        }
        // Not awaited: an offline write completes when it reaches the server. The phone's copy changes at once, so a
        // second tap reads the new state and changes nothing. Plain values only (no increments): the stock is derived.
        ref.update(p.updates).addOnFailureListener { Log.w("MedicineDoses", "queued medicine change refused: ${it.message}") }
        // Firestore works in order, so once this read answers, the write above is stored on the phone and survives the app closing.
        runCatching { ref.get(Source.CACHE).await() }
        return Outcome.QUEUED_OFFLINE
    }

    /** Taps not finished yet: record path, dose time and event id only, never a medicine's name. Not part of any Android backup. */
    private object Notes {
        class Note(val tap: Tap, val path: String)
        private const val KEEP_MS = 30L * 24 * 3_600_000L
        /** When this run of the app began, so a tap still being saved now is never taken for one left behind. */
        private val started = System.currentTimeMillis() - (android.os.SystemClock.elapsedRealtime() - android.os.Process.getStartElapsedRealtime())
        private fun prefs() = FirebaseApp.getInstance().applicationContext.getSharedPreferences("medicine_taps", Context.MODE_PRIVATE)

        /** Written through to the phone's storage before the first attempt. */
        fun add(tap: Tap, path: String) {
            val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return
            prefs().edit().putString(tap.id, listOf(uid, tap.kind.name, slotNote(tap), tap.at.toString(), path).joinToString("|")).commit()
        }

        /** The slot, and for a dose taken when needed "~moment~amount~unit" (the unit is the person's own text, so it is encoded). */
        private fun slotNote(tap: Tap) = tap.slot + tap.needed?.let { "~${it.at}~${it.amount?.let(Qty::text).orEmpty()}~${URLEncoder.encode(it.unit, "UTF-8")}" }.orEmpty()
        private fun needed(note: String): Needed? = note.split("~").takeIf { it.size == 4 }?.let { p ->
            p[1].toLongOrNull()?.let { Needed(it, Qty.parse(p[2]), URLDecoder.decode(p[3], "UTF-8")) }
        }

        fun remove(id: String) { prefs().edit().remove(id).commit() }

        /** Oldest first, for this account only, and only those an earlier run of the app left behind. */
        fun interrupted(uid: String): List<Note> = prefs().all.mapNotNull { (id, v) ->
            val f = (v as? String)?.split("|", limit = 5)?.takeIf { it.size == 5 }
            val kind = f?.let { Kind.entries.firstOrNull { k -> k.name == it[1] } }
            val at = f?.get(3)?.toLongOrNull()
            if (f == null || kind == null || at == null || at < started - KEEP_MS) { remove(id); null }
            else if (f[0] != uid || at >= started) null
            else Note(Tap(id, kind, f[2].substringBefore('~'), at, needed(f[2])), f[4])
        }.sortedBy { it.tap.at }
    }
}
