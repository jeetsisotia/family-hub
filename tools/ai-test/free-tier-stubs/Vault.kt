package com.familyhub.app.core.ai

import android.content.Context
import java.util.concurrent.ConcurrentHashMap

/** Synthetic local vault, not real credentials. The actual ProviderKeys and AiSession are compiled. */
object KeyVault {
    private val values = ConcurrentHashMap<Pair<String, String>, String>()
    var durableWritesSucceed = true
    var durableWritesThrow = false
    fun reset() { values.clear(); durableWritesSucceed = true; durableWritesThrow = false }
    @Suppress("UNUSED_PARAMETER")
    fun saveBlob(ctx: Context, namespace: String, uid: String, value: String) { values[namespace to uid] = value }
    fun saveBlobDurable(ctx: Context, namespace: String, uid: String, value: String): Boolean {
        check(!durableWritesThrow) { "Synthetic storage failure" }
        if (!durableWritesSucceed) return false
        saveBlob(ctx, namespace, uid, value)
        return true
    }
    @Suppress("UNUSED_PARAMETER")
    fun loadBlob(ctx: Context, namespace: String, uid: String): String? = values[namespace to uid]
    @Suppress("UNUSED_PARAMETER")
    fun clearBlob(ctx: Context, namespace: String, uid: String) { values.remove(namespace to uid) }
    fun clearBlobDurable(ctx: Context, namespace: String, uid: String): Boolean {
        check(!durableWritesThrow) { "Synthetic storage failure" }
        if (!durableWritesSucceed) return false
        clearBlob(ctx, namespace, uid)
        return true
    }
}

/** The suite tests eligibility rather than the independently tested daily/minute meter. */
object AiLimiter {
    @Suppress("UNUSED_PARAMETER") fun tryAcquire(now: Long): String? = null
    @Suppress("UNUSED_PARAMETER") fun usageLimit(today: Int, month: Int, dailyLimit: Int, monthlyLimit: Int): String? = null
}
