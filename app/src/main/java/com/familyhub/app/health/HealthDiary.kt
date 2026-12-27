package com.familyhub.app.health

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * The person's own diary of symptoms and mood (pure Kotlin). It keeps what was written and counts days. It never judges, explains, warns
 * or advises.
 *
 * An entry is a "health" record on purpose, not a new type: every installed version and the browser already keep that type private by
 * default, away from the assistant and the family timeline, and in the backup and the reset of the own health records. Three things keep an
 * entry closer than other health records:
 * - only "Only me" records are read here, and only such records are written;
 * - the person is named by account and not by name, so a summary for a doctor made by an older version leaves it out;
 * - it has its own date field, so no version shows it as something that is due.
 */
object HealthDiary {
    const val CATEGORY = "Diary"
    const val AT = "diaryAtMillis"
    const val MOOD = "diaryMood"
    const val SYMPTOMS = "diarySymptoms"

    val MOODS = listOf("Very good", "Good", "Okay", "Low", "Very low")
    val COMMON = listOf("Headache", "Tired", "Fever", "Cough", "Sore throat", "Stomach ache", "Nausea", "Back pain", "Joint pain", "Dizzy", "Poor sleep", "Rash")
    val STRENGTHS = listOf("Mild", "Medium", "Strong")
    const val MAX_SYMPTOMS = 12
    const val MAX_NOTES = 2000

    /** [strength] is "" when it was not said. */
    data class Symptom(val name: String, val strength: String = "") {
        val text: String get() = if (strength.isEmpty()) name else "$name ($strength)"
    }

    data class Entry(val id: String, val at: Long, val mood: String, val symptoms: List<Symptom>, val notes: String) {
        /** One line in the person's own words. */
        val text: String get() = (listOf(if (mood.isEmpty()) "" else "Mood: $mood") + symptoms.map { it.text }).filter { it.isNotEmpty() }.joinToString(", ").ifEmpty { "Note" }
    }

    fun isDiary(r: Map<String, Any?>): Boolean = r["type"] == "health" && (r["category"] as? String)?.trim() == CATEGORY

    /** The signed-in person's entries, newest first. A record that was shared in some other way is not read as part of the diary. */
    fun entries(records: Collection<Map<String, Any?>>): List<Entry> = records.mapNotNull { r ->
        if (!isDiary(r) || r["_private"] != true || r["isDeleted"] == true) return@mapNotNull null
        val at = (r[AT] as? Number)?.toLong() ?: return@mapNotNull null
        val symptoms = (r[SYMPTOMS] as? List<*>).orEmpty().mapNotNull { (it as? String)?.let(::decode) }.distinctBy { it.name.lowercase() }
        Entry(r["id"] as? String ?: "", at, (r[MOOD] as? String).orEmpty().trim(), symptoms, (r["notes"] as? String).orEmpty().trim())
    }.sortedByDescending { it.at }

    /** A symptom in the person's own words, on one line. */
    fun clean(name: String): String = name.replace(Regex("[\\s|]+"), " ").trim().take(40).trim()

    /** Adds a typed symptom once, whatever the capitals. */
    fun add(list: List<Symptom>, typed: String): List<Symptom> {
        val name = clean(typed)
        if (name.isEmpty() || list.size >= MAX_SYMPTOMS || list.any { it.name.equals(name, true) }) return list
        return list + Symptom(COMMON.firstOrNull { it.equals(name, true) } ?: name)
    }

    /** What to correct before saving, or null. */
    fun problem(entry: Entry, now: Long): String? = when {
        entry.mood.isEmpty() && entry.symptoms.isEmpty() && entry.notes.isBlank() -> "Choose a mood or a symptom, or write a note"
        entry.at > now -> "The time is in the future"
        entry.notes.length > MAX_NOTES -> "The note is too long. At most $MAX_NOTES characters."
        else -> null
    }

    /** The whole record. Every field is written, so an edit also clears what was taken out. */
    fun fields(entry: Entry, uid: String): Map<String, Any?> = mapOf(
        "type" to "health", "category" to CATEGORY, "title" to entry.text, "memberUid" to uid,
        AT to entry.at, MOOD to entry.mood, SYMPTOMS to entry.symptoms.map { "${it.name}|${it.strength}" }, "notes" to entry.notes.trim(),
    )

    private fun decode(s: String): Symptom? = clean(s.substringBefore('|')).takeIf { it.isNotEmpty() }?.let { Symptom(it, s.substringAfter('|', "").trim().takeIf { x -> x in STRENGTHS }.orEmpty()) }

    /** On how many of the last [days] days each thing was written, most days first. Days without an entry say nothing, so they are not counted as well. */
    data class Counts(val daysWithEntry: Int, val symptoms: List<Pair<String, Int>>, val moods: List<Pair<String, Int>>)

    fun counts(entries: List<Entry>, today: LocalDate, zone: ZoneId, days: Int = 30): Counts {
        val dated = entries.map { Instant.ofEpochMilli(it.at).atZone(zone).toLocalDate() to it }.filter { (d, _) -> !d.isAfter(today) && d.isAfter(today.minusDays(days.toLong())) }
        fun count(names: (Entry) -> List<String>) = dated.flatMap { (d, e) -> names(e).map { it to d } }.groupBy { it.first.lowercase() }.values
            .map { group -> group.first().first to group.map { it.second }.distinct().size }.sortedWith(compareByDescending<Pair<String, Int>> { it.second }.thenBy { it.first.lowercase() })
        val moods = count { listOf(it.mood).filter { m -> m.isNotEmpty() } }.sortedBy { (m, _) -> MOODS.indexOf(m).let { if (it < 0) MOODS.size else it } }
        return Counts(dated.map { it.first }.distinct().size, count { e -> e.symptoms.map { it.name } }, moods)
    }
}
