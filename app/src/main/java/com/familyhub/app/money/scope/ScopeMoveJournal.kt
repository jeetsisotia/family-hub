package com.familyhub.app.money.scope

import android.content.Context
import com.familyhub.app.core.ai.KeyVault
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser

/**
 * Android-only encrypted journal adapter. KeyVault uses Android Keystore authenticated
 * encryption, per-slot AAD and durable SharedPreferences commits; its preferences are
 * excluded by the current allowlist-only backup and device transfer rules.
 *
 * Call from Dispatchers.IO. The caller passes the exact captured auth-user instance and
 * must revalidate it again before any Firestore transaction or proof-gated completion.
 * No automatic clear, sync, telemetry, user-visible payload or auth listener deletes
 * pending metadata.
 */
internal object ScopeMoveJournal {
    private const val NAMESPACE = "money_scope_pending_v1"
    private val recovery = ScopeMoveJournalCore.CompletionRecovery()

    private fun core(context: Context, auth: FirebaseAuth): ScopeMoveJournalCore =
        ScopeMoveJournalCore(
            ScopeMoveJournalCore.Auth {
                auth.currentUser?.let { ScopeMoveJournalCore.Session(it.uid, it) }
            },
            object : ScopeMoveJournalCore.Storage {
                override fun load(uid: String): String? = KeyVault.loadBlob(context, NAMESPACE, uid)
                override fun saveDurable(uid: String, value: String): Boolean =
                    KeyVault.saveBlobDurable(context, NAMESPACE, uid, value)
            },
            recovery
        )

    // One process-wide lock prevents competing read-modify-write cycles even if callers
    // pass different Context objects. It does not replace server transaction conflict checks.
    @Synchronized
    fun prepare(context: Context, auth: FirebaseAuth, expected: FirebaseUser, op: ScopePendingOperation): String =
        core(context.applicationContext, auth).prepare(ScopeMoveJournalCore.Session(expected.uid, expected), op)

    @Synchronized
    fun pending(context: Context, auth: FirebaseAuth, expected: FirebaseUser): List<ScopePendingOperation> =
        core(context.applicationContext, auth).pending(ScopeMoveJournalCore.Session(expected.uid, expected))

    @Synchronized
    fun completeVerified(
        context: Context,
        auth: FirebaseAuth,
        expected: FirebaseUser,
        proof: ScopeMovePlan.VerifiedCommit,
        current: () -> ScopeSnapshot.SelectionContext
    ) = core(context.applicationContext, auth).completeVerified(
        ScopeMoveJournalCore.Session(expected.uid, expected), proof, ScopeMoveJournalCore.CurrentSelection { current() }
    )
}
