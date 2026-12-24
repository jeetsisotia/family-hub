package com.familyhub.app.health.capture

import com.familyhub.app.health.labs.LabRecords
import java.time.DateTimeException
import java.time.LocalDate
import java.time.ZoneId

/**
 * One value read from a photo or PDF of a report, waiting for a person to check it (pure Kotlin: no camera, reader, network or storage).
 *
 * [source] is the text on the report the value was read from, always shown beside it. [value] is empty when nothing certain was read;
 * [options] then holds what it might be, for the person to choose from. A value is confirmed one at a time and only as it was shown.
 */
data class CapturedField(
    val key: String,
    val label: String,
    val value: String,
    val source: String,
    val options: List<String> = emptyList(),
    val confirmed: Boolean = false,
    val typed: Boolean = false,
) {
    /** The person still has something to do here. An empty field needs a decision too: a missing range is not the same as no range. */
    val open: Boolean get() = !confirmed
}

/**
 * One lab result read from a report. Nothing here can be saved until a person has said whose report it is and has confirmed every
 * field; [record] returns null until then. There is deliberately no way to confirm everything at once.
 *
 * The text read from the report stays in this draft. It is not written to the record, which holds only the confirmed values.
 */
data class CapturedLabResult(
    /** Made once when the report was read, and used as the record's id: a repeated save writes the same record, never a second one. */
    val id: String,
    /** The name printed on the report, "" when none was read. */
    val nameOnReport: String,
    val fields: List<CapturedField>,
    val person: String? = null,
    val nameAccepted: Boolean = false,
) {
    fun field(key: String): CapturedField? = fields.firstOrNull { it.key == key }

    private fun change(key: String, f: (CapturedField) -> CapturedField) = copy(fields = fields.map { if (it.key == key) f(it) else it })

    /** The person corrected, chose or cleared a value. It still has to be confirmed. */
    fun edit(key: String, value: String) = change(key) {
        if (it.value == value.trim()) it else it.copy(value = value.trim(), confirmed = false, typed = true)
    }

    /** Confirms the value that was on the screen. When the draft holds another one by now, nothing is confirmed. */
    fun confirm(key: String, shown: String) = change(key) { if (it.value == shown) it.copy(confirmed = true) else it }

    /** Whose report this is, as the person chose it. A name that differs from the report has to be accepted again after each change. */
    fun choosePerson(name: String) = copy(person = name.trim().ifEmpty { null }, nameAccepted = false)

    /** The report names someone else than the person chosen. */
    val nameDiffers: Boolean get() = person != null && nameOnReport.isNotBlank() && !sameName(nameOnReport, person)

    fun acceptName() = if (nameDiffers) copy(nameAccepted = true) else this

    /** A second reading of the same report fills in only what nobody has confirmed or typed. */
    fun readAgain(newer: CapturedLabResult) = copy(
        nameOnReport = nameOnReport.ifBlank { newer.nameOnReport },
        nameAccepted = nameAccepted && nameOnReport.isNotBlank(),
        fields = fields.map { old -> if (old.confirmed || old.typed) old else newer.field(old.key)?.copy(confirmed = false, typed = false) ?: old },
    )

    /** The next thing the person has to do, or null when the result can be saved. */
    fun problem(zone: ZoneId): String? {
        if (person == null) return "Choose whose report this is"
        if (nameDiffers && !nameAccepted) return "The report says \"$nameOnReport\", not \"$person\". Check whose report this is."
        fields.firstOrNull { it.open }?.let { return "Check ${it.label.lowercase()}" }
        if (field(NAME)?.value.isNullOrBlank()) return "Enter the name of the test"
        if (field(LabRecords.VALUE)?.value.isNullOrBlank()) return "Enter the result"
        val date = field(LabRecords.DATE)?.value.orEmpty()
        if (date.isNotEmpty() && day(date) == null) return "Enter the date of the test as year-month-day"
        return LabRecords.problem(values(zone))
    }

    /** The fields of the health record to save under [id], or null while anything is unconfirmed or wrong. */
    fun record(zone: ZoneId): Map<String, Any?>? = if (problem(zone) == null) values(zone) + ("memberName" to person) else null

    private fun values(zone: ZoneId): Map<String, Any?> = mapOf(
        "type" to "health", "category" to LabRecords.CATEGORY, "title" to field(NAME)?.value.orEmpty(),
    ) + LabRecords.TEXT_FIELDS.associateWith { field(it)?.value.orEmpty() } +
        listOfNotNull(day(field(LabRecords.DATE)?.value.orEmpty())?.let { LabRecords.DATE to it.atTime(12, 0).atZone(zone).toInstant().toEpochMilli() })

    companion object {
        const val NAME = "title"
        private val LABELS = linkedMapOf(
            NAME to "Test name", LabRecords.VALUE to "Result", LabRecords.UNIT to "Unit",
            LabRecords.LOW to "Range from", LabRecords.HIGH to "Range to", LabRecords.DATE to "Date of the test",
        )
        val KEYS: Set<String> get() = LABELS.keys

        /** What a reader found for one field: every candidate, each with the line of the report it came from. */
        data class Reading(val value: String, val source: String)

        /**
         * Starts a draft from what a reader found. A candidate that does not appear in its own source text is dropped, so a reader
         * can never add a value the report does not show. Two different candidates leave the field empty for the person to choose.
         */
        fun of(id: String, nameOnReport: String, found: Map<String, List<Reading>>): CapturedLabResult {
            require(id.isNotBlank()) { "draft id" }
            return CapturedLabResult(id, nameOnReport.trim(), LABELS.map { (key, label) ->
                val real = found[key].orEmpty().map { Reading(it.value.trim(), it.source.trim()) }.filter { it.value.isNotEmpty() && shows(it.source, it.value, key) }
                val values = real.map { it.value }.distinct()
                CapturedField(key, label, values.singleOrNull().orEmpty(), real.map { it.source }.distinct().joinToString("\n"), if (values.size > 1) values else emptyList())
            })
        }

        /** The value stands in the text on its own: "5" is not shown by "15", "5.8" or "1,500". Dates are given as year-month-day, so only their source is required. */
        private fun shows(source: String, value: String, key: String): Boolean {
            if (key == LabRecords.DATE) return source.isNotEmpty() && day(value) != null
            var i = source.indexOf(value, ignoreCase = true)
            while (i >= 0) {
                if (!joined(source, i - 1, i, -1) && !joined(source, i + value.length - 1, i + value.length, 1)) return true
                i = source.indexOf(value, i + 1, ignoreCase = true)
            }
            return false
        }

        /** Whether the character outside the value belongs to it. [a] is the left and [b] the right position of the edge, [step] points outwards. */
        private fun joined(s: String, a: Int, b: Int, step: Int): Boolean {
            val inside = s[if (step < 0) b else a]
            val at = if (step < 0) a else b
            val outside = s.getOrNull(at) ?: return false
            if (inside.isDigit()) {
                // "<5" and "-5" are not the number 5, and "120/80" is not 120.
                if (step < 0 && (outside in "<>≤≥/" || (outside == '-' && s.getOrNull(at - 1)?.isDigit() != true))) return true
                if (step > 0 && outside == '/' && s.getOrNull(at + 1)?.isDigit() == true) return true
                return outside.isDigit() || (outside in ".,٫" && s.getOrNull(at + step)?.isDigit() == true)
            }
            return inside.isLetter() && outside.isLetter()
        }

        private fun day(text: String): LocalDate? = try { LocalDate.parse(text) } catch (e: DateTimeException) { null }

        private val TITLES = setOf("mr", "mrs", "ms", "miss", "dr", "shri", "smt", "kumari", "master", "baby")
        private fun words(name: String) = name.lowercase().split(Regex("[^\\p{L}\\p{M}\\p{N}]+")).filter { it.isNotEmpty() && it !in TITLES }.toSet()

        /** Same words in any order, titles aside. "R Kumar" and "Ravi Kumar" differ: the app asks, it does not decide. */
        fun sameName(a: String, b: String): Boolean = words(a).let { it.isNotEmpty() && it == words(b) }
    }
}
