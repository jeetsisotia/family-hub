package com.familyhub.app.data.remote

/**
 * Recently deleted for a person's own "Only me" entries. A deleted entry leaves its section and waits as a copy in
 * users/{uid}/deleted, which only its owner can read. No screen, reminder, total or web page has to skip it, because it is not
 * among the entries any more. Pure Kotlin: tested by PrivateBinTest.
 */
object PrivateBin {
    const val COLLECTION = "deleted"
    const val DAYS = 30
    private const val DAY = 86_400_000L
    private val COLLECTIONS = setOf("items", "events", "expenses", "tasks", "trips")

    /** One waiting entry; [record] is exactly what was stored, without its id. */
    data class Entry(val key: String, val collection: String, val id: String, val deletedAt: Long, val record: Map<String, Any?>) {
        fun daysLeft(now: Long): Int = (((deletedAt + DAYS * DAY - now) + DAY - 1) / DAY).toInt().coerceIn(0, DAYS)
    }

    fun key(collection: String, id: String) = collection + "__" + id

    /** Some entries are really deleted at once, as their pages say: the symptom and mood diary, and periods. */
    fun keeps(record: Map<String, Any?>): Boolean =
        record["type"] != "period" && !(record["type"] == "health" && (record["category"] as? String)?.trim() == "Diary")

    fun wrap(collection: String, id: String, record: Map<String, Any?>, now: Long): Map<String, Any?> {
        require(collection in COLLECTIONS && id.isNotBlank()) { "Not an entry" }
        return mapOf("collection" to collection, "id" to id, "deletedAt" to now, "record" to record.filterKeys { it != "id" && it != "_private" })
    }

    /** Null when it is not a waiting entry this app can put back. */
    fun read(key: String, data: Map<String, Any?>?): Entry? {
        val collection = data?.get("collection") as? String ?: return null
        val id = data["id"] as? String ?: return null
        val at = (data["deletedAt"] as? Number)?.toLong() ?: return null
        @Suppress("UNCHECKED_CAST") val record = data["record"] as? Map<String, Any?> ?: return null
        return Entry(key, collection, id, at, record).takeIf { collection in COLLECTIONS && id.isNotBlank() && key == key(collection, id) }
    }

    /** Entries deleted before this moment are removed for good. */
    fun cutoff(now: Long): Long = now - DAYS * DAY
}
