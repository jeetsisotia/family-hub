package com.familyhub.app.health.capture

import com.familyhub.app.health.capture.CapturedLabResult.Companion.Reading
import com.familyhub.app.health.labs.LabRecords
import java.time.DateTimeException
import java.time.LocalDate
import java.time.ZoneId

/**
 * Finds lab results in the text of a report (pure Kotlin: no file, network or storage). It only proposes: every value goes through
 * [CapturedLabResult], where a person checks it beside the line it came from. What is not clear is left open or offered as a choice.
 *
 * A result is one line with a name, one plain number and a unit or a range. Results such as "Negative", "<0.5" or "120/80" are not found.
 */
object LabReportText {
    data class Row(val line: String, val name: String, val found: Map<String, List<Reading>>) {
        /** The line has a limit such as "<130" that is not one plain number: the person has to enter it. */
        val limitToType: Boolean get() = Regex("[<>≤≥]\\d").containsMatchIn(line)
    }
    data class Report(val name: String, val dates: List<Reading>, val rows: List<Row>)

    private const val NUM = "\\d[\\d,]*(?:\\.\\d+)?"
    private val VALUE = Regex("(?<=\\s)$NUM(?=\\s|%|$)")
    private val RANGE = Regex("(?<![\\d.,/<>≤≥-])($NUM)\\s*(?:-|–|—|to)\\s*($NUM)(?![\\d.,/-]*\\d)", RegexOption.IGNORE_CASE)
    private val UP_TO = Regex("(?:<|≤|\\bup\\s?to\\b|\\bless than\\b|\\bbelow\\b)\\s*=?\\s*($NUM)", RegexOption.IGNORE_CASE)
    private val FROM = Regex("(?:>|≥|\\bmore than\\b|\\babove\\b)\\s*=?\\s*($NUM)", RegexOption.IGNORE_CASE)
    private val UNIT_WORDS = setOf("%", "fl", "pg", "ratio", "index", "sec", "secs", "seconds", "mm", "iu", "u", "cells", "g%", "gm%", "mg%")
    private val NOT_A_TEST = Regex("^(page|age|phone|mobile|tel|fax|pin|date|time|sample|specimen|id|reg|registration|ref|reference|uhid|barcode|address|patient|name|bill|invoice|collected|reported|received|printed|dob|sex|gender|doctor|dr)\\b", RegexOption.IGNORE_CASE)

    private fun isUnit(token: String): Boolean {
        val t = token.trim('(', ')', '[', ']', ',', ';')
        return t.lowercase() in UNIT_WORDS || (t.length <= 20 && '/' in t && t.any { it.isLetter() } && !t.startsWith('/') && !t.endsWith('/'))
    }

    fun read(text: String, today: LocalDate): Report {
        val lines = text.lineSequence().map { it.trim().replace(Regex("\\s+"), " ") }.filter { it.isNotEmpty() }.toList()
        return Report(names(lines), dates(lines, today), lines.mapNotNull(::row).distinctBy { it.line }.take(200))
    }

    /** One result line, or null. */
    fun row(line: String): Row? {
        if (line.length > 200 || !line.first().isLetterOrDigit() || NOT_A_TEST.containsMatchIn(line)) return null
        val ranges = RANGE.findAll(line).toList()
        val candidates = VALUE.findAll(line).filter { v ->
            if (ranges.any { v.range.first in it.range }) return@filter false
            val rest = line.substring(v.range.last + 1).trim()
            // "H", "L" or "*" may stand between the number and what follows.
            val after = rest.replace(Regex("^(?:[HL*]|High|Low)(?=\\s|$)\\s*", RegexOption.IGNORE_CASE), "")
            after.isNotEmpty() && (isUnit(after.substringBefore(' ')) || ranges.any { it.range.first == line.length - after.length } || UP_TO.matchesAt(after, 0) || FROM.matchesAt(after, 0))
        }.toList()
        val first = candidates.firstOrNull() ?: return null
        fun nameBefore(v: MatchResult) = line.substring(0, v.range.first).trim().replace(Regex("(?:\\s+(?:[HL*]|High|Low))$"), "").trim(' ', ':', '-', '*', '.')
        val names = candidates.map(::nameBefore).filter { n -> n.count { it.isLetter() } >= 2 && n.length <= 60 }.distinct()
        if (names.isEmpty()) return null
        val tail = line.substring(first.range.last + 1)
        val units = tail.split(' ').map { it.trim('(', ')', '[', ']', ',', ';') }.filter(::isUnit).distinctBy { it.lowercase() }
        fun of(values: List<String>) = values.map { Reading(it, line) }
        val single = if (ranges.isEmpty()) tail else ""
        return Row(line, names.first(), mapOf(
            CapturedLabResult.NAME to of(names), LabRecords.VALUE to of(candidates.map { it.value }), LabRecords.UNIT to of(units),
            LabRecords.LOW to of(ranges.map { it.groupValues[1] } + FROM.findAll(single).map { it.groupValues[1] }),
            LabRecords.HIGH to of(ranges.map { it.groupValues[2] } + UP_TO.findAll(single).map { it.groupValues[1] }),
        ))
    }

    /** The draft for one line. [id] is made once, so saving it again writes the same record. */
    fun draft(id: String, report: Report, row: Row): CapturedLabResult =
        CapturedLabResult.of(id, report.name, row.found + (LabRecords.DATE to report.dates))

    private val NAME = Regex("(?:^|\\s)(?:patient(?:'s)?\\s*name|pt\\.?\\s*name|patient)\\s*[:\\-]\\s*(.+)|^name\\s*[:\\-]\\s*(.+)", RegexOption.IGNORE_CASE)
    private val AFTER_NAME = Regex("\\s+(?:age|sex|gender|dob|date|ref|referred|uhid|id|lab|reg|registration|collected|collection|sample|report|reported|mobile|phone|bill|visit|patient|client|sid|barcode)\\b.*$|\\s*[(|/,].*$", RegexOption.IGNORE_CASE)

    /** Every different name printed as the patient's. Two names stay visible together, so the person is asked whose report it is. */
    private fun names(lines: List<String>): String = lines.mapNotNull { NAME.find(it) }
        .map { m -> m.groupValues.drop(1).first { it.isNotEmpty() }.replace(AFTER_NAME, "").trim(' ', ':', '-', '.') }
        .filter { n -> n.count { it.isLetter() } >= 2 && n.length <= 60 }
        .fold(emptyList<String>()) { l, n -> if (l.any { CapturedLabResult.sameName(it, n) }) l else l + n }.joinToString(" / ")

    private const val MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec"
    private val DATE = Regex("(?<!\\d)(?:(\\d{4})-(\\d{2})-(\\d{2})|(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4}|\\d{2})|(\\d{1,2})[\\s/-]?($MONTHS)[a-z]*[\\s,/-]{0,2}(\\d{4}|\\d{2}))(?!\\d)", RegexOption.IGNORE_CASE)
    private val TAKEN = Regex("collect|sample|specimen|drawn", RegexOption.IGNORE_CASE)
    private val REPORTED = Regex("report|received|registered|registration|test date|^date", RegexOption.IGNORE_CASE)

    private fun day(y: Int, m: Int, d: Int) = try { LocalDate.of(if (y < 100) 2000 + y else y, m, d) } catch (e: DateTimeException) { null }

    private class Found(val taken: Boolean, val line: String, val dayFirst: LocalDate?, val monthFirst: LocalDate?)

    /**
     * The day the sample was taken, or else the day of the report. "03/04/2026" is offered as both days, unless another date in the same
     * report shows the order. Days in the future are never offered.
     */
    private fun dates(lines: List<String>, today: LocalDate): List<Reading> {
        val all = lines.flatMap { line ->
            var from = 0
            DATE.findAll(line).mapNotNull { m ->
                // The words directly before this date say what it is.
                val label = line.substring(from, m.range.first); from = m.range.last + 1
                val taken = TAKEN.containsMatchIn(label)
                if (!taken && !REPORTED.containsMatchIn(label)) return@mapNotNull null
                val g = m.groupValues
                when {
                    g[1].isNotEmpty() -> day(g[1].toInt(), g[2].toInt(), g[3].toInt()).let { Found(taken, line, it, it) }
                    g[7].isNotEmpty() -> day(g[9].toInt(), MONTHS.split('|').indexOf(g[8].lowercase()) + 1, g[7].toInt()).let { Found(taken, line, it, it) }
                    else -> Found(taken, line, day(g[6].toInt(), g[5].toInt(), g[4].toInt()), day(g[6].toInt(), g[4].toInt(), g[5].toInt()))
                }
            }.toList()
        }
        val dayFirst = all.any { it.dayFirst != null && it.monthFirst == null }
        val monthFirst = all.any { it.dayFirst == null && it.monthFirst != null }
        val best = all.filter { it.taken }.ifEmpty { all }
        return best.flatMap { f ->
            val days = when { dayFirst && !monthFirst -> listOf(f.dayFirst); monthFirst && !dayFirst -> listOf(f.monthFirst); else -> listOf(f.dayFirst, f.monthFirst) }
            days.filterNotNull().filter { !it.isAfter(today) }.distinct().map { Reading(it.toString(), f.line) }
        }.distinct()
    }

    /** A saved result of the same person, test, day and value: the person is told before saving a second one. */
    fun alreadySaved(records: Collection<Map<String, Any?>>, draft: CapturedLabResult, zone: ZoneId): Boolean {
        val r = LabRecords.from(draft.record(zone).orEmpty() + ("id" to draft.id), zone) ?: return false
        return records.any { doc ->
            doc["id"] != draft.id && CapturedLabResult.sameName((doc["memberName"] as? String).orEmpty(), draft.person.orEmpty()) &&
                LabRecords.from(doc, zone)?.let { it.on == r.on && it.value.compareTo(r.value) == 0 && it.test.trim().equals(r.test.trim(), true) } == true
        }
    }
}
