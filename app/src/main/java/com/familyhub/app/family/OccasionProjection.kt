package com.familyhub.app.family

/** Read-only calendar projections of birthday records already authorized for this view. */
object OccasionProjection {
    fun fromItems(items: List<Map<String, Any?>>): List<Map<String, Any?>> = items.mapNotNull { item ->
        if (item["type"] != "birthday" || item["isDeleted"] == true) return@mapNotNull null
        val date = (item["dateMillis"] as? Number)?.toLong()
            ?: (item["dobMillis"] as? Number)?.toLong() ?: return@mapNotNull null
        val title = (item["title"] as? String).orEmpty().trim()
            .ifBlank { (item["name"] as? String).orEmpty().trim() }
        if (title.isBlank()) return@mapNotNull null
        val category = when ((item["category"] as? String).orEmpty().trim().lowercase(java.util.Locale.ROOT)) {
            "", "birthday" -> "Birthday"
            "anniversary" -> "Anniversary"
            else -> "Other"
        }
        val recurrence = when ((item["repeat"] as? String).orEmpty().trim().uppercase(java.util.Locale.ROOT)) {
            "", "YEARLY" -> "YEARLY" // Historical records default to annual occasions.
            else -> "NONE"
        }
        mapOf(
            "title" to title,
            "ownerName" to title,
            "startTimeMillis" to date,
            "category" to category,
            "recurrence" to recurrence,
            "sourceRecordId" to (item["id"] as? String).orEmpty(),
            "_private" to (item["_private"] == true)
        )
    }
}
