package com.familyhub.app.core.ai

import android.content.Context
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

/** Test adapter for the production AiSession API, including distinct A -> B -> A generations. */
object AiSession {
    data class Lease(val uid: String, val generation: Long)
    @Volatile private var active = Lease("", 0)

    @Synchronized fun enter(uid: String) { active = Lease(uid, active.generation + 1) }
    fun lease(): Lease = active.takeIf { it.uid.isNotBlank() } ?: error("Sign in first")
    fun requireActive(lease: Lease) { check(active == lease && lease.uid.isNotBlank()) { "The signed-in account changed" } }
}

/** In-memory vault adapter records which owner the production connector tries to write. */
object KeyVault {
    private val values = ConcurrentHashMap<String, String>()
    val saves = CopyOnWriteArrayList<String>()
    fun reset() { values.clear(); saves.clear() }
    fun seed(slot: String, value: String) { values[slot] = value }
    fun value(slot: String): String? = values[slot]
    @Suppress("UNUSED_PARAMETER") fun load(ctx: Context, slot: String): String? = values[slot]
    @Suppress("UNUSED_PARAMETER") fun save(ctx: Context, slot: String, value: String) { values[slot] = value; saves += slot }
    @Suppress("UNUSED_PARAMETER") fun clear(ctx: Context, slot: String) { values.remove(slot) }
}
