package com.familyhub.app.health

import com.familyhub.app.health.labs.LabRecords
import com.familyhub.app.health.schedule.CourseDay
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.util.Locale

/**
 * Everything one person recorded on one day (pure Kotlin). It repeats what was entered: no totals, no judgement and no advice.
 * Period records are never read here; they stay in their own screen.
 */
object HealthDay {
    data class Section(val title: String, val lines: List<String>)

    /** [unnamed] = shared records of this day that do not say whose they are. They are counted, never shown as this person's. */
    data class Day(val sections: List<Section>, val unnamed: Int)

    private val TYPES = setOf("medicine", "vital", "health", "food", "workout", "habit")

    private fun text(r: Map<String, Any?>, key: String) = (r[key] as? String).orEmpty().trim().replace(Regex("\\s+"), " ")
    private fun on(r: Map<String, Any?>, zone: ZoneId, field: String = "dateMillis"): LocalDate? = (r[field] as? Number)?.toLong()?.let { CourseDay.of(it, zone) }
    private fun notes(r: Map<String, Any?>) = text(r, "notes").let { if (it.isEmpty()) "" else ". Notes: $it" }
    private fun slotDay(date: LocalDate) = String.format(Locale.US, "%04d%02d%02d", date.year, date.monthValue, date.dayOfMonth)
    private fun marked(r: Map<String, Any?>, field: String, day: String): Set<String> =
        (r[field] as? Map<*, *>).orEmpty().filter { it.value == true }.keys.mapNotNull { it as? String }.filter { it.startsWith(day + "_") }.toSet()

    /** [mine] decides whose record it is, by the same rule as the readings in Health. */
    fun build(records: Collection<Map<String, Any?>>, date: LocalDate, zone: ZoneId, now: Long, mine: (Map<String, Any?>) -> Boolean): Day {
        val all = records.filter { it["isDeleted"] != true && it["type"] in TYPES && !HealthDiary.isDiary(it) }
        val (own, others) = all.partition(mine)
        val shared = others.filter { text(it, "memberName").isEmpty() && text(it, "memberUid").isEmpty() }
        val diary = HealthDiary.entries(records.filter(mine)).map { it to Instant.ofEpochMilli(it.at).atZone(zone) }.filter { it.second.toLocalDate() == date }.reversed()
            .map { (e, t) -> String.format(Locale.US, "%02d:%02d ", t.hour, t.minute) + e.text + (if (e.notes.isEmpty()) "" else ". Notes: " + e.notes.replace(Regex("\\s+"), " ")) }
        return Day(sections(own, date, zone, now) + listOf(Section("Symptoms and mood", diary)).filter { it.lines.isNotEmpty() }, shared.count { r -> sections(listOf(r), date, zone, now).isNotEmpty() })
    }

    private fun sections(records: List<Map<String, Any?>>, date: LocalDate, zone: ZoneId, now: Long): List<Section> {
        fun of(type: String) = records.filter { it["type"] == type }
        fun dated(type: String) = of(type).filter { on(it, zone) == date }.sortedBy { (it["dateMillis"] as Number).toLong() }
        // The date of a lab record is its follow-up; the result belongs to the day of the test. It is shown as typed, readable or not.
        val labs = of("health").filter { text(it, "category") == LabRecords.CATEGORY && text(it, LabRecords.VALUE).isNotEmpty() && on(it, zone, LabRecords.DATE) != null }
        val results = labs.filter { on(it, zone, LabRecords.DATE) == date }
            .map { r -> "${text(r, "title")}: ${text(r, LabRecords.VALUE)} ${text(r, LabRecords.UNIT)}".trim() + notes(r) }
        return listOf(
            Section("Medicines", of("medicine").flatMap { doses(it, date, zone, now) }.sortedBy { it.first }.map { it.second }),
            Section("Readings", dated("vital").map { "${text(it, "kind").ifEmpty { "Reading" }}: ${text(it, "value")}${notes(it)}" }),
            Section("Lab results", results),
            Section("Health records", dated("health").map { r ->
                val name = listOf(text(r, "category"), text(r, "title")).filter { it.isNotEmpty() }.joinToString(": ").ifEmpty { "Record" }
                if (labs.any { it === r }) "Follow-up date of $name" else name + notes(r)
            }),
            Section("Food", dated("food").map { r ->
                (if (text(r, "meal").isEmpty()) "" else text(r, "meal") + ": ") + text(r, "title") + (if (text(r, "kcalText").isEmpty()) "" else ", " + text(r, "kcalText")) + Macros.read(r).text().let { if (it.isEmpty()) "" else ", $it" } + notes(r)
            }),
            Section("Workouts", dated("workout").map { r ->
                val minutes = text(r, "minutesText").ifEmpty { (r["minutes"] as? Number)?.let { "${it.toInt()} min" }.orEmpty() }
                listOf(text(r, "activity").ifEmpty { "Workout" }, minutes).filter { it.isNotEmpty() }.joinToString(", ") + notes(r)
            }),
            // Only what was ticked: the app does not know since when a habit exists, so an open one is not called missed.
            Section("Habits done", of("habit").filter { slotDay(date) in (it["doneDays"] as? List<*>).orEmpty() }.map { text(it, "title") }),
        ).filter { it.lines.isNotEmpty() }
    }

    enum class State { TAKEN, SKIPPED, OPEN, NOT_MARKED }
    /** One dose of a day. [slot] is its key on the record; [scheduled] is false when it was marked at a time outside the schedule. */
    data class Dose(val slot: String, val time: String, val state: State, val scheduled: Boolean)

    /** The doses of the schedule that was in force on [date], and any dose that was marked at another time, by time. OPEN: too early to say. */
    fun dosesOn(m: Map<String, Any?>, date: LocalDate, zone: ZoneId, now: Long): List<Dose> {
        val day = slotDay(date); val taken = marked(m, "taken", day); val skipped = marked(m, "skipped", day)
        val due = MedicineModel.adherenceTimesOn(m, zone, date, now).map { (h, min) -> String.format(Locale.US, "%s_%02d%02d", day, h, min) }.toSet()
        return (due + taken + skipped).mapNotNull { slot ->
            val clock = slot.substringAfter('_')
            if (!Regex("[01]\\d[0-5]\\d|2[0-3][0-5]\\d").matches(clock)) return@mapNotNull null
            val time = LocalTime.of(clock.take(2).toInt(), clock.drop(2).toInt())
            Dose(slot, "${clock.take(2)}:${clock.drop(2)}", when {
                slot in taken -> State.TAKEN
                slot in skipped -> State.SKIPPED
                Instant.ofEpochMilli(now).isBefore(date.atTime(time).atZone(zone).toInstant().plusMillis(HealthMath.GRACE_MS)) -> State.OPEN
                else -> State.NOT_MARKED
            }, slot in due)
        }.sortedBy { it.time }
    }

    private fun doses(m: Map<String, Any?>, date: LocalDate, zone: ZoneId, now: Long): List<Pair<String, String>> {
        val needed = m[AsNeeded.TAKEN_AT] as? Map<*, *>
        return dosesOn(m, date, zone, now).map { d ->
            val state = when (d.state) { State.TAKEN -> "marked taken"; State.SKIPPED -> "marked skipped"; State.OPEN -> "not marked yet"; State.NOT_MARKED -> "not marked" }
            d.time to "${d.time} ${text(m, "title")}: $state" + when {
                d.state == State.TAKEN && needed?.get(d.slot) is Number -> AsNeeded.amount(m, d.slot)?.let { ", $it" }.orEmpty() + " (when needed)"
                !d.scheduled -> " (not a time of this schedule)"
                else -> ""
            }
        }
    }
}
