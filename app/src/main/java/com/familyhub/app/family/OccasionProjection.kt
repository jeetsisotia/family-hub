package com.familyhub.app.family

import java.util.Locale

/** Read-only calendar projections of birthday records already authorized for this view. */
object OccasionProjection {
    fun fromItems(items: List<Map<String, Any?>>): List<Map<String, Any?>> = items.mapNotNull { item ->
        if (item["type"] != "birthday" || item["isDeleted"] == true) return@mapNotNull null
        val date = (item["dateMillis"] as? Number)?.toLong()
            ?: (item["dobMillis"] as? Number)?.toLong() ?: return@mapNotNull null
        val title = (item["title"] as? String).orEmpty().trim()
            .ifBlank { (item["name"] as? String).orEmpty().trim() }
        if (title.isBlank()) return@mapNotNull null
        val category = when ((item["category"] as? String).orEmpty().trim().lowercase(Locale.ROOT)) {
            "", "birthday" -> "Birthday"
            "anniversary" -> "Anniversary"
            else -> "Other"
        }
        val recurrence = when ((item["repeat"] as? String).orEmpty().trim().uppercase(Locale.ROOT)) {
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

    data class CalendarOccasion(
        val title: String,
        val category: String,
        val startTimeMillis: Long,
        val recurrence: String,
        val isPrivate: Boolean
    )

    /** Calendar entries shown in Birthdays without copying events into birthday records. */
    fun fromCalendar(events: List<Map<String, Any?>>): List<CalendarOccasion> = events.mapNotNull { event ->
        if (event["isDeleted"] == true) return@mapNotNull null
        val category = when ((event["category"] as? String).orEmpty().trim().lowercase(Locale.ROOT)) {
            "birthday" -> "Birthday"
            "anniversary" -> "Anniversary"
            else -> return@mapNotNull null
        }
        val title = (event["title"] as? String).orEmpty().trim()
        if (title.isBlank()) return@mapNotNull null
        val start = (event["startTimeMillis"] as? Number)?.toLong() ?: return@mapNotNull null
        CalendarOccasion(title, category, start, (event["recurrence"] as? String).orEmpty(), event["_private"] == true)
    }
}
