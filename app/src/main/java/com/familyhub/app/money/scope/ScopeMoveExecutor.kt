package com.familyhub.app.money.scope

import android.content.Context
import com.google.android.gms.tasks.Task
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Transaction
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext

/**
 * Internal Phase-A first/reverse ordinary expense move. No UI, import, AI or offline fallback
 * calls this adapter. The caller retains the original SDK-backed opened record;
 * neither form data nor a user-supplied Firestore path can authorize a move.
 * Rules, independent end-to-end QA and release gates remain separately required.
 */
internal class ScopeMoveExecutor(
    private val firestore: FirebaseFirestore,
    private val selection: ScopeRepositorySelection
) {
    companion object {
        // Serialize prepare/write/proof/reconciliation in this process. Server
        // transactions and rules still guard concurrent moves on other devices.
        private val operationLock = Mutex()
        private val canonical = ScopeMovePlan.CanonicalSpecial { ScopeSnapshotFirebase.special(it) }
    }

    private inner class Session(val uid: String, val familyId: String) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to move Money records." }
        private val live = ScopeSnapshotFirebase.CurrentSelection { selection.current(account, familyId) }
        private val started = checkNotNull(live.current()) { "Wait for your active family to sync." }

        init {
            require(segment(uid) && segment(familyId)) { "Select a valid family before moving." }
        }

        fun current(): ScopeSnapshot.SelectionContext =
            ScopeSnapshotFirebase.requireCurrentSelection(auth, account, started, live)

        // Check the actual path, including absent documents. A missing destination
        // or event from cache or a pending local overlay is NOT proof of absence.
        fun read(tx: Transaction, path: String): DocumentSnapshot {
            current()
            val snapshot = tx.get(firestore.document(path))
            check(snapshot.reference.path == path && !snapshot.metadata.isFromCache &&
                !snapshot.metadata.hasPendingWrites()) { "Connect and refresh before moving." }
            current()
            return snapshot
        }

        fun fresh(path: String, snapshot: DocumentSnapshot): ScopeSnapshot.Read {
            check(snapshot.reference.path == path) { "Record path changed." }
            return ScopeSnapshotFirebase.fresh(auth, account, started, live, snapshot)
        }

        // Mirror the narrow scopeMoveContext rule, not the general edit/admin
        // shortcuts. Missing/nonconforming permissions do not authorize a move;
        // preserve the rule's legacy default only when the key is truly absent.
        fun authorization(tx: Transaction) {
            val profile = read(tx, "users/$uid")
            val family = read(tx, "families/$familyId")
            val member = read(tx, "families/$familyId/members/$uid")
            val profileData = checkNotNull(profile.data) { "Active profile unavailable." }
            val familyData = checkNotNull(family.data) { "Active family unavailable." }
            val memberData = checkNotNull(member.data) { "Active membership unavailable." }
            val perms = if (memberData.containsKey("perms"))
                memberData["perms"] as? Map<*, *> ?: error("Finance permission unavailable.")
            else emptyMap<String, Any?>()
            val finance = if (perms.containsKey("finance")) perms["finance"] else "edit"
            check(profile.exists() && family.exists() && member.exists() &&
                profileData["activeFamilyId"] == familyId && memberData["status"] == "ACTIVE" &&
                finance == "edit" && (familyData["ownerUid"] == uid || memberData["isAdmin"] == true)) {
                "Moving requires active owner/admin access with Finance Edit."
            }
            current()
        }

        fun paths(id: String, toPersonal: Boolean): Paths {
            require(segment(id)) { "Invalid Money record." }
            val personal = "users/$uid/expenses/$id"
            val family = "families/$familyId/expenses/$id"
            return if (toPersonal) Paths(family, personal) else Paths(personal, family)
        }

        // A recovered operation is only actionable in this exact account and
        // currently selected family, never a family inferred by a journal key.
        fun recoveryPaths(op: ScopePendingOperation): Paths {
            check(op.uid == uid) { "Pending move belongs to another account." }
            val id = op.sourcePath.substringAfterLast('/')
            val expected = paths(id, op.destinationPath.startsWith("users/"))
            check(expected.source == op.sourcePath && expected.destination == op.destinationPath) {
                "Pending move belongs to another family or record."
            }
            return expected
        }
    }

    private class Paths(val source: String, val destination: String)
    // Do not put full payloads in a data-class toString or in the durable journal.
    private class Prepared(val plan: ScopeMovePlan, val writes: ScopeMovePlan.WriteSet)

    private fun segment(value: String): Boolean =
        value.isNotBlank() && value.length <= 128 && '/' !in value && '\u0000' !in value &&
            value != "." && value != ".." && !(value.startsWith("__") && value.endsWith("__"))

    private fun prepareRead(
        tx: Transaction,
        session: Session,
        opened: ScopeSnapshot.Read,
        paths: Paths,
        lineage: String?,
        timestamp: FieldValue
    ): Prepared {
        session.authorization(tx)
        val source = session.fresh(paths.source, session.read(tx, paths.source))
        val destination = session.read(tx, paths.destination)
        // Direction and prior event come only from exact current storage, never
        // a form. First move still requires absence; reverse requires the exact
        // historical reciprocal tombstone and its private immutable event.
        val sourceData = source.storageSnapshot()
        val plan = if (!sourceData.containsKey("scopeMoveId")) {
            check(!destination.exists()) { "Destination already exists. Reconcile the records first." }
            ScopeMovePlan.firstMove(opened, source, session.current(), paths.destination,
                null, !destination.metadata.isFromCache && !destination.metadata.hasPendingWrites(), lineage, canonical)
        } else {
            val priorId = sourceData["scopeMoveId"] as? String ?: error("Previous move identity unavailable.")
            check(lineage == null && destination.exists()) { "Previous moved pair unavailable." }
            val paired = session.fresh(paths.destination, destination)
            val prior = session.read(tx, previousEventPath(session.uid, priorId))
            check(prior.exists()) { "Previous move event unavailable." }
            ScopeMovePlan.reverseMove(opened, source, paired, prior.reference.path, checkNotNull(prior.data),
                !prior.metadata.isFromCache && !prior.metadata.hasPendingWrites(), session.current(), canonical)
        }
        val event = session.read(tx, plan.eventPath())
        val writes = plan.writes(event.reference.path, event.exists(),
            !event.metadata.isFromCache && !event.metadata.hasPendingWrites(), timestamp)
        session.current()
        return Prepared(plan, writes)
    }

    private fun eventPath(op: ScopePendingOperation): String =
        "users/${op.uid}/scopeMoveEvents/${op.operationId}"

    private fun previousEventPath(uid: String, id: String): String {
        check(id.matches(Regex("^[0-9a-f]{64}$"))) { "Invalid previous move identity." }
        return "users/$uid/scopeMoveEvents/$id"
    }

    // SDK failures may contain document paths or service details. Keep these
    // out of caller-visible errors and never attach/log the raw exception.
    private suspend fun <T> awaitOnline(task: Task<T>): T = try {
        task.await()
    } catch (_: FirebaseFirestoreException) {
        error("Could not verify the Money move online. Reconcile any pending move before trying again.")
    }

    /**
     * Journal before writes. On any unknown outcome (including coroutine
     * cancellation, network failure, changed account/family or failed proof)
     * retain the pending operation, never queue another move or discard it.
     */
    suspend fun move(
        context: Context, uid: String, familyId: String, opened: ScopeSnapshot.Read, toPersonal: Boolean
    ): Unit = withContext(Dispatchers.IO) {
        operationLock.withLock {
            val session = Session(uid, familyId)
            opened.requireCurrent(session.current())
            check(opened.collection() == "expenses" && opened.readUid() == uid &&
                opened.kind() == (if (toPersonal) "family" else "personal")) {
                "Reopen the original expense before moving."
            }
            val paths = session.paths(opened.documentId(), toPersonal)
            check(opened.path() == paths.source) { "Money record space changed." }
            val local = ScopeMoveJournal.pending(context, session.auth, session.account)
            check(local.none { it.sourcePath == paths.source || it.sourcePath == paths.destination ||
                it.destinationPath == paths.source || it.destinationPath == paths.destination }) {
                "A pending move overlaps this record. Reconcile it first."
            }
            // Reuse one random legacy lineage across the pre-read and every
            // transaction retry. Never replace the lineage of a schema-1 source.
            val lineage = if (opened.revision() == null) UUID.randomUUID().toString() else null
            val timestamp = FieldValue.serverTimestamp()
            val caller = currentCoroutineContext()
            caller.ensureActive()
            session.current()
            val prepared = awaitOnline(firestore.runTransaction { tx ->
                caller.ensureActive()
                prepareRead(tx, session, opened, paths, lineage, timestamp)
            })
            session.current()
            caller.ensureActive()
            val operation = prepared.plan.operation()
            // Must finish a durable encrypted commit before starting any
            // write transaction. No journal IO inside retryable callbacks.
            check(ScopeMoveJournal.prepare(context, session.auth, session.account, operation) == operation.operationId) {
                "Unable to durably prepare the move."
            }
            session.current()
            caller.ensureActive()
            val committing = firestore.runTransaction { tx ->
                caller.ensureActive()
                val recomputed = prepareRead(tx, session, opened, paths, lineage, timestamp)
                // Same operation alone is insufficient for schema-1 stale
                // reads. Check exact journal identity and all three full maps.
                check(recomputed.plan.operation() == operation &&
                    recomputed.writes.source() == prepared.writes.source() &&
                    recomputed.writes.destination() == prepared.writes.destination() &&
                    recomputed.writes.event() == prepared.writes.event()) {
                    "The move changed. Reconcile the pending operation."
                }
                caller.ensureActive()
                session.current()
                // ALL reads precede writes. Full sets, never merge/update, and
                // the same server timestamp transform on all three documents.
                tx.set(firestore.document(paths.source), recomputed.writes.source())
                tx.set(firestore.document(paths.destination), recomputed.writes.destination())
                tx.set(firestore.document(recomputed.plan.eventPath()), recomputed.writes.event())
                session.current()
                caller.ensureActive()
                true
            }
            // An already-dispatched SDK transaction may still be running after
            // await() cancellation. Keep the process lock until it finishes;
            // cancellation before proof leaves the durable pending metadata.
            withContext(NonCancellable) { awaitOnline(committing) }
            caller.ensureActive()
            session.current()
            verifyAndComplete(context, session, operation)
        }
    }

    /**
     * Read-only reconciliation. No automatic replay, delete, abandon or
     * "source still exists, therefore not committed" shortcut. A missing,
     * partial, edited or inaccessible triple leaves the journal untouched.
     */
    suspend fun reconcile(context: Context, uid: String, familyId: String, operationId: String): Unit =
        withContext(Dispatchers.IO) {
            operationLock.withLock {
                val session = Session(uid, familyId)
                session.current()
                val operation = ScopeMoveJournal.pending(context, session.auth, session.account)
                    .singleOrNull { it.operationId == operationId }
                    ?: error("No matching pending move.")
                verifyAndComplete(context, session, operation)
            }
        }

    private suspend fun verifyAndComplete(context: Context, session: Session, operation: ScopePendingOperation) {
        val paths = session.recoveryPaths(operation)
        val caller = currentCoroutineContext()
        caller.ensureActive()
        session.current()
        // Fresh reciprocal source/destination/event proof from one consistent
        // server transaction. Never clear in its retryable callback; the
        // read-only transaction itself must complete successfully first. A
        // reverse also reads the prior event at the durably stored exact ID.
        val proof = awaitOnline(firestore.runTransaction { tx ->
            caller.ensureActive()
            session.authorization(tx)
            val source = session.fresh(paths.source, session.read(tx, paths.source))
            val destination = session.fresh(paths.destination, session.read(tx, paths.destination))
            val event = session.read(tx, eventPath(operation))
            check(event.exists()) { "Move outcome is not yet verified." }
            val priorId = operation.priorMoveId
            if (priorId == null) {
                ScopeMovePlan.requireCommittedFirstMove(operation, source, destination,
                    event.reference.path, checkNotNull(event.data),
                    !event.metadata.isFromCache && !event.metadata.hasPendingWrites(), session.current(), canonical)
            } else {
                val prior = session.read(tx, previousEventPath(session.uid, priorId))
                check(prior.exists()) { "Previous move event unavailable." }
                ScopeMovePlan.requireCommittedReverse(operation, source, destination,
                    event.reference.path, checkNotNull(event.data),
                    !event.metadata.isFromCache && !event.metadata.hasPendingWrites(),
                    prior.reference.path, checkNotNull(prior.data),
                    !prior.metadata.isFromCache && !prior.metadata.hasPendingWrites(), session.current(), canonical)
            }
        })
        caller.ensureActive()
        proof.requireSelection(session.current())
        ScopeMoveJournal.completeVerified(context, session.auth, session.account, proof) {
            caller.ensureActive()
            session.current()
        }
    }
}
