package com.familyhub.app.data.remote

/** Offline, sync and conflict rules. Pure, unit-tested in tools/sync-test. */
object SyncMath {
    /** The snapshot path supplies the ID and scope, even for legacy documents. */
    fun documentRecord(id: String, data: Map<String, Any?>?, private: Boolean): Map<String, Any?> =
        data.orEmpty().toMutableMap().apply {
            put("id", id)
            if (private) put(PRIVATE_FLAG, true) else remove(PRIVATE_FLAG)
        }

    /** Fields that change on every save and say nothing about what the person edited. */
    private val META = setOf("id", PRIVATE_FLAG, "updatedAt", "updatedByUid", "updatedByName", "createdAt", "createdByUid", "createdByName")

    private val SCOPE_META = setOf("scopeSchema", "scopeKind", "scopeFamilyId", "scopeRevision", "scopeLineageId", "scopePersonalUid",
        "scopeMoveId", "scopeMovedFromKind", "scopeMovedFromFamilyId", "scopeMovedToKind", "scopeMovedToFamilyId", "scopeMovedAt")
    private fun isScopeMeta(key: String): Boolean = key.startsWith("_scope") || key.substringBefore('.') in SCOPE_META

    private fun ms(v: Any?): Long = when (v) {
        is Number -> v.toLong()
        is java.util.Date -> v.time
        // A Firestore Timestamp (read without depending on Firebase, so this stays testable on its own).
        else -> runCatching { (v?.javaClass?.getMethod("toDate")?.invoke(v) as? java.util.Date)?.time }.getOrNull() ?: 0L
    }

    /** Equal by value: a whole number stored as Long (100) and returned by a form as Double (100.0) is the same amount. */
    internal fun same(a: Any?, b: Any?): Boolean =
        if (a is Number && b is Number) a.toDouble() == b.toDouble() else a == b

    /** Field names whose values differ between two versions of a record (metadata ignored). */
    fun changedFields(a: Map<String, Any?>, b: Map<String, Any?>): List<String> =
        (a.keys + b.keys).filter { it !in META && !isScopeMeta(it) && !same(a[it], b[it]) }.distinct().sorted()

    /**
     * While a form was open, did someone else save this record? Then saving would overwrite their change.
     * [opened] is the record as the form started, [live] is the record now.
     */
    fun conflict(opened: Map<String, Any?>, live: Map<String, Any?>?, myUid: String): List<String> {
        if (live == null) return emptyList()
        if (ms(live["updatedAt"]) <= ms(opened["updatedAt"])) return emptyList()
        val by = live["updatedByUid"] as? String
        if (by != null && by == myUid) return emptyList()
        return changedFields(opened, live)
    }

    /** The other person's change kept, then the fields this person edited in the form put on top. */
    fun merge(opened: Map<String, Any?>, mine: Map<String, Any?>, live: Map<String, Any?>): Map<String, Any?> {
        val out = HashMap(live.filterKeys { !isScopeMeta(it) })
        for (k in mine.keys) if (!isScopeMeta(k) && !same(opened[k], mine[k])) out[k] = mine[k]
        // A field I cleared stays cleared, unless the other person changed it meanwhile (then theirs is kept).
        for (k in opened.keys) if (k !in mine && k !in META && !isScopeMeta(k) && same(live[k], opened[k])) out.remove(k)
        return out
    }

    enum class Level { SAVED, SYNCING, OFFLINE_PENDING, OFFLINE }

    fun level(online: Boolean, pending: Int): Level = when {
        !online && pending > 0 -> Level.OFFLINE_PENDING
        !online -> Level.OFFLINE
        pending > 0 -> Level.SYNCING
        else -> Level.SAVED
    }

    fun text(online: Boolean, pending: Int): String = when (level(online, pending)) {
        Level.OFFLINE_PENDING -> "Offline · $pending ${if (pending == 1) "change" else "changes"} will sync when you're back online"
        Level.OFFLINE -> "Offline · showing what's saved on this phone"
        Level.SYNCING -> "Syncing $pending ${if (pending == 1) "change" else "changes"}…"
        Level.SAVED -> "All changes saved"
    }

    /** After a restore: which restored entries the server does not have (collection to ids). */
    fun missingAfterRestore(restored: Map<String, Set<String>>, onServer: Map<String, Set<String>>): Map<String, Set<String>> =
        restored.mapValues { (c, ids) -> ids - onServer[c].orEmpty() }.filterValues { it.isNotEmpty() }
}

/**
 * How AI conversations are merged between this device and the account's cloud copy (users/{uid}/aiChats/{id}),
 * so the same conversation can be continued on Android and on the web. Pure logic, unit tested (tools/sync-test, ChatSyncMath in SyncMath.kt).
 *
 * Each conversation has a stable id and an updatedAt time (ms). A deleted conversation leaves a tombstone
 * (deleted = true, with the time it was deleted) so the other devices remove it too.
 */
object ChatSyncMath {
    data class Stamp(val id: String, val updatedAt: Long, val deleted: Boolean = false)

    data class Plan(
        /** Take the cloud copy (newer, or only in the cloud). */
        val takeRemote: List<String>,
        /** Send this device's copy (newer, or not in the cloud yet). */
        val push: List<String>,
        /** Remove here: deleted on another device after this copy last changed. */
        val dropLocal: List<String>
    )

    fun plan(local: List<Stamp>, remote: List<Stamp>): Plan {
        val r = remote.associateBy { it.id }
        val l = local.associateBy { it.id }
        val take = ArrayList<String>(); val push = ArrayList<String>(); val drop = ArrayList<String>()
        for (x in local) {
            val c = r[x.id]
            when {
                c == null -> if (!x.deleted) push.add(x.id)
                c.deleted && c.updatedAt >= x.updatedAt -> drop.add(x.id)
                c.updatedAt > x.updatedAt -> take.add(x.id)
                x.updatedAt > c.updatedAt -> push.add(x.id)
            }
        }
        for (c in remote) if (c.id !in l && !c.deleted) take.add(c.id)
        return Plan(take, push, drop)
    }

    /**
     * Messages of two copies of one conversation that were both changed (for example one offline). The newer copy
     * wins; messages only in the older copy are kept, added after the newer copy's messages, so nothing is lost.
     * Messages are compared by a key (who + text). Returns the indices of [older] to append.
     */
    fun extraFromOlder(newer: List<String>, older: List<String>): List<Int> {
        val left = HashMap<String, Int>()
        newer.forEach { left[it] = (left[it] ?: 0) + 1 }
        val out = ArrayList<Int>()
        older.forEachIndexed { i, k ->
            val n = left[k] ?: 0
            if (n > 0) left[k] = n - 1 else out.add(i)
        }
        return out
    }

    /**
     * How many of [extraFromOlder]'s indices are the older copy's opening messages (0, 1, 2, …). Those are earlier
     * messages that the newer copy no longer carries (a synced copy keeps only the latest part of a long
     * conversation), so they go before the newer copy's messages, not after, keeping the conversation in order.
     */
    fun leadingRun(extra: List<Int>): Int {
        var n = 0
        while (n < extra.size && extra[n] == n) n++
        return n
    }

    /** Keeps the newest messages so one conversation stays well under Firestore's 1 MiB document limit. */
    fun trimToBytes(sizes: List<Int>, maxBytes: Int = 700_000): Int {
        var total = 0
        for (i in sizes.indices.reversed()) {
            total += sizes[i]
            if (total > maxBytes) return i + 1
        }
        return 0
    }
}

