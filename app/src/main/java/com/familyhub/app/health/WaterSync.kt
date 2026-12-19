package com.familyhub.app.health

/** Pure merge for private manual water logs. Sensor uploads never set water. */
object WaterSync {
    data class Change(val id: String, val uid: String, val day: String, val delta: Int, val at: Long)
    data class Result(val water: Int, val operations: Map<String, Long>)

    private val operationId = Regex("[A-Za-z0-9_-]{8,100}")
    private val dayKey = Regex("[0-9]{8}")

    /** A queue item remains bound to the account and date at the time of the tap. */
    fun forDay(changes: List<Change>, uid: String, day: String): List<Change> =
        if (uid.isBlank() || !dayKey.matches(day)) emptyList()
        else changes.filter {
            it.uid == uid && it.day == day && operationId.matches(it.id) && it.delta in -30..30 && it.delta != 0
        }.distinctBy { it.id }.sortedWith(compareBy({ it.at }, { it.id }))   // same instant: by operation id, so the result never depends on arrival order (WT-1)

    /**
     * Merge against the latest server value in a transaction. The operation map
     * is shared with the web client, so a retried write never adds a glass twice.
     * Keep every operation in the current batch even if an unusually long
     * offline queue exceeds the normal 500-operation history window.
     */
    fun merge(uid: String, day: String, water: Int?, operations: Map<String, Long>, changes: List<Change>): Result {
        var count = (water ?: 0).coerceIn(0, 30)
        val applied = operations.filterKeys { operationId.matches(it) }.toMutableMap()
        val pending = forDay(changes, uid, day)
        for (change in pending) {
            if (applied.containsKey(change.id)) continue
            count = (count + change.delta).coerceIn(0, 30)
            applied[change.id] = change.at
        }
        val pendingIds = pending.map { it.id }.toSet()
        val pinned = applied.filterKeys { it in pendingIds }
        val recent = applied.filterKeys { it !in pendingIds }.entries.sortedBy { it.value }
            .takeLast(maxOf(0, 500 - pinned.size)).associate { it.key to it.value }
        return Result(count, recent + pinned)
    }

    /** Keep a newer listener snapshot, but hydrate old days with no live listener. */
    fun afterAcknowledgement(cached: Result, acknowledged: Result, changes: List<Change>): Result =
        if (changes.all { cached.operations.containsKey(it.id) }) cached else acknowledged
}
