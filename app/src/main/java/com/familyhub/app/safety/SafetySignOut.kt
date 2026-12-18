package com.familyhub.app.safety

import android.content.Context

/** Sign-out for the safety data: keep the account's private cloud copy current, then clear this phone so the next account starts empty. */
object SafetySignOut {
    suspend fun run(ctx: Context, uid: String?) {
        try {
            // Bounded wait: a bad connection must never block sign-out. An untouched phone never overwrites the cloud copy.
            if (uid != null && SafetyStore.hasLocalEdits(ctx)) kotlinx.coroutines.withTimeoutOrNull(3000) { SafetyStore.saveToCloud(ctx, uid) }
        } catch (_: Exception) { }
        SafetyStore.clearForSignOut(ctx)
    }
}
