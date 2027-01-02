package com.familyhub.app.data.remote

import android.util.Log
import com.familyhub.app.BuildConfig
import com.familyhub.app.calling.CallSessions
import com.familyhub.app.core.platform.ApprovalExecutionRules
import com.familyhub.app.core.platform.FamilyReadGate
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.CollectionReference
import com.google.firebase.firestore.FieldPath
import com.google.firebase.firestore.Query
import com.familyhub.app.family.AccessState
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.Recategorize
import com.familyhub.app.money.Duplicates
import com.familyhub.app.money.StatementImport
import com.familyhub.app.money.scope.AiExpenseProof
import java.security.MessageDigest
import com.familyhub.app.family.Permissions
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.tasks.await
import javax.inject.Inject
import javax.inject.Singleton
import java.util.concurrent.atomic.AtomicBoolean

/** A raw Firestore document as a map. The document id is added under the key "id". */
typealias Rec = Map<String, Any?>

/** Marks a record that lives in the person's private space ("Only me"). Never stored. */
const val PRIVATE_FLAG = "_private"

/** A family the signed-in person belongs to. */
data class FamilyInfo(val id: String, val name: String, val ownerUid: String)

typealias FamilyApprovalExecution = ApprovalExecutionRules.Execution

/**
 * Generic access to records. Family records live under families/{familyId}/{collection};
 * records marked "Only me" live under users/{uid}/{collection}, which only that person can read.
 * Everything here stays on Firestore, so it needs no paid Firebase features.
 */
@Singleton
class RecordRepository @Inject constructor(private val firestore: FirebaseFirestore) {

    private fun familyRef(familyId: String) = firestore.collection("families").document(familyId)
    private fun col(familyId: String, collection: String) = familyRef(familyId).collection(collection)
    private fun userRef(uid: String) = firestore.collection("users").document(uid)
    private fun privateCol(uid: String, collection: String) = userRef(uid).collection(collection)

    private fun listen(
        ref: Query,
        private: Boolean,
        tag: String,
        owner: FirebaseUser? = null,
        keepVerifiedCache: Boolean = false
    ): Flow<List<Rec>> = callbackFlow {
        var sent = false
        val active = AtomicBoolean(true)
        val verified = owner?.takeUnless { private }?.let {
            FamilyReadGate(it, keepVerifiedCache) { FirebaseAuth.getInstance().currentUser }
        }
        val pending = SyncStatus.openPendingListener()
        // Metadata changes included so the sync status sees when offline changes reach the server.
        val reg = ref.addSnapshotListener(com.google.firebase.firestore.MetadataChanges.INCLUDE) { snap, e ->
            if (!active.get()) return@addSnapshotListener
            if (owner != null && FirebaseAuth.getInstance().currentUser !== owner) {
                if (BuildConfig.DEBUG) Log.d("RecordRepository", "$tag: session changed (same uid=${FirebaseAuth.getInstance().currentUser?.uid == owner.uid}), showing nothing")
                pending.close()
                verified?.failure()
                trySend(emptyList())
                return@addSnapshotListener
            }
            if (e != null) {
                // Snapshot listener errors are terminal; this subscription can no longer report pending rows.
                pending.close()
                Log.w("RecordRepository", "$tag listener failed", e)
                // Never leave screens waiting forever; an empty list is better than a spinner.
                val denied = (e as? com.google.firebase.firestore.FirebaseFirestoreException)?.code ==
                    com.google.firebase.firestore.FirebaseFirestoreException.Code.PERMISSION_DENIED
                if (denied || !sent || verified?.failure() == FamilyReadGate.Decision.CLEAR) {
                    if (denied) verified?.failure()
                    sent = false
                    trySend(emptyList())
                }
                return@addSnapshotListener
            }
            pending.report(snap?.documents.orEmpty().count { it.metadata.hasPendingWrites() })
            if (verified != null) {
                when (if (snap == null) verified.failure() else verified.snapshot(snap.metadata.isFromCache,
                    snap.metadata.hasPendingWrites(), snap.documentChanges.isNotEmpty())) {
                    FamilyReadGate.Decision.IGNORE -> return@addSnapshotListener
                    FamilyReadGate.Decision.CLEAR -> { sent = false; trySend(emptyList()); return@addSnapshotListener }
                    FamilyReadGate.Decision.PUBLISH -> Unit
                }
            }
            // A change only in sync state (not in the data) does not need to redraw the screens.
            if (verified == null && sent && snap != null && snap.documentChanges.isEmpty()) return@addSnapshotListener
            val list = snap?.documents.orEmpty().map { SyncMath.documentRecord(it.id, it.data, private) }
            if (BuildConfig.DEBUG) Log.d("RecordRepository", "$tag: ${list.size} (cache=${snap?.metadata?.isFromCache})")  // counts only
            sent = true
            trySend(list)
        }
        awaitClose { active.set(false); pending.close(); verified?.close(); reg.remove() }
    }

    private fun accountUser(uid: String): Flow<FirebaseUser?> = callbackFlow {
        val auth = FirebaseAuth.getInstance()
        val active = AtomicBoolean(true)
        val listener = FirebaseAuth.AuthStateListener {
            if (active.get()) {
                if (BuildConfig.DEBUG) Log.d("RecordRepository", "account state: signedIn=${it.currentUser != null} same=${it.currentUser?.uid == uid} obj=${System.identityHashCode(it.currentUser)}")
                trySend(it.currentUser?.takeIf { user -> user.uid == uid })
            }
        }
        auth.addAuthStateListener(listener)
        awaitClose { active.set(false); auth.removeAuthStateListener(listener) }
    }.distinctUntilChanged { previous, next -> previous === next }

    /** Personal-to-family copies have their own collection/section contracts.
     * A broad query fails for restricted members; owners still need to see all
     * their own copies so they can revoke them. New permission generations emit
     * an empty list before their server-confirmed rows, dropping revoked data.
     */
    @OptIn(ExperimentalCoroutinesApi::class)
    fun observeSharedCopies(familyId: String, uid: String): Flow<List<Rec>> =
        if (familyId.isBlank() || uid.isBlank()) flowOf(emptyList())
        else combine(AccessState.flow, accountUser(uid)) { access, user -> access to user }.flatMapLatest { (access, user) ->
            if (user == null) flowOf(emptyList())
            else {
                val target = col(familyId, "shared")
                val queries: List<Query> = if (!access.restricted) listOf(target) else buildList {
                    add(target.whereEqualTo("ownerUid", uid))
                    for ((source, section) in listOf("expenses" to "finance", "events" to "calendar", "tasks" to "tasks")) {
                        if (access.canSee(section)) add(target.whereEqualTo("srcCollection", source).whereEqualTo("section", section))
                    }
                    for (types in Permissions.chunks(Permissions.visibleItemTypes(access.perms, access.admin))) {
                        add(target.whereEqualTo("srcCollection", "items").whereIn(FieldPath.of("type"), types))
                    }
                }
                combine(queries.mapIndexed { index, query -> listen(query, false, "shared copies $index", user) }) { rows ->
                    rows.flatMap { it }.distinctBy { it["id"] }
                }.onStart { emit(emptyList()) }
            }
        }

    /** Requests have no section filter, but cached snapshots must never reveal
     * another account's old requests or leave revoked rows on screen. */
    @OptIn(ExperimentalCoroutinesApi::class)
    fun observeFamilyApprovals(familyId: String, uid: String): Flow<List<Rec>> =
        if (familyId.isBlank() || uid.isBlank()) flowOf(emptyList())
        else accountUser(uid).flatMapLatest { user ->
            if (user == null) flowOf(emptyList())
            else listen(col(familyId, "approvals"), false, "family approvals", user).onStart { emit(emptyList()) }
        }

    /**
     * Family records of a collection. A person whose access has a "None" section only asks for what they may see:
     * whole sections they cannot see are skipped, and family items are loaded by kind (the security rules refuse a
     * whole-list read for them). Everyone else reads the collection as before.
     */
    private fun observeRecords(familyId: String, collection: String, owner: FirebaseUser): Flow<List<Rec>> {
        if (familyId.isBlank()) return flowOf(emptyList())
        fun read(query: Query, tag: String) = listen(query, false, tag, owner, keepVerifiedCache = true)
        // Restart only when what is read changes. The access record is replaced when permissions arrive even for an
        // administrator, and a restart then re-reads the same collection for nothing (seen twice per cold start).
        val scopes = AccessState.flow.map<AccessState.Access, Pair<List<List<String>>?, Boolean>> { access ->
            when {
                !access.restricted -> null to false
                !Permissions.canLoadCollection(access.perms, collection, access.admin) -> null to true
                collection != "items" -> null to false
                else -> Permissions.chunks(Permissions.visibleItemTypes(access.perms, access.admin)) to false
            }
        }.distinctUntilChanged()
        return scopes.switchRecordScope { (parts, none) ->
            when {
                none -> flowOf(emptyList())
                parts == null -> read(col(familyId, collection), collection)
                parts.isEmpty() -> flowOf(emptyList())
                else -> combine(parts.mapIndexed { i, types ->
                    read(col(familyId, collection).whereIn(FieldPath.of("type"), types), "$collection by kind $i")
                }) { lists -> lists.flatMap { it } }
            }
        }
    }

    /** Family records the server has now, honouring the same access as [observeRecords]. */
    private suspend fun familyFromServer(familyId: String, collection: String): List<com.google.firebase.firestore.DocumentSnapshot> {
        val server = com.google.firebase.firestore.Source.SERVER
        val a = AccessState.now
        if (!a.restricted) return col(familyId, collection).get(server).await().documents
        if (!Permissions.canLoadCollection(a.perms, collection, a.admin)) return emptyList()
        if (collection != "items") return col(familyId, collection).get(server).await().documents
        return Permissions.chunks(Permissions.visibleItemTypes(a.perms, a.admin)).flatMap { types ->
            col(familyId, collection).whereIn(FieldPath.of("type"), types).get(server).await().documents
        }
    }

    fun observePrivate(uid: String, collection: String): Flow<List<Rec>> =
        if (uid.isBlank()) flowOf(emptyList())
        else accountUser(uid).switchRecordScope { owner ->
            if (owner == null) flowOf(emptyList())
            else listen(privateCol(uid, collection), true, "private $collection", owner)
        }

    /**
     * Every record of a collection (family and this person's "Only me"), read from the server, not from the phone's
     * cache. Throws if the server cannot be reached, so a backup is never silently incomplete.
     */
    suspend fun fetchFromServer(familyId: String, uid: String, collection: String): List<Rec> {
        fun rows(docs: List<com.google.firebase.firestore.DocumentSnapshot>, private: Boolean): List<Rec> =
            docs.map { SyncMath.documentRecord(it.id, it.data, private) }
        val server = com.google.firebase.firestore.Source.SERVER
        val fam = if (familyId.isBlank()) emptyList() else rows(familyFromServer(familyId, collection), false)
        val mine = if (uid.isBlank()) emptyList() else rows(privateCol(uid, collection).get(server).await().documents, true)
        return fam + mine
    }

    /**
     * One record as the server has it now (not the phone's cache), or null if it does not exist. Used to confirm a
     * change really reached the database before the app says it is done. Throws if the server cannot be reached.
     */
    suspend fun fetchOneFromServer(familyId: String, uid: String, collection: String, rec: Rec): Rec? {
        val id = rec["id"] as? String ?: return null
        val private = rec[PRIVATE_FLAG] == true
        val d = target(familyId, uid, collection, private).document(id).get(com.google.firebase.firestore.Source.SERVER).await()
        if (!d.exists()) return null
        return SyncMath.documentRecord(d.id, d.data, private)
    }

    /** Family records plus this person's own "Only me" records of the same kind. */
    fun observeMerged(familyId: String, uid: String, collection: String): Flow<List<Rec>> =
        if (uid.isBlank()) flowOf(emptyList())
        else accountUser(uid).switchRecordScope { owner ->
            if (owner == null) flowOf(emptyList())
            else combine(
                observeRecords(familyId, collection, owner).onStart { emit(emptyList()) },
                listen(privateCol(uid, collection), true, "private $collection", owner)
            ) { family, personal -> family + personal }
        }

    /** The exact document of a record in its own scope (family or this person's "Only me"), or null without an id. */
    fun docRef(familyId: String, uid: String, collection: String, rec: Rec): com.google.firebase.firestore.DocumentReference? =
        (rec["id"] as? String)?.takeIf { it.isNotBlank() }?.let { target(familyId, uid, collection, rec[PRIVATE_FLAG] == true).document(it) }

    private fun target(familyId: String, uid: String, collection: String, private: Boolean): CollectionReference =
        if (private) privateCol(uid, collection) else col(familyId, collection)

    private fun clean(data: Map<String, Any?>): HashMap<String, Any?> {
        val m = HashMap<String, Any?>(data)
        m.remove("id")
        m.remove(PRIVATE_FLAG)
        return m
    }

    private fun guardRefundEdit(collection: String, record: Rec?, keys: Set<String>? = null) {
        if (collection != "expenses" || record == null) return
        if (record["importedRenewal"] == true) require(keys != null && keys.none {
            it in setOf("isDeleted", "amountInr", "dateMillis", "type", "isPaid", "notExpense", "dueKey", "dueDateMillis", "dueKind", "subscriptionId", "importedRenewal")
        }) { "Unlink the subscription renewal before changing this entry." }
        Ledger.refundLockReason(record, keys)?.let { throw IllegalArgumentException(it) }
    }

    enum class ImportResult { SAVED, LINKED, ALREADY_SAVED, NEEDS_REVIEW }

    private fun com.google.firebase.firestore.Transaction.checkFinanceScope(
        auth: FirebaseAuth, account: FirebaseUser, familyId: String, personal: Boolean
    ) {
        check(auth.currentUser === account) { "The signed-in account changed." }
        if (!personal) {
            check(familyId.isNotBlank() && get(userRef(account.uid)).getString("activeFamilyId") == familyId) {
                "The active family changed."
            }
        }
    }

    /** How long a guarded change waits for the server before it is also kept on this phone. */
    private val SERVER_ANSWER_MS = 4_000L

    /** What a guarded expense change writes once the current record has been checked. */
    private sealed interface ExpenseWrite {
        data class Merge(val fields: Map<String, Any?>) : ExpenseWrite
        data class Update(val fields: Map<String, Any?>) : ExpenseWrite
        data object Remove : ExpenseWrite
    }

    /**
     * Checks the opened record against the current one, then writes. Online the check and write share one
     * transaction. A transaction cannot run without a connection, so offline the same check uses this phone's
     * copy and the write is queued; the caller waits for the server's answer exactly as it did before.
     * A phone can believe it is online while nothing reaches the server (weak signal, hotel Wi-Fi). Then the transaction
     * holds the change only in memory, and closing the app would lose it: so after [SERVER_ANSWER_MS] it is queued too.
     */
    private suspend fun mutateFreshExpense(
        familyId: String, uid: String, opened: Rec,
        same: (Rec, Rec) -> Unit = com.familyhub.app.money.LoanPayments::requireFreshExpense, plan: (Rec) -> ExpenseWrite
    ) {
        val auth = FirebaseAuth.getInstance()
        // Never write for another account. Being signed in at all is the server's rule to enforce, as for every other save.
        val account = auth.currentUser
        check(account == null || account.uid == uid) { "The signed-in account changed." }
        require(Ledger.id(opened).isNotBlank()) { "Reopen this transaction before changing it." }
        val personal = Ledger.isPersonal(opened)
        val ref = target(familyId, uid, "expenses", personal).document(Ledger.id(opened))
        fun checked(snapshot: com.google.firebase.firestore.DocumentSnapshot): ExpenseWrite {
            val current = SyncMath.documentRecord(snapshot.id, checkNotNull(snapshot.data) { "Transaction not found." }, personal)
            same(opened, current)
            val write = plan(current)
            check(auth.currentUser === account) { "The signed-in account changed." }
            return write
        }
        suspend fun queueOffline(afterAttempt: Boolean = false) {
            // A slow delete may have arrived after all. The open record was on this phone, so if it is gone now, it was deleted.
            val removing = afterAttempt && runCatching { plan(opened) }.getOrNull() == ExpenseWrite.Remove
            val cached = try { ref.get(com.google.firebase.firestore.Source.CACHE).await() }
            catch (x: com.google.firebase.firestore.FirebaseFirestoreException) {
                if (removing) return
                throw IllegalStateException("This transaction is not on the phone yet. Try again when online.")
            }
            if (removing && !cached.exists()) return
            // The slow attempt may have arrived after all. Then this phone already shows the change, and it is not a conflict.
            val fields = if (afterAttempt) planned(plan, opened) else null
            if (fields != null && com.familyhub.app.money.LoanPayments.alreadySaved(cached.data.orEmpty(),
                    // A person taken out of a split is marked inside the map; what is stored afterwards is the map without that mark.
                    fields.filterValues { it !is FieldValue }.mapValues { (_, v) -> if (v is Map<*, *>) v.filterValues { it !is FieldValue } else v },
                    fields.filterValues { it is FieldValue }.keys)) return
            when (val w = checked(cached)) {
                is ExpenseWrite.Merge -> ref.set(w.fields, SetOptions.merge())
                is ExpenseWrite.Update -> ref.update(w.fields)
                ExpenseWrite.Remove -> ref.delete()
            }.await()
        }
        // Known to be offline: queue at once, so the change is on the phone before the app can be closed.
        if (!SyncStatus.flow.value.online) { queueOffline(); return }
        val givenUp = java.util.concurrent.atomic.AtomicBoolean(false)
        try {
            val answered = kotlinx.coroutines.withTimeoutOrNull(SERVER_ANSWER_MS) { firestore.runTransaction { tx ->
                if (account != null) tx.checkFinanceScope(auth, account, familyId, personal)
                val stored = tx.get(ref)
                // Handed over to the queue: a late retry must not write, or it could undo a newer change that put the old value back.
                if (givenUp.get()) return@runTransaction null
                when (val w = checked(stored)) {
                    is ExpenseWrite.Merge -> tx.set(ref, w.fields, SetOptions.merge())
                    is ExpenseWrite.Update -> tx.update(ref, w.fields)
                    ExpenseWrite.Remove -> tx.delete(ref)
                }
                null
            }.await(); true }
            if (answered == null) { givenUp.set(true); queueOffline(afterAttempt = true) }
        } catch (e: com.google.firebase.firestore.FirebaseFirestoreException) {
            if (e.code != com.google.firebase.firestore.FirebaseFirestoreException.Code.UNAVAILABLE) throw e
            queueOffline()
        }
    }

    /** The fields this change writes, or null when it removes the record or cannot be planned from the opened copy. */
    private fun planned(plan: (Rec) -> ExpenseWrite, opened: Rec): Map<String, Any?>? = when (val w = runCatching { plan(opened) }.getOrNull()) {
        is ExpenseWrite.Merge -> w.fields
        is ExpenseWrite.Update -> w.fields
        else -> null
    }

    private fun renewalClaims(raw: Any?): Map<String, String> = (raw as? Map<*, *>)?.mapNotNull { (key, value) ->
        if (key is String && value is String) key to value else null
    }?.toMap().orEmpty()

    /** Claim an occurrence on its existing subscription document. Keep the import's canonical expense ID. */
    suspend fun importExpense(
        familyId: String, uid: String, data: Rec, personal: Boolean, items: List<Rec>, expenses: List<Rec>,
        priorStatementKey: String? = null, statementSource: Rec? = null
    ): ImportResult {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to import transactions." }
        val sourceKey = (data["sourceKey"] as? String).orEmpty()
        require(sourceKey.isNotBlank()) { "This import is missing its source identifier." }
        val collection = target(familyId, uid, "expenses", personal)
        fun importDocument(key: String): com.google.firebase.firestore.DocumentReference {
            val digest = MessageDigest.getInstance("SHA-256").digest(key.toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(java.util.Locale.ROOT, it.toInt() and 255) }
            return collection.document("android_import_$digest")
        }
        val expense = importDocument(sourceKey)
        val sourceRef = statementSource?.let { userRef(uid).collection("statement_sources")
            .document((if (personal) "personal" else "family:" + familyId) + ":" + expense.id) }
        val storedData = if (statementSource == null) data else data - setOf("notes", "refNo") + mapOf(
            "hasStatementSource" to true, "source" to "statement_native",
            "sourceKey" to StatementImport.publicKey(sourceKey),
            "statementReferenceKey" to Ledger.statementReferenceKey(data["refNo"] as? String ?: "")
        ) + (if (personal) emptyMap() else mapOf(
            "title" to if (Ledger.type(data) == "INCOME") "Statement credit" else "Statement debit", "merchant" to ""
        ))
        val scoped = data + (PRIVATE_FLAG to personal)
        val now = System.currentTimeMillis()
        val candidate = Ledger.matchImportedRenewal(scoped, items, now)
        val existing = expenses.filter { Ledger.isPersonal(it) == personal && Ledger.live(it) }
        if (existing.any { it["sourceKey"] == sourceKey ||
                (statementSource != null && it["sourceKey"] == StatementImport.publicKey(sourceKey)) }) return ImportResult.ALREADY_SAVED
        val refundCandidate = Ledger.renewalRefundPurchase(scoped, existing)
        return firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            if (tx.get(expense).exists()) return@runTransaction ImportResult.ALREADY_SAVED
            if (priorStatementKey != null && priorStatementKey != sourceKey) {
                val previous = tx.get(importDocument(priorStatementKey)).data
                if (previous != null) {
                    val oldReference = StatementImport.stableReference((previous["refNo"] as? String).orEmpty())
                    val incomingReference = StatementImport.stableReference((data["refNo"] as? String).orEmpty())
                    if (oldReference != null && oldReference == incomingReference) return@runTransaction ImportResult.ALREADY_SAVED
                    if (oldReference == null || incomingReference == null) {
                        if (incomingReference != null &&
                            previous["statementReferenceKey"] == Ledger.statementReferenceKey(incomingReference)) {
                            return@runTransaction ImportResult.ALREADY_SAVED
                        }
                        return@runTransaction ImportResult.NEEDS_REVIEW
                    }
                }
            }
            val sub = candidate?.let { target(familyId, uid, "items", personal).document(it.subscriptionId) }
            val savedSub = sub?.let { tx.get(it).data }
            val match = if (sub != null && savedSub != null)
                Ledger.matchImportedRenewal(scoped, listOf(savedSub + mapOf("id" to sub.id, PRIVATE_FLAG to personal)), now)
            else null
            if (match != null && sub != null && savedSub != null) {
                val claims = renewalClaims(savedSub["renewalClaims"])
                val slot = match.key.substringAfterLast(':')
                val already = claims[slot] as? String
                val recorded = tx.get(collection.document(Ledger.renewalDocumentId(match.key))).exists()
                if (already != null || recorded || expenses.any { Ledger.isPersonal(it) == personal && it["dueKey"] == match.key }) {
                    return@runTransaction ImportResult.NEEDS_REVIEW
                }
                check(auth.currentUser === account) { "The signed-in account changed." }
                tx.update(sub, "renewalClaims", claims + (slot to expense.id))
                if (sourceRef != null && statementSource != null) tx.set(sourceRef, clean(statementSource))
                val renewalTitle = if (sourceRef != null && !personal) mapOf("title" to savedSub["title"]) else emptyMap()
                tx.set(expense, clean(storedData + match.fields() + renewalTitle))
                return@runTransaction ImportResult.LINKED
            }
            val purchaseRef = refundCandidate?.let { collection.document(Ledger.id(it)) }
            val purchase = purchaseRef?.let { ref ->
                tx.get(ref).data?.let { it + mapOf("id" to ref.id, PRIVATE_FLAG to personal) }
            }
            val patch = if (purchase != null && Ledger.renewalRefundPurchase(scoped, listOf(purchase)) != null)
                Ledger.refundChange(purchase, scoped + ("id" to expense.id), false) else null
            check(auth.currentUser === account) { "The signed-in account changed." }
            if (purchaseRef != null && patch != null) tx.update(purchaseRef, patch.purchase + ("updatedAt" to now))
            if (sourceRef != null && statementSource != null) tx.set(sourceRef, clean(statementSource))
            tx.set(expense, clean(storedData + patch?.credit.orEmpty()))
            ImportResult.SAVED
        }.await()
    }

    suspend fun recordAccountAdjustment(
        familyId: String, uid: String, account: Rec, adjustment: Ledger.AccountAdjustment,
        targetBalance: Double, reportAt: Long?
    ): Boolean {
        val auth = FirebaseAuth.getInstance()
        val user = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to match this balance." }
        val personal = Ledger.isPersonal(account)
        val accountId = Ledger.id(account)
        val accountRef = target(familyId, uid, "items", personal).document(accountId)
        val entryRef = target(familyId, uid, "expenses", personal).document(adjustment.documentId)
        return firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, user, familyId, personal)
            val current = checkNotNull(tx.get(accountRef).data) { "This account is no longer available." }
            val previous = tx.get(entryRef)
            check(Ledger.live(current) && current["type"] == "account" &&
                current["openingBalance"] == account["openingBalance"] && current["openingDateMillis"] == account["openingDateMillis"]) {
                "The account's opening balance changed. Reopen the account before matching it."
            }
            if (reportAt != null) {
                val amount = (current["lastSeenBalance"] as? Number)?.toDouble()
                check((current["lastSeenBalanceAt"] as? Number)?.toLong() == reportAt && amount != null &&
                    Ledger.paise(amount) == Ledger.paise(targetBalance) &&
                    Ledger.reportCutoff(current, reportAt) == adjustment.dateMillis) {
                    "The issuer's reported balance changed. Reopen the account."
                }
            }
            if (previous.exists()) {
                check(previous.getString("accountId") == accountId && previous.getString("type") == "ADJUSTMENT" &&
                    previous.getBoolean("isDeleted") != true) { "The previous adjustment is in Recently deleted. Restore it before matching again." }
                return@runTransaction false
            }
            check(auth.currentUser === user) { "The signed-in account changed." }
            tx.set(entryRef, mapOf(
                "type" to "ADJUSTMENT", "title" to "Balance matched to statement", "amountInr" to adjustment.amount,
                "dateMillis" to adjustment.dateMillis, "account" to (current["title"] ?: ""), "accountId" to accountId,
                "category" to "Adjustment", "isDeleted" to false, "notExpense" to true, "memberUid" to uid,
                "createdAt" to System.currentTimeMillis(), "matchedBalance" to targetBalance, "matchedReportMillis" to reportAt
            ))
            true
        }.await()
    }

    suspend fun recordStatementBalance(familyId: String, uid: String, account: Rec, balance: Double, at: Long) {
        val auth = FirebaseAuth.getInstance()
        val owner = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to record the statement balance." }
        val personal = Ledger.isPersonal(account)
        val ref = target(familyId, uid, "items", personal).document(Ledger.id(account))
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, owner, familyId, personal)
            val saved = checkNotNull(tx.get(ref).data) { "The account is no longer available." }
            check(Ledger.live(saved) && saved["type"] == "account") { "Choose an active bank account." }
            val previous = (saved["lastSeenBalanceAt"] as? Number)?.toLong() ?: 0L
            if (at > previous) {
                check(auth.currentUser === owner) { "The signed-in account changed." }
                tx.update(ref, mapOf("lastSeenBalance" to balance, "lastSeenBalanceAt" to at, "lastSeenBalanceFrom" to "Statement"))
            }
            Unit
        }.await()
    }

    /** Store the reviewed issuer statement on the existing cycle, preserving any payment already recorded. */
    suspend fun saveIssuerCardBill(
        familyId: String, uid: String, card: Rec, occurrence: Ledger.CardStatementOccurrence,
        originalDueAt: Long, receivedAt: Long, source: String, data: Rec
    ) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to record this card statement." }
        val personal = Ledger.isPersonal(card)
        val cardRef = target(familyId, uid, "items", personal).document(Ledger.id(card))
        val dueRef = target(familyId, uid, "expenses", personal).document(Ledger.renewalDocumentId(occurrence.key))
        val amount = Ledger.amount(data)
        require(amount.isFinite() && amount > 0) { "Enter the issuer's total due." }
        val now = System.currentTimeMillis()
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val fresh = checkNotNull(tx.get(cardRef).data) { "This card is no longer available." }
            check(Ledger.issuerCardOccurrence(fresh + ("id" to cardRef.id), originalDueAt, receivedAt) == occurrence) {
                "This card's statement cycle changed. Review the statement again."
            }
            val prior = tx.get(dueRef).data
            val lastBill = (fresh["bankBillReceivedAt"] as? Number)?.toLong() ?: 0L
            val previousReceipt = (prior?.get("issuerStatementReceivedAt") as? Number)?.toLong() ?: 0L
            check(prior == null || prior["dueKey"] == occurrence.key && prior["cardId"] == cardRef.id) {
                "A different record already uses this statement cycle."
            }
            check(auth.currentUser === account) { "The signed-in account changed." }
            if (receivedAt > lastBill) tx.update(cardRef, mapOf(
                "bankBillAmount" to amount, "bankMinDue" to data["minDue"], "bankDueMillis" to originalDueAt,
                "bankBillReceivedAt" to receivedAt, "bankBillSeenAt" to now, "bankBillFrom" to source
            ))
            if (prior?.get("isDeleted") == true || prior?.get("isPaid") == true || receivedAt <= previousReceipt) return@runTransaction
            val evidence = mapOf(
                "cardStatementMillis" to occurrence.closedAt, "issuerDueMillis" to originalDueAt,
                "issuerStatementReceivedAt" to receivedAt, "dueKind" to "card", "notExpense" to true
            )
            if (prior == null) tx.set(dueRef, clean(data + evidence + ("dueKey" to occurrence.key)))
            else tx.update(dueRef, evidence + mapOf(
                "amountInr" to amount, "minDue" to data["minDue"], "sourceKey" to data["sourceKey"], "updatedAt" to now
            ))
            Unit
        }.await()
    }

    /** Commit the posting and the recorded bill balance together, sharing the Web due marker. */
    suspend fun recordSavedCardBillPayment(
        familyId: String, uid: String, due: Ledger.Due, amount: Double, accountId: String, userName: String,
        proof: String?, expenses: List<Rec>
    ) {
        val auth = FirebaseAuth.getInstance()
        val user = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to record this payment." }
        require(amount.isFinite() && amount > 0 && amount == Ledger.round2(amount)) { "Enter a valid amount in rupees and paise." }
        val collection = target(familyId, uid, "expenses", due.personal)
        val billRef = collection.document(due.sourceId)
        val paymentRef = collection.document()
        val items = target(familyId, uid, "items", due.personal)
        val now = System.currentTimeMillis()
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, user, familyId, due.personal)
            val bill = checkNotNull(tx.get(billRef).data) { "This card bill is no longer available." }
            val cardId = (bill["cardId"] as? String)?.takeIf { it.isNotBlank() }
                ?: error("This card bill no longer has a credit card.")
            val card = checkNotNull(tx.get(items.document(cardId)).data) { "This credit card is no longer available." }
            val account = if (accountId.isBlank()) null else checkNotNull(tx.get(items.document(accountId)).data) {
                "This payment account is no longer available."
            }
            if (account != null) check(Ledger.live(account) && account["type"] == "account") { "Choose an active payment account." }
            val balance = Ledger.savedCardBillBalance(bill + (PRIVATE_FLAG to due.personal),
                card + mapOf("id" to cardId, PRIVATE_FLAG to due.personal), expenses, now)
            check(balance != null && Ledger.paiseOf(bill) == Ledger.paise(due.amount) && amount <= balance.remaining) {
                "The bill changed or the amount exceeds the unpaid balance. Reopen the bill."
            }
            check(now > balance.statementMillis && now <= balance.originalDueMillis + 20 * Ledger.DAY) {
                "Use Transfers to record a payment outside this statement's payment window."
            }
            check(auth.currentUser === user) { "The signed-in account changed." }
            val cardTitle = (card["title"] as? String).orEmpty().ifBlank { "Card" }
            tx.set(paymentRef, mapOf(
                "type" to "CARD_PAYMENT", "title" to "$cardTitle payment", "amountInr" to amount, "dateMillis" to now,
                "cardId" to cardId, "card" to cardTitle, "accountId" to accountId, "account" to (account?.get("title") ?: ""),
                "category" to "Credit card", "isDeleted" to false, "createdAt" to now, "memberUid" to uid, "memberName" to userName,
                "proofPhoto" to proof
            ))
            val paid = Ledger.paise(balance.paid) + Ledger.paise(amount)
            tx.update(billRef, mapOf(
                "isPaid" to (paid >= Ledger.paise(due.amount)), "paidOnMillis" to now,
                "_webPaidAmountInr" to Ledger.rupees(paid), "_webCardStatementMillis" to balance.statementMillis,
                "snoozedUntilMillis" to null, "updatedAt" to now, "proofPhoto" to (proof ?: bill["proofPhoto"])
            ))
            Unit
        }.await()
    }

    suspend fun linkRenewal(
        familyId: String, uid: String, payment: Rec, selection: Ledger.RenewalMatch, expenses: List<Rec>
    ) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to link this renewal." }
        val personal = Ledger.isPersonal(payment)
        val collection = target(familyId, uid, "expenses", personal)
        val paymentRef = collection.document(Ledger.id(payment))
        val subscriptionRef = target(familyId, uid, "items", personal).document(selection.subscriptionId)
        val occurrenceRef = collection.document(Ledger.renewalDocumentId(selection.key))
        val now = System.currentTimeMillis()
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val current = checkNotNull(tx.get(paymentRef).data) { "This transaction is no longer available." }
            val subscription = checkNotNull(tx.get(subscriptionRef).data) { "This subscription is no longer available." }
            val currentPayment = current + mapOf("id" to paymentRef.id, PRIVATE_FLAG to personal)
            val currentSubscription = subscription + mapOf("id" to subscriptionRef.id, PRIVATE_FLAG to personal)
            val claims = renewalClaims(subscription["renewalClaims"])
            val slot = selection.key.substringAfterLast(':')
            if (current["importedRenewal"] == true && current["dueKey"] == selection.key && claims[slot] == paymentRef.id) {
                return@runTransaction
            }
            check(current["importedRenewal"] != true && Ledger.paiseOf(currentPayment) == Ledger.paiseOf(payment) &&
                current["dateMillis"] == payment["dateMillis"]) { "The payment amount, date or link changed. Reopen this transaction." }
            val match = Ledger.renewalReviewOptions(currentPayment, listOf(currentSubscription), expenses, now)
                .firstOrNull { it.match == selection }?.match
            check(match != null && !tx.get(occurrenceRef).exists()) { "This renewal changed or already has a payment." }
            check(auth.currentUser === account) { "The signed-in account changed." }
            tx.update(subscriptionRef, "renewalClaims", claims + (slot to paymentRef.id))
            tx.update(paymentRef, match.fields() + ("updatedAt" to now))
            Unit
        }.await()
    }

    suspend fun unlinkImportedRenewal(familyId: String, uid: String, expense: Rec) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid })
        val personal = Ledger.isPersonal(expense)
        val expenseRef = target(familyId, uid, "expenses", personal).document(Ledger.id(expense))
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val current = checkNotNull(tx.get(expenseRef).data)
            check(current["importedRenewal"] == true && current["subscriptionId"] == expense["subscriptionId"] &&
                current["dueKey"] == expense["dueKey"]) { "This renewal link changed." }
            val subRef = target(familyId, uid, "items", personal).document(current["subscriptionId"] as String)
            val claims = renewalClaims(tx.get(subRef).get("renewalClaims"))
            val slot = (current["dueKey"] as String).substringAfterLast(':')
            check(auth.currentUser === account) { "The signed-in account changed." }
            if (claims[slot] == expenseRef.id) tx.update(subRef, "renewalClaims", claims - slot)
            tx.update(expenseRef, mapOf("importedRenewal" to false, "subscriptionId" to null, "dueKey" to null,
                "dueKind" to null, "dueDateMillis" to null, "updatedAt" to System.currentTimeMillis()))
        }.await()
    }

    /** Use the Web due editor's deterministic ID for native subscription payment, snooze, and skip. */
    suspend fun saveSubscriptionDue(familyId: String, uid: String, due: Ledger.Due, data: Rec) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid })
        val subRef = target(familyId, uid, "items", due.personal).document(due.sourceId)
        val ref = target(familyId, uid, "expenses", due.personal).document(Ledger.renewalDocumentId(due.key))
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, due.personal)
            val sub = checkNotNull(tx.get(subRef).data) { "This subscription changed." }
            val existing = tx.get(ref)
            check(Ledger.live(sub) && sub["type"] == "subscription" && !existing.exists() &&
                (sub["renewalClaims"] as? Map<*, *>)?.containsKey(due.key.substringAfterLast(':')) != true) {
                "This renewal was already recorded. Refresh the due calendar."
            }
            check(auth.currentUser === account) { "The signed-in account changed." }
            tx.set(ref, clean(data))
        }.await()
    }

    /** The assistant's receipts need the server. Without a connection say so plainly; the same card can be tried again safely. */
    private suspend fun <T> confirmed(work: suspend () -> T): T = try { work() }
        catch (e: com.google.firebase.firestore.FirebaseFirestoreException) {
            if (e.code != com.google.firebase.firestore.FirebaseFirestoreException.Code.UNAVAILABLE) throw e
            throw IllegalStateException("No connection, so this is not confirmed. Try again when you are online; it cannot happen twice.")
        }

    /**
     * An AI card can create exactly once. The private receipt and expense are committed together,
     * including on a retry after a lost acknowledgement. Never overwrite an existing expense.
     */
    suspend fun createAiExpense(familyId: String, uid: String, personal: Boolean, attempt: String,
                                id: String, original: Rec): Created {
        AiExpenseProof.requireAttempt(attempt, id)
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to add a transaction." }
        val ref = target(familyId, uid, "expenses", personal).document(id)
        val receipt = privateCol(uid, AiExpenseProof.RECEIPTS).document(attempt)
        val payload = clean(original).apply { put(AiExpenseProof.NONCE, attempt) }
        val proof = AiExpenseProof.proof(uid, ref.path, attempt, payload)
        val created = confirmed { firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val prior = tx.get(receipt).data
            val current = tx.get(ref).data
            val write = AiExpenseProof.shouldCreate(prior, current, uid, ref.path, attempt, proof)
            check(auth.currentUser === account) { "The signed-in account changed." }
            if (write) {
                tx.set(ref, payload)
                tx.set(receipt, AiExpenseProof.receipt(proof))
            }
            check(auth.currentUser === account) { "The signed-in account changed." }
            write
        }.await() }
        // Side effects only on the actual creation, not on an exact replay.
        if (created && auth.currentUser === account) {
            com.familyhub.app.core.platform.EventBus.publish(com.familyhub.app.core.platform.AppEvent(
                "created", "expenses", payload["type"]?.toString().orEmpty(), id,
                payload["title"]?.toString().orEmpty(), payload["source"]?.toString().orEmpty()))
            if (!personal) PushHooks.announce(familyId, "expense", id)
        }
        return Created("expenses", id, personal, proof, attempt)
    }

    /** Reverse only this card's unchanged persisted creation, never an ID-only legacy action. */
    suspend fun undoAiExpense(familyId: String, uid: String, created: Created) {
        require(created.collection == "expenses")
        val attempt = requireNotNull(created.expenseAttempt) { "This older card has no verified creation. Review it in Money." }
        val proof = requireNotNull(created.expenseProof) { "This older card has no verified creation. Review it in Money." }
        AiExpenseProof.requireAttempt(attempt, created.id)
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to undo this transaction." }
        val ref = target(familyId, uid, "expenses", created.private).document(created.id)
        val receipt = privateCol(uid, AiExpenseProof.RECEIPTS).document(attempt)
        val now = System.currentTimeMillis()
        confirmed { firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, created.private)
            val prior = tx.get(receipt).data
            val snapshot = tx.get(ref)
            val persisted = snapshot.data
            val write = AiExpenseProof.shouldUndo(prior, persisted, uid, ref.path, attempt, proof)
            check(auth.currentUser === account) { "The signed-in account changed." }
            if (write) {
                val original = checkNotNull(persisted)
                val current = SyncMath.documentRecord(snapshot.id, original, created.private)
                guardRefundEdit("expenses", current)
                com.familyhub.app.money.LoanPayments.requireUnlinkedDelete(current)
                val deletion = mapOf("isDeleted" to true, "deletedAt" to now, "deletedByUid" to uid)
                if (created.private) tx.delete(ref)
                else tx.update(ref, deletion)
                // Only opaque proof/state: block delayed recreation and allow an exact acknowledgement retry.
                tx.set(receipt, AiExpenseProof.reversedReceipt(proof, uid, ref.path, attempt,
                    if (created.private) null else original + deletion))
            }
            check(auth.currentUser === account) { "The signed-in account changed." }
        }.await() }
    }

    /** Saves a record for the family or privately. Moving it between the two keeps the same id. */
    suspend fun saveScoped(
        familyId: String,
        uid: String,
        collection: String,
        existing: Rec?,
        data: Map<String, Any?>,
        private: Boolean,
        /** A new shared expense someone typed in: tell the family's phones (not imports or edits). */
        announce: Boolean = false,
        /**
         * A new record saved under this id instead of a random one, so saving the same thing again (a Retry after a
         * failed or cancelled save) overwrites the same record and never adds a second copy.
         */
        newId: String? = null
    ) {
        guardRefundEdit(collection, existing)
        val id = existing?.get("id") as? String
        val wasPrivate = existing?.get(PRIVATE_FLAG) == true
        val dest = target(familyId, uid, collection, private)
        val ref = if (!id.isNullOrBlank()) dest.document(id) else if (existing == null && !newId.isNullOrBlank()) dest.document(newId) else dest.document()
        // Remembered so the assistant can offer Undo on a record it has just added.
        if (existing == null) lastCreated = Created(collection, ref.id, private)
        if (collection == "expenses" && existing != null && wasPrivate == private && !com.familyhub.app.money.LoanPayments.isReservedId(existing)) {
            mutateFreshExpense(familyId, uid, existing) { current ->
                guardRefundEdit(collection, current)
                if (data["isDeleted"] == true) com.familyhub.app.money.LoanPayments.requireUnlinkedDelete(current)
                val (writes, removes) = com.familyhub.app.money.StoredMerge.split(clean(data))
                val payload = HashMap<String, Any?>(com.familyhub.app.money.StoredMerge.withoutLeftOut(current, writes, FieldValue.delete()))
                removes.forEach { payload[it] = FieldValue.delete() }
                ExpenseWrite.Merge(payload)
            }
        } else if (existing != null && !id.isNullOrBlank() && wasPrivate != private) {
            val old = target(familyId, uid, collection, wasPrivate).document(id)
            // The form may have been open for a while: the copy that moves is the newest one, not the one the form opened.
            val stored = old.get().await().data
            check(stored != null && (stored["isDeleted"] != true || existing["isDeleted"] == true)) { "This entry was deleted or moved meanwhile. Nothing was changed." }
            require((stored["renewalClaims"] as? Map<*, *>).isNullOrEmpty()) {
                "Unlink recorded renewals before moving this subscription."
            }
            ref.set(com.familyhub.app.money.StoredMerge.moved(clean(stored), clean(data))).await()
            try {
                old.delete().await()
            } catch (e: Exception) {
                // Only admins may delete shared records for good; hide the old shared copy instead.
                old.update(mapOf("isDeleted" to true, "deletedAt" to System.currentTimeMillis(), "deletedByUid" to uid, "movedToPrivate" to true)).await()
            }
        } else {
            // A key marked Removed is deleted from the stored record; a merge save would otherwise keep it.
            val (writes, removes) = com.familyhub.app.money.StoredMerge.split(clean(data))
            val payload = HashMap<String, Any?>(writes)
            removes.forEach { payload[it] = FieldValue.delete() }
            ref.set(payload, SetOptions.merge()).await()
        }
        // Automations and the activity list hear about every successful save.
        com.familyhub.app.core.platform.EventBus.publish(com.familyhub.app.core.platform.AppEvent(
            if (existing == null) "created" else "changed", collection, data["type"]?.toString().orEmpty(), ref.id,
            data["title"]?.toString().orEmpty(), data["source"]?.toString().orEmpty()))
        if (announce && !private && collection == "expenses") PushHooks.announce(familyId, "expense", ref.id)
    }

    suspend fun setFieldScoped(familyId: String, uid: String, collection: String, rec: Rec, key: String, value: Any?) {
        setFieldsScoped(familyId, uid, collection, rec, mapOf(key to value))
    }

    /**
     * Saves an edit of a repeating reminder (RecurrenceEdit.plan): the series and, for "from this day on", its continuation, both or neither.
     * False = kept on this phone and sent when the connection is back.
     */
    suspend fun saveRepeatEdit(familyId: String, uid: String, rec: Rec, writes: List<com.familyhub.app.work.RecurrenceEdit.Write>): Boolean {
        val items = target(familyId, uid, "items", rec[PRIVATE_FLAG] == true)
        val sent = FirebaseFirestore.getInstance().runBatch { b ->
            for (w in writes) if (w.create) b.set(items.document(w.id), clean(w.fields))
            else b.update(items.document(w.id), if (w.fields["isDeleted"] == true) w.fields + mapOf("deletedAt" to System.currentTimeMillis(), "deletedByUid" to uid) else w.fields)
        }
        return kotlinx.coroutines.withTimeoutOrNull(8_000L) { sent.await(); true } == true
    }

    /** Updates several fields of one record in a single write. */
    suspend fun setFieldsScoped(familyId: String, uid: String, collection: String, rec: Rec, asked: Map<String, Any?>) {
        val id = rec["id"] as? String ?: return
        // An entry marked deleted always says when and by whom, whichever page did it; Recently deleted shows and sorts by that.
        val fields = if (asked["isDeleted"] == true && "deletedAt" !in asked) asked + mapOf("deletedAt" to System.currentTimeMillis(), "deletedByUid" to uid) else asked
        if (fields.isEmpty()) return
        guardRefundEdit(collection, rec, fields.keys)
        if (collection == "expenses") {
            val marksDeleted = com.familyhub.app.money.LoanPayments.onlyMarksDeleted(fields)
            mutateFreshExpense(familyId, uid, rec, { opened, current ->
                if (marksDeleted) com.familyhub.app.money.LoanPayments.requireSameToDelete(opened, current)
                else com.familyhub.app.money.LoanPayments.requireFreshFields(opened, current, fields.keys)
            }) { current ->
                guardRefundEdit(collection, current, fields.keys)
                if (fields["isDeleted"] == true) com.familyhub.app.money.LoanPayments.requireUnlinkedDelete(current)
                ExpenseWrite.Update(fields)
            }
        } else target(familyId, uid, collection, rec[PRIVATE_FLAG] == true).document(id).update(fields).await()
    }

    /**
     * Adds or takes out money on a goal inside a transaction: the new totals are computed from the goal as it is on the server right now,
     * so two phones changing the same goal at the same time are both counted (G-NET-4/5). Returns the fields that were written.
     */
    suspend fun contributeToGoal(familyId: String, uid: String, rec: Rec, c: com.familyhub.app.money.Goals.Contribution): Map<String, Any?> {
        val id = rec["id"] as? String ?: error("Goal has no id.")
        val ref = target(familyId, uid, "items", rec[PRIVATE_FLAG] == true).document(id)
        return firestore.runTransaction { tx ->
            val current = checkNotNull(tx.get(ref).data) { "Goal not found." }
            val fields = com.familyhub.app.money.Goals.contributionFields(current, c)
            tx.update(ref, fields)
            fields
        }.await()
    }

    /**
     * One line of a tick list kept as text in [key]. A family list is changed on the server's latest text, so two people ticking at once are
     * both counted; that needs a connection. An "Only me" list has one writer and is also changed offline.
     */
    suspend fun changeTickList(familyId: String, uid: String, userName: String, collection: String, rec: Rec, key: String, change: com.familyhub.app.family.TickList.Change) {
        val id = rec["id"] as? String ?: error("This entry has no id.")
        val private = rec[PRIVATE_FLAG] == true
        val ref = target(familyId, uid, collection, private).document(id)
        fun changed(current: Map<String, Any?>?): Map<String, Any?> {
            check(current != null && current["isDeleted"] != true) { "This entry was deleted." }
            val text = checkNotNull(com.familyhub.app.family.TickList.apply(current[key] as? String ?: "", change)) {
                if (change is com.familyhub.app.family.TickList.Add) "This list is full." else "Someone has removed this line."
            }
            // Who did it, so that someone with the form open is asked before their Save replaces this.
            return mapOf(key to text, "updatedAt" to System.currentTimeMillis(), "updatedByUid" to uid, "updatedByName" to userName)
        }
        if (!private) { firestore.runTransaction { tx -> tx.update(ref, changed(tx.get(ref).data)); null }.await(); return }
        val write = ref.update(changed(ref.get().await().data))
        // Offline the change is kept on the phone and sent later, so there is no answer to wait for.
        kotlinx.coroutines.withTimeoutOrNull(3_000) { write.await() }
    }

    suspend fun setPostingStatus(familyId: String, uid: String, entry: Rec, status: Ledger.PostingStatus) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to change posting status." }
        val personal = Ledger.isPersonal(entry)
        val ref = target(familyId, uid, "expenses", personal).document(Ledger.id(entry))
        val now = System.currentTimeMillis()
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val current = checkNotNull(tx.get(ref).data) { "Transaction not found." }
            check(listOf("status", "isPaid", "amountInr", "dateMillis", "type").all { entry[it] == current[it] }) {
                "This transaction changed. Reopen it to check its posting status."
            }
            val patch = Ledger.postingStatusChange(current, status)
            check(auth.currentUser === account) { "The signed-in account changed." }
            tx.update(ref, patch + ("updatedAt" to now))
        }.await()
    }

    suspend fun recordSplitPayment(
        familyId: String, uid: String, personal: Boolean, paymentId: String, payment: Rec, sources: List<Rec>
    ) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to record this payment." }
        require(sources.isNotEmpty() && sources.all { Ledger.id(it).isNotBlank() && Ledger.isPersonal(it) == personal })
        val ref = target(familyId, uid, "items", personal)
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val destination = ref.document(paymentId)
            if (tx.get(destination).exists()) return@runTransaction
            sources.forEach { source ->
                val fresh = tx.get(ref.document(Ledger.id(source))).data
                check(fresh != null && Ledger.live(fresh) && fresh["type"] == "settle" && fresh["settled"] != true &&
                    fresh["updatedAt"] == source["updatedAt"]) { "A split changed. Review the updated balances before recording a payment." }
            }
            check(auth.currentUser === account) { "The signed-in account changed." }
            val now = System.currentTimeMillis()
            tx.set(destination, clean(payment + mapOf("type" to "settle", "familyId" to familyId, "settled" to false,
                "createdByUid" to uid, "createdAtMillis" to now, "updatedAt" to now, "isDeleted" to false)))
        }.await()
    }

    suspend fun correctInstrumentType(familyId: String, uid: String, instrument: Rec, type: String) {
        require(type == "account" || type == "debit_card")
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to change this payment source." }
        val personal = Ledger.isPersonal(instrument)
        val ref = target(familyId, uid, "items", personal).document(Ledger.id(instrument))
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val current = tx.get(ref).data
            check(current != null && Ledger.live(current) && current["type"] == "card" &&
                listOf("bank", "last4", "title").all { current[it] == instrument[it] }) {
                "The payment source changed. Reopen it to review its details."
            }
            val fields = mutableMapOf<String, Any?>("type" to type, "updatedAt" to System.currentTimeMillis())
            if (type == "account" && (current["category"] as? String).isNullOrBlank()) fields["category"] = "Savings"
            check(auth.currentUser === account) { "The signed-in account changed." }
            tx.update(ref, fields)
        }.await()
    }

    data class TransactionNotes(val remark: String, val notes: String, val tags: List<String>, val revision: String)

    private fun transactionNotesRef(familyId: String, uid: String, entry: Rec): DocumentReference {
        val personal = Ledger.isPersonal(entry)
        require(Ledger.id(entry).isNotBlank() && (personal || familyId.isNotBlank()))
        val space = if (personal) "personal" else "family:" + familyId
        return userRef(uid).collection("transaction_notes").document(space + ":" + Ledger.id(entry))
    }

    suspend fun loadTransactionNotes(familyId: String, uid: String, entry: Rec): TransactionNotes {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to read private notes." }
        val source = transactionNotesRef(familyId, uid, entry).get().await()
        check(auth.currentUser === account) { "The signed-in account changed." }
        val tags = (source.get("tags") as? List<*>)?.filterIsInstance<String>().orEmpty()
        return TransactionNotes(source.getString("remark").orEmpty(), source.getString("notes").orEmpty(),
            tags, source.getString("revision").orEmpty())
    }

    suspend fun transactionTags(familyId: String, uid: String, personal: Boolean): Map<Pair<Boolean, String>, List<String>> {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to find private tags." }
        val space = if (personal) "personal" else "family:" + familyId
        val documents = userRef(uid).collection("transaction_notes").whereEqualTo("space", space).get().await()
        check(auth.currentUser === account) { "The signed-in account changed." }
        return documents.mapNotNull { record ->
            val transactionId = record.getString("transactionId") ?: return@mapNotNull null
            val tags = (record.get("tags") as? List<*>)?.filterIsInstance<String>().orEmpty()
            if (tags.isEmpty()) null else (personal to transactionId) to tags
        }.toMap()
    }

    suspend fun updateTransactionTags(
        familyId: String, uid: String, entries: List<Rec>, renameFrom: String?, newLabel: String
    ): Int {
        val source = entries.distinctBy(Ledger::scopedKey)
        require(source.size in 1..100) { "Select up to 100 transactions." }
        val personal = Ledger.isPersonal(source.first())
        require(source.all { Ledger.isPersonal(it) == personal }) { "Choose transactions in one space." }
        val name = newLabel.trim().replace(Regex("\\s+"), " ")
        require(name.length in 1..32 && ',' !in name) { "Enter a tag of 1–32 characters without a comma." }
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to change your tags." }
        val collection = target(familyId, uid, "expenses", personal)
        val space = if (personal) "personal" else "family:" + familyId
        val revision = java.util.UUID.randomUUID().toString()
        return firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val changes = source.mapNotNull { entry ->
                val current = tx.get(collection.document(Ledger.id(entry))).data
                if (current == null || !Ledger.live(current)) return@mapNotNull null
                val ref = transactionNotesRef(familyId, uid, entry)
                val saved = tx.get(ref)
                val tags = (saved.get("tags") as? List<*>)?.filterIsInstance<String>().orEmpty()
                if (renameFrom != null && tags.none { it.equals(renameFrom, true) }) return@mapNotNull null
                val updated = (tags.filterNot { renameFrom != null && it.equals(renameFrom, true) } + name)
                    .distinctBy { it.lowercase(java.util.Locale.ROOT) }
                require(updated.size <= 12) { "A selected transaction already has 12 tags." }
                if (tags == updated) null else ref to mapOf("tags" to updated, "revision" to revision,
                    "space" to space, "transactionId" to Ledger.id(entry))
            }
            check(auth.currentUser === account) { "The signed-in account changed." }
            changes.forEach { (ref, patch) -> tx.set(ref, patch, SetOptions.merge()) }
            changes.size
        }.await()
    }

    suspend fun saveTransactionNotes(
        familyId: String, uid: String, entry: Rec, revision: String, remark: String, notes: String, tags: String
    ) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to save private notes." }
        val short = remark.trim()
        val body = notes.trim()
        val labels = tags.split(',').map { it.trim().replace(Regex("\\s+"), " ") }.filter(String::isNotBlank)
            .distinctBy { it.lowercase(java.util.Locale.ROOT) }
        require(short.length <= 160 && body.length <= 4000) { "Use up to 160 characters for the remark and 4,000 for the notes." }
        require(labels.size <= 12 && labels.all { it.length <= 32 }) { "Use up to 12 tags of 32 characters each." }
        val ref = transactionNotesRef(familyId, uid, entry)
        val personal = Ledger.isPersonal(entry)
        val expense = target(familyId, uid, "expenses", personal).document(Ledger.id(entry))
        val version = java.util.UUID.randomUUID().toString()
        val space = if (personal) "personal" else "family:" + familyId
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val record = tx.get(expense).data
            require(record != null && Ledger.live(record)) { "This transaction changed. Reopen it to check your notes." }
            val current = tx.get(ref)
            require(current.getString("revision").orEmpty() == revision) { "Your notes changed on another device. Reopen them to get the latest version." }
            check(auth.currentUser === account) { "The signed-in account changed." }
            tx.set(ref, mapOf("remark" to short, "notes" to body, "tags" to labels, "revision" to version,
                "space" to space, "transactionId" to Ledger.id(entry)))
        }.await()
    }

    data class OriginalStatement(val narration: String, val reference: String?) {
        val display: String get() = listOfNotNull(narration, reference?.takeIf(String::isNotBlank)).joinToString("\n")
    }

    suspend fun statementSource(uid: String, familyId: String, entry: Rec): OriginalStatement? {
        val account = FirebaseAuth.getInstance().currentUser ?: return null
        if (account.uid != uid || Ledger.id(entry).isBlank()) return null
        val source = statementSourceRef(uid, familyId, entry).get().await()
        if (FirebaseAuth.getInstance().currentUser !== account) return null
        val note = statementSourceNote(entry, source.data)
        val narration = note?.get("narration") as? String ?: return null
        return OriginalStatement(narration, note["reference"] as? String)
    }

    private fun statementSourceRef(uid: String, familyId: String, entry: Rec): DocumentReference {
        val scope = if (Ledger.isPersonal(entry)) "personal" else "family:" + familyId
        val batch = (entry["statementSourceBatch"] as? String)?.takeIf { it.startsWith("statement_") && '/' !in it }
        val sourceId = if (batch == null) scope + ":" + Ledger.id(entry) else "batch:" + scope + ":" + batch
        return userRef(uid).collection("statement_sources").document(sourceId)
    }

    private fun statementSourceNote(entry: Rec, source: Rec?): Map<*, *>? {
        val rows = source?.get("rows") as? Map<*, *>
        return if (rows == null) source else rows[Ledger.id(entry)] as? Map<*, *>
    }

    suspend fun correctStatementSettlement(familyId: String, uid: String, entry: Rec, undo: Boolean) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to review the statement." }
        val personal = Ledger.isPersonal(entry)
        val expense = target(familyId, uid, "expenses", personal).document(Ledger.id(entry))
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val row = tx.get(expense).data
                ?.plus(mapOf("id" to Ledger.id(entry), PRIVATE_FLAG to personal))
                ?: error("This transaction is unavailable.")
            require(listOf("type", "amountInr", "dateMillis", "accountId", "cardId").all { row[it] == entry[it] }) {
                "This transaction changed. Reopen it to review the original statement entry."
            }
            val source = tx.get(statementSourceRef(uid, familyId, row)).data
            val narration = statementSourceNote(row, source)?.get("narration") as? String
            val change = narration?.let { StatementImport.legacySettlementChange(row, it, undo) }
                ?: error("The original entry no longer supports this correction.")
            check(auth.currentUser === account) { "The signed-in account changed." }
            tx.update(expense, change + ("updatedAt" to System.currentTimeMillis()))
        }.await()
    }

    suspend fun reviewDuplicates(familyId: String, uid: String, keep: Rec, selected: List<Rec>, undo: Boolean = false) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to review duplicates." }
        val personal = Ledger.isPersonal(keep)
        val keepId = Ledger.id(keep)
        val ids = selected.map(Ledger::id)
        require(keepId.isNotBlank() && ids.size in 1..100 && ids.distinct().size == ids.size &&
            ids.all { it.isNotBlank() && it != keepId } && selected.all { Ledger.isPersonal(it) == personal }) {
            "Choose different entries within one space."
        }
        val ref = target(familyId, uid, "expenses", personal)
        val now = System.currentTimeMillis()
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            fun read(id: String): Rec = checkNotNull(tx.get(ref.document(id)).data) { "Transaction not found." } +
                mapOf("id" to id, PRIVATE_FLAG to personal)
            val retained = read(keepId)
            val rows = ids.map(::read)
            if (undo) require(rows.all { !Ledger.live(it) && it["duplicateOf"] == keepId }) {
                "One of these entries changed. Check Recently deleted."
            } else {
                val groups = Duplicates.find(listOf(retained) + rows)
                require(groups.any { group -> group.records.map(Ledger::id).toSet() == (ids + keepId).toSet() }) {
                    "These entries changed or contain an existing payment link. Review them again."
                }
            }
            check(auth.currentUser === account) { "The signed-in account changed." }
            val patch = if (undo) Duplicates.restoreFields(now) else Duplicates.removeFields(retained, now)
            ids.forEach { tx.update(ref.document(it), patch) }
        }.await()
    }

    suspend fun reconcileTransfer(familyId: String, uid: String, entry: Rec, from: Rec, to: Rec) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to reconcile this transfer." }
        val personal = Ledger.isPersonal(entry)
        Ledger.reconcileTransfer(entry, from, to)
        val expense = target(familyId, uid, "expenses", personal).document(Ledger.id(entry))
        val scope = target(familyId, uid, "items", personal)
        val now = System.currentTimeMillis()
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val current = checkNotNull(tx.get(expense).data) { "Transfer not found." } + (PRIVATE_FLAG to personal)
            fun read(candidate: Rec): Rec {
                val ref = scope.document(Ledger.id(candidate))
                return checkNotNull(tx.get(ref).data) { "Account not found." } +
                    mapOf("id" to ref.id, PRIVATE_FLAG to personal)
            }
            val patch = Ledger.reconcileTransfer(current, read(from), read(to))
            check(auth.currentUser === account) { "The signed-in account changed." }
            tx.update(expense, patch + ("updatedAt" to now))
        }.await()
    }

    /** "Not a lender credit": the waiting credit counts as ordinary income again. Checked and written against the current entry. */
    suspend fun releaseLoanCredit(familyId: String, uid: String, credit: Rec) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to change a transaction." }
        val personal = credit[PRIVATE_FLAG] == true
        val ref = target(familyId, uid, "expenses", personal).document(credit["id"] as String)
        firestore.runTransaction { tx ->
            tx.checkFinanceScope(auth, account, familyId, personal)
            val current = checkNotNull(tx.get(ref).data) { "Transaction not found." }
            tx.update(ref, Ledger.releaseLoanCredit(current) + ("updatedAt" to System.currentTimeMillis()))
        }.await()
    }

    suspend fun applyRefund(familyId: String, uid: String, purchase: Rec, credit: Rec, unlink: Boolean) {
        val auth = FirebaseAuth.getInstance()
        val account = auth.currentUser
        val personal = purchase[PRIVATE_FLAG] == true
        require(personal == (credit[PRIVATE_FLAG] == true) && (personal || familyId.isNotBlank())) {
            "Purchase and refund must be in the same space."
        }
        val collection = target(familyId, uid, "expenses", personal)
        val purchaseRef = collection.document(purchase["id"] as String)
        val creditRef = collection.document(credit["id"] as String)
        val now = System.currentTimeMillis()
        firestore.runTransaction { transaction ->
            check(account != null && account.uid == uid && auth.currentUser === account) {
                "The signed-in account changed."
            }
            if (!personal) {
                val profile = transaction.get(firestore.collection("users").document(uid))
                check(profile.getString("activeFamilyId") == familyId) { "The active family changed." }
            }
            val currentPurchase = checkNotNull(transaction.get(purchaseRef).data) { "Purchase not found." }
            val currentCredit = checkNotNull(transaction.get(creditRef).data) { "Refund credit not found." }
            val patch = com.familyhub.app.money.Ledger.refundChange(
                currentPurchase + mapOf("id" to purchaseRef.id, PRIVATE_FLAG to personal),
                currentCredit + mapOf("id" to creditRef.id, PRIVATE_FLAG to personal),
                unlink
            )
            check(auth.currentUser === account) { "The signed-in account changed." }
            if (patch != null) {
                transaction.update(purchaseRef, patch.purchase + ("updatedAt" to now))
                transaction.update(creditRef, patch.credit + ("updatedAt" to now))
            }
        }.await()
    }

    /**
     * Deletes a record. Shared family records go to Recently deleted (marked deleted), where a family admin can restore them
     * or delete them for good; money entries are always only marked. Your own other "Only me" records leave their section and wait as a copy only you can read
     * ([PrivateBin]); with [keep] false they are removed at once.
     */
    suspend fun deleteScoped(familyId: String, uid: String, collection: String, rec: Rec, keep: Boolean = true) {
        guardRefundEdit(collection, rec)
        val id = rec["id"] as? String ?: return
        if (collection == "expenses") {
            val now = System.currentTimeMillis()
            mutateFreshExpense(familyId, uid, rec) { current ->
                guardRefundEdit(collection, current)
                com.familyhub.app.money.LoanPayments.requireUnlinkedDelete(current)
                // Personal ones too, as on every Finance page: marked, so that they can be restored.
                ExpenseWrite.Update(mapOf("isDeleted" to true, "deletedAt" to now, "deletedByUid" to uid))
            }
        } else if (rec[PRIVATE_FLAG] == true) {
            deletePrivate(uid, collection, id, rec, keep)
        } else {
            col(familyId, collection).document(id)
                .update(mapOf("isDeleted" to true, "deletedAt" to System.currentTimeMillis(), "deletedByUid" to uid)).await()
        }
    }

    private fun binRef(uid: String, collection: String, id: String) = userRef(uid).collection(PrivateBin.COLLECTION).document(PrivateBin.key(collection, id))

    /** The copy and the removal are one write: there is never a moment with neither, on the phone or on the server. */
    private suspend fun deletePrivate(uid: String, collection: String, id: String, opened: Rec, keep: Boolean) {
        val ref = privateCol(uid, collection).document(id)
        val stored: Map<String, Any?>? = if (!keep || !PrivateBin.keeps(opened)) null else {
            val answer = try { kotlinx.coroutines.withTimeoutOrNull(SERVER_ANSWER_MS) { ref.get().await() } }
                catch (e: com.google.firebase.firestore.FirebaseFirestoreException) { null }
                ?: try { ref.get(com.google.firebase.firestore.Source.CACHE).await() } catch (e: com.google.firebase.firestore.FirebaseFirestoreException) { null }
            // Never drop what could not be read: then the entry stays, and the person can try again.
            checkNotNull(answer) { "This entry could not be read. Try again when you are online." }.data
        }
        if (stored == null || !PrivateBin.keeps(stored)) { ref.delete().await(); return }
        firestore.batch().set(binRef(uid, collection, id), PrivateBin.wrap(collection, id, stored, System.currentTimeMillis())).delete(ref).commit().await()
    }

    /** This person's own deleted entries, newest first. */
    suspend fun privateBin(uid: String): List<PrivateBin.Entry> =
        userRef(uid).collection(PrivateBin.COLLECTION).get().await().documents.mapNotNull { PrivateBin.read(it.id, it.data) }.sortedByDescending { it.deletedAt }

    /** Puts a deleted "Only me" entry back under its own id, never over an entry that is there now. Needs a connection. */
    suspend fun restorePrivate(uid: String, entry: PrivateBin.Entry) {
        val auth = FirebaseAuth.getInstance()
        val account = auth.currentUser
        check(account?.uid == uid) { "The signed-in account changed." }
        val back = privateCol(uid, entry.collection).document(entry.id)
        val bin = binRef(uid, entry.collection, entry.id)
        firestore.runTransaction { tx ->
            val waiting = checkNotNull(PrivateBin.read(entry.key, tx.get(bin).data)) { "It is no longer in Recently deleted." }
            check(!tx.get(back).exists()) { "An entry with the same id is already there." }
            check(auth.currentUser === account) { "The signed-in account changed." }
            tx.set(back, waiting.record)
            tx.delete(bin)
            null
        }.await()
    }

    suspend fun purgePrivate(uid: String, entries: List<PrivateBin.Entry>) {
        for (part in entries.chunked(400)) {
            val batch = firestore.batch()
            part.forEach { batch.delete(binRef(uid, it.collection, it.id)) }
            batch.commit().await()
        }
    }

    /** Removes for good what has waited longer than [PrivateBin.DAYS] days. */
    suspend fun purgeOldPrivate(uid: String, now: Long = System.currentTimeMillis()) {
        val old = userRef(uid).collection(PrivateBin.COLLECTION).whereLessThan("deletedAt", PrivateBin.cutoff(now)).limit(400)
            .get(com.google.firebase.firestore.Source.SERVER).await().documents
        if (old.isEmpty()) return
        firestore.batch().also { b -> old.forEach { b.delete(it.reference) } }.commit().await()
    }

    /** Deletes a record for good (family admins only for shared records). */
    suspend fun purgeScoped(familyId: String, uid: String, collection: String, rec: Rec) {
        val id = rec["id"] as? String ?: return
        target(familyId, uid, collection, rec[PRIVATE_FLAG] == true).document(id).delete().await()
    }

    /** Brings a deleted record back. */
    suspend fun restoreScoped(familyId: String, uid: String, collection: String, rec: Rec) {
        val id = rec["id"] as? String ?: return
        target(familyId, uid, collection, rec[PRIVATE_FLAG] == true).document(id)
            .update(mapOf("isDeleted" to false, "deletedAt" to FieldValue.delete(), "deletedByUid" to FieldValue.delete(), "skipped" to FieldValue.delete())).await()
    }

    /** Writes a record with its original id (legacy restore path). Existing fields are kept, backup values win. */
    suspend fun putScoped(familyId: String, uid: String, collection: String, id: String, data: Map<String, Any?>, private: Boolean) {
        target(familyId, uid, collection, private).document(id).set(clean(data), SetOptions.merge()).await()
    }

    /**
     * Creates one restored record only if the id is still absent from both Personal and Family.
     *
     * A restore plan is only a preview. Another device may create or move the id before confirmation, so
     * the final decision and write must share one Firestore transaction. Existing and deleted documents
     * are conflicts: backup data never merges into them and never falls back to the other scope.
     */
    suspend fun putScopedIfMissing(
        familyId: String,
        uid: String,
        collection: String,
        id: String,
        data: Map<String, Any?>,
        private: Boolean
    ): RestorePlan.WriteDecision {
        require(familyId.isNotBlank()) { "Reopen the backup after choosing a family." }
        require(uid.isNotBlank()) { "Sign in before restoring a backup." }
        require(collection.isNotBlank() && id.isNotBlank()) { "Backup record identity is missing." }
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "The signed-in account changed." }
        val destination = target(familyId, uid, collection, private).document(id)
        val otherScope = target(familyId, uid, collection, !private).document(id)
        suspend fun create(readOtherScope: Boolean) = firestore.runTransaction { tx ->
            // Even a Personal destination is paired with this exact family scope, so recheck the active
            // family before reading the opposite path or creating anything.
            tx.checkFinanceScope(auth, account, familyId, personal = false)
            val decision = RestorePlan.writeDecision(
                destinationExists = tx.get(destination).exists(),
                otherScopeExists = readOtherScope && tx.get(otherScope).exists()
            )
            if (decision == RestorePlan.WriteDecision.CREATE) {
                // FirebaseAuth may change while transaction reads are retrying. Recheck at the write
                // boundary so the captured account can never authorize another signed-in session.
                check(auth.currentUser === account) { "The signed-in account changed." }
                tx.set(destination, clean(data))
            }
            decision
        }.await()
        return try {
            create(readOtherScope = true)
        } catch (e: com.google.firebase.firestore.FirebaseFirestoreException) {
            // A member without access to this family section may not look there, but may still restore their own
            // Only me entry. The destination is still created only if absent, and the family section is never written.
            if (!private || e.code != com.google.firebase.firestore.FirebaseFirestoreException.Code.PERMISSION_DENIED) throw e
            create(readOtherScope = false)
        }
    }

    /** The last record this phone created (collection, id, "Only me"), for Undo of AI actions. */
    data class Created(val collection: String, val id: String, val private: Boolean,
                       val expenseProof: String? = null, val expenseAttempt: String? = null)
    @Volatile var lastCreated: Created? = null

    /** One bounded category transaction. Return only committed routes, including after a Firestore retry.
     * Never fall back to a blind batch when the server cannot confirm the reviewed revision. */
    suspend fun commitReviewedCategories(familyId: String, uid: String, changes: List<Pair<Rec, Rec>>): Set<String> {
        require(changes.size in 1..Recategorize.CHECKED_BATCH)
        val keys = setOf("category", "subcategory", "categoryConfirmed", "updatedAt")
        require(changes.all { (row, fields) ->
            val id = row["id"] as? String
            id != null && id.isNotBlank() && '/' !in id && fields.keys == keys && fields["updatedAt"] is Long
        })
        require(changes.distinctBy { Ledger.instrumentRouteKey(it.first) }.size == changes.size)
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in again to review these changes." }
        check(SyncStatus.flow.value.online) { "Reconnect and try again." }
        val job = kotlinx.coroutines.currentCoroutineContext()[kotlinx.coroutines.Job]
        return firestore.runTransaction { tx ->
            check(job?.isActive != false) { "Review cancelled." }
            tx.checkFinanceScope(auth, account, familyId, personal = changes.all { Ledger.isPersonal(it.first) })
            val ready = changes.mapNotNull { (reviewed, fields) ->
                val personal = Ledger.isPersonal(reviewed)
                val ref = target(familyId, uid, "expenses", personal).document(Ledger.id(reviewed))
                val snapshot = tx.get(ref)
                val data = snapshot.data ?: return@mapNotNull null
                val current = SyncMath.documentRecord(snapshot.id, data, personal)
                if (!Recategorize.matchesReview(reviewed, current)) return@mapNotNull null
                guardRefundEdit("expenses", current, fields.keys)
                Triple(ref, fields, Ledger.instrumentRouteKey(current))
            }
            check(auth.currentUser === account && job?.isActive != false) { "Review interrupted. Check Finance." }
            ready.forEach { (ref, fields, _) -> tx.update(ref, fields) }
            ready.map { it.third }.toSet()
        }.await()
    }

    /**
     * Updates fields on many records in batches of 400 (for example moving transactions to another category).
     * Each record keeps its id, so nothing is copied or lost. "Only me" records are written to the person's own
     * copy. Returns how many records were updated. Firestore keeps the writes on the phone when offline and sends
     * them later, so this only returns once the server has them; callers should not wait on it to update the screen.
     */
    suspend fun setFieldsMany(familyId: String, uid: String, collection: String, changes: List<Pair<Rec, Map<String, Any?>>>): Int {
        changes.forEach { (record, fields) -> guardRefundEdit(collection, record, fields.keys) }
        var done = 0
        for (chunk in changes.filter { it.first["id"] is String && it.second.isNotEmpty() }.chunked(400)) {
            val batch = com.google.firebase.firestore.FirebaseFirestore.getInstance().batch()
            for ((r, fields) in chunk) {
                batch.update(target(familyId, uid, collection, r[PRIVATE_FLAG] == true).document(r["id"] as String), fields)
            }
            batch.commit().await()
            done += chunk.size
        }
        return done
    }

    /** Deletes many records for good in batches of 400 (resets; admins only). Returns how many were deleted. */
    suspend fun purgeMany(familyId: String, uid: String, collection: String, recs: List<Rec>): Int {
        var n = 0
        for (chunk in recs.chunked(400)) {
            val batch = com.google.firebase.firestore.FirebaseFirestore.getInstance().batch()
            for (r in chunk) {
                val id = r["id"] as? String ?: continue
                batch.delete(target(familyId, uid, collection, r[PRIVATE_FLAG] == true).document(id))
                n++
            }
            batch.commit().await()
        }
        return n
    }

    /** Makes a member a Family Admin, or takes it away (the Super Admin only). */
    suspend fun setMemberAdmin(familyId: String, memberUid: String, admin: Boolean) {
        familyRef(familyId).collection("members").document(memberUid).update("isAdmin", admin).await()
    }

    /** Saves a member's section access (only Family Admins may; the rules check it). */
    suspend fun setMemberAccess(familyId: String, memberUid: String, perms: Map<String, String>) {
        familyRef(familyId).collection("members").document(memberUid).update(Permissions.memberFields(perms)).await()
    }

    /** Changes fields on a member card (child flag, guardians); the rules decide who may. */
    suspend fun setMemberFields(familyId: String, memberUid: String, fields: Map<String, Any?>) {
        familyRef(familyId).collection("members").document(memberUid).update(fields).await()
    }

    /** ALZÉRA sharing: a copy of one of my personal records in a family ("<uid>_<recordId>"). */
    suspend fun putShared(familyId: String, sid: String, data: Map<String, Any?>) {
        col(familyId, "shared").document(sid).set(clean(data)).await()
    }

    suspend fun deleteShared(familyId: String, sid: String) {
        col(familyId, "shared").document(sid).delete().await()
    }

    /** A request that waits for a guardian or admin. */
    suspend fun addApproval(familyId: String, data: Map<String, Any?>) {
        val ref = col(familyId, "approvals").document()
        ref.set(data).await()
        PushHooks.announce(familyId, "approval", ref.id)
    }

    suspend fun updateApproval(familyId: String, id: String, fields: Map<String, Any?>) {
        col(familyId, "approvals").document(id).update(fields).await()
    }

    suspend fun decideApproval(
        familyId: String, uid: String, requestId: String, reviewedSignature: String,
        status: String, actorName: String, now: Long, assertScope: () -> Unit
    ) {
        val auth = FirebaseAuth.getInstance()
        val account = auth.currentUser
        fun checkAccount() {
            check(account != null && account.uid == uid && auth.currentUser === account) { "The signed-in account changed. Review this request again." }
            assertScope()
        }
        checkAccount()
        firestore.runTransaction { transaction ->
            ApprovalExecutionRules.decide(familyId, uid, requestId, reviewedSignature, status, actorName, now,
                read = { path ->
                    val snapshot = transaction.get(firestore.document(path.joinToString("/")))
                    check(!snapshot.metadata.isFromCache && !snapshot.metadata.hasPendingWrites()) { "This decision needs confirmed server records." }
                    snapshot.data
                },
                update = { path, fields -> transaction.update(firestore.document(path.joinToString("/")), fields) },
                assertScope = ::checkAccount)
        }.await()
        checkAccount()
    }

    /** Cloud outputs and `done` commit together. Phone-local actions first use
     * this as an authority preflight, then call again with localCompleted=true
     * only after their account-scoped local operation succeeded. No transaction
     * callback performs a notification or other non-repeatable side effect.
     */
    suspend fun executeApprovedAction(
        familyId: String, uid: String, requestId: String, reviewedSignature: String,
        now: Long, localCompleted: Boolean = false, assertScope: () -> Unit = {}
    ): FamilyApprovalExecution {
        require(ApprovalExecutionRules.validId(familyId) && ApprovalExecutionRules.validId(uid) && ApprovalExecutionRules.validId(requestId)) { "The request identity is invalid." }
        val auth = FirebaseAuth.getInstance()
        val account = auth.currentUser
        fun checkAccount() {
            check(account != null && account.uid == uid && auth.currentUser === account) { "The signed-in account changed. Review this action again." }
            assertScope()
        }
        checkAccount()
        val result = firestore.runTransaction { transaction ->
            ApprovalExecutionRules.execute(familyId, uid, requestId, reviewedSignature, now, localCompleted,
                read = { path ->
                    val snapshot = transaction.get(firestore.document(path.joinToString("/")))
                    check(!snapshot.metadata.isFromCache && !snapshot.metadata.hasPendingWrites()) { "This action needs confirmed server records." }
                    snapshot.data
                },
                create = { path, data -> transaction.set(firestore.document(path.joinToString("/")), data) },
                complete = { path -> transaction.update(firestore.document(path.joinToString("/")), mapOf("status" to "done")) },
                assertScope = ::checkAccount)
        }.await()
        checkAccount()
        return result
    }

    /** Writes a private record with a fixed id (for example one step-count record per day). */
    fun putPrivate(uid: String, collection: String, id: String, data: Map<String, Any?>) {
        if (uid.isBlank()) return
        privateCol(uid, collection).document(id).set(data, SetOptions.merge())
            .addOnFailureListener { Log.w("RecordRepository", "private write failed", it) }
    }

    /** Adds a private record without waiting for the server (works offline). */
    fun addPrivate(uid: String, collection: String, data: Map<String, Any?>) {
        if (uid.isBlank()) return
        privateCol(uid, collection).document().set(data)
            .addOnFailureListener { Log.w("RecordRepository", "private add failed", it) }
    }

    // ---------- older family-only helpers, still used by a few screens ----------

    suspend fun save(familyId: String, collection: String, id: String?, data: Map<String, Any?>) {
        val ref = if (id.isNullOrBlank()) col(familyId, collection).document()
        else col(familyId, collection).document(id)
        ref.set(clean(data), SetOptions.merge()).await()
    }

    suspend fun setField(familyId: String, collection: String, id: String, key: String, value: Any?) {
        col(familyId, collection).document(id).update(key, value).await()
    }

    suspend fun delete(familyId: String, collection: String, id: String) {
        col(familyId, collection).document(id).delete().await()
    }

    // ---------- the person's own profile ----------

    /** The signed-in person's own document (profile, ID numbers, layout). Only they can read it. */
    fun observeUserDoc(uid: String): Flow<Rec> = callbackFlow<Rec> {
        if (uid.isBlank()) {
            trySend(emptyMap())
            awaitClose { }
            return@callbackFlow
        }
        val reg = userRef(uid).addSnapshotListener { snap, e ->
            if (e != null) {
                Log.w("RecordRepository", "user doc listener failed", e)
                return@addSnapshotListener
            }
            trySend(snap?.data ?: emptyMap())
        }
        awaitClose { reg.remove() }
    }

    /** Saves profile fields. Returns at once; the change syncs in the background (also offline). */
    fun updateUserDoc(uid: String, data: Map<String, Any?>, onDone: ((Boolean) -> Unit)? = null) {
        if (uid.isBlank()) return
        userRef(uid).set(data, SetOptions.merge())
            .addOnSuccessListener { onDone?.invoke(true) }
            .addOnFailureListener {
                Log.w("RecordRepository", "user doc update failed", it)
                onDone?.invoke(false)
            }
    }

    /** A profile save succeeds only when the private edit and every active card change commit together. */
    suspend fun saveProfile(uid: String, opened: Rec, data: Rec, familyIds: List<String>, card: Rec) {
        val auth = FirebaseAuth.getInstance()
        val account = checkNotNull(auth.currentUser?.takeIf { it.uid == uid }) { "Sign in to update your profile." }
        val families = familyIds.filter { it.isNotBlank() }.distinct()
        val profileRef = userRef(uid)
        firestore.runTransaction { tx ->
            check(auth.currentUser === account) { "Account changed." }
            val current = checkNotNull(tx.get(profileRef).data) { "Profile unavailable." }
            ProfileSave.validate(opened, current, data.keys, card.keys, families)
            val memberships = if (card.isEmpty()) emptyList() else families.map { familyRef(it).collection("members").document(uid) }
            val active = memberships.filter { tx.get(it).getString("status") == "ACTIVE" }
            check(auth.currentUser === account) { "Account changed." }
            tx.update(profileRef, data)
            active.forEach { tx.update(it, card) }
        }.await()
    }

    suspend fun familyInfos(ids: List<String>): List<FamilyInfo> {
        val out = ArrayList<FamilyInfo>()
        for (id in ids.distinct()) {
            if (id.isBlank()) continue
            try {
                val d = familyRef(id).get().await()
                out.add(FamilyInfo(id, d.getString("name") ?: "Family", d.getString("ownerUid").orEmpty()))
            } catch (e: Exception) {
                out.add(FamilyInfo(id, "Family (waiting for approval)", ""))
            }
        }
        return out
    }

    suspend fun leaveFamily(uid: String, familyId: String, remaining: List<String>, newActive: String) {
        kotlinx.coroutines.currentCoroutineContext().ensureActive()
        val account = CallSessions.currentAccount()?.takeIf { it.uid == uid }
            ?: throw kotlinx.coroutines.CancellationException("The family selection account changed.")
        // Leaving another family must not stop a call in the unchanged active family.
        val retainedFamily = if (familyId != newActive) CallSessions.capture(account, newActive) else null
        val pending = if (retainedFamily == null) {
            CallSessions.invalidateFamily(account)
                ?: throw kotlinx.coroutines.CancellationException("The family selection account changed.")
        } else null
        fun checkSelection() {
            if (!CallSessions.isCurrentAccount(account) ||
                (retainedFamily != null && CallSessions.capture(account, newActive) !== retainedFamily)
            ) throw kotlinx.coroutines.CancellationException("The family selection changed.")
            pending?.requireCurrent()
        }
        var membershipRemoved = false
        try {
            checkSelection()
            try {
                familyRef(familyId).collection("members").document(uid).delete().await()
                membershipRemoved = true
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("RecordRepository", "could not remove member card", e)
            }
            kotlinx.coroutines.currentCoroutineContext().ensureActive()
            checkSelection()
            userRef(uid).set(mapOf("familyIds" to remaining, "activeFamilyId" to newActive), SetOptions.merge()).await()
            kotlinx.coroutines.currentCoroutineContext().ensureActive()
            if (!CallSessions.isCurrentAccount(account)) throw kotlinx.coroutines.CancellationException("The family selection account changed.")
        } catch (error: Throwable) {
            // A deleted membership must never be revived just because updating the profile then failed.
            if (!membershipRemoved && pending != null) CallSessions.restoreFamily(pending)
            throw error
        }
    }

    // ---------- membership ----------

    /** Emits the signed-in user's membership status (ACTIVE, PENDING_APPROVAL, or NONE if no record). */
    fun observeMyStatus(familyId: String, uid: String): Flow<String> = callbackFlow<String> {
        if (familyId.isBlank()) {
            trySend("NONE")
            awaitClose { }
            return@callbackFlow
        }
        val reg = familyRef(familyId).collection("members").document(uid)
            .addSnapshotListener { snap, e ->
                if (e != null) {
                    Log.w("RecordRepository", "member status listener failed", e)
                    trySend("NONE")
                    return@addSnapshotListener
                }
                trySend(if (snap != null && snap.exists()) (snap.getString("status") ?: "ACTIVE") else "NONE")
            }
        awaitClose { reg.remove() }
    }

    suspend fun approveMember(familyId: String, uid: String) {
        familyRef(familyId).collection("members").document(uid)
            .update(mapOf("status" to "ACTIVE", "canEditFinance" to true))
            .await()
    }

    suspend fun removeMember(familyId: String, uid: String) {
        familyRef(familyId).collection("members").document(uid).delete().await()
    }

    suspend fun updateBudget(familyId: String, monthly: Double) {
        familyRef(familyId).update(mapOf("monthlyBudget" to monthly, "yearlyBudget" to monthly * 12)).await()
    }
}
