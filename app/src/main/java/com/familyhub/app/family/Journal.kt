package com.familyhub.app.family

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * The person's own journal (pure Kotlin, tested by JournalTest). An entry is a "note" record on purpose, not a new type: every installed
 * version and the browser already keep notes away from the assistant and the family timeline, and in the backup. Only "Only me" records are
 * read here, and only such records are written. Nothing is judged or worked out from what is written.
 */
object Journal {
    const val CATEGORY = "Journal"
    const val AT = "journalAtMillis"
    const val MOOD = "journalMood"
    val MOODS = listOf("Very good", "Good", "Okay", "Low", "Very low")
    const val MAX_TEXT = 10_000

    data class Entry(val id: String, val at: Long, val mood: String, val text: String)

    fun isJournal(r: Map<String, Any?>): Boolean = r["type"] == "note" && (r["category"] as? String)?.trim() == CATEGORY && r["_private"] == true

    /** Newest first. An entry without a readable time takes the time it was made, so it is never left out. */
    fun entries(records: Collection<Map<String, Any?>>): List<Entry> = records.filter { isJournal(it) && it["isDeleted"] != true }.map { r ->
        Entry(r["id"] as? String ?: "", (r[AT] as? Number ?: r["createdAt"] as? Number)?.toLong() ?: 0L, (r[MOOD] as? String).orEmpty().trim(), (r["notes"] as? String).orEmpty())
    }.sortedByDescending { it.at }

    /** What to correct before saving, or null. */
    fun problem(e: Entry, now: Long): String? = when {
        e.text.isBlank() && e.mood.isEmpty() -> "Write something or choose a mood"
        e.at > now -> "The time is in the future"
        e.text.length > MAX_TEXT -> "This is too long. At most $MAX_TEXT characters."
        else -> null
    }

    /** The whole record. Every field is written, so an edit also clears what was taken out. */
    fun fields(e: Entry, zone: ZoneId): Map<String, Any?> = mapOf("type" to "note", "category" to CATEGORY, "title" to "${Instant.ofEpochMilli(e.at).atZone(zone).toLocalDate()}: ${start(e)}", AT to e.at, MOOD to e.mood, "notes" to e.text.trim(), "visibility" to "Only me")

    /** The first words. In the title of the record, for older versions and the browser, the day stands before them, so two days are never taken for duplicates. */
    fun start(e: Entry): String = (e.text.lineSequence().map { it.trim() }.firstOrNull { it.isNotEmpty() } ?: "Mood: ${e.mood}").let { if (it.length <= 60) it else it.take(59).trimEnd() + "…" }

    fun search(entries: List<Entry>, typed: String): List<Entry> {
        val words = typed.trim().lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
        return entries.filter { e -> val t = (e.text + " " + e.mood).lowercase(); words.all { it in t } }
    }

    /** What was written on this day in earlier years, the latest year first. */
    fun onThisDay(entries: List<Entry>, today: LocalDate, zone: ZoneId): List<Pair<Int, Entry>> = entries.mapNotNull { e ->
        val d = Instant.ofEpochMilli(e.at).atZone(zone).toLocalDate()
        if (e.at > 0 && d.year < today.year && d.monthValue == today.monthValue && d.dayOfMonth == today.dayOfMonth) (today.year - d.year) to e else null
    }.sortedBy { it.first }
}
