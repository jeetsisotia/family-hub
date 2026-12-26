package com.familyhub.app.health.export

import com.familyhub.app.health.MedicineModel
import com.familyhub.app.health.inventory.Qty
import com.familyhub.app.health.labs.LabFlag
import com.familyhub.app.health.labs.LabRecords
import com.familyhub.app.health.labs.LabResults
import com.familyhub.app.health.schedule.CourseDay
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * A plain-text summary of one person's health records to show a doctor (pure Kotlin: it only makes the text; the screen shows it and the
 * person decides where it goes). Everything is copied as it was entered. Nothing is judged, averaged or advised.
 *
 * What is left out is said in the text, so nobody takes a part for the whole. Period records are never included.
 * "Health profile" records hold allergies and blood group in their details, so they are always listed in full, whatever is ticked or
 * however old they are.
 */
object HealthSummaryText {
    enum class Part(val title: String) {
        MEDICINES("Medicines"), READINGS("Readings"), LABS("Lab results"), OTHER("Visits, vaccines and reports")
    }

    data class Request(
        val person: String,
        val parts: Set<Part>,
        /** Readings, lab results and visits from this day on; null = all. Current medicines are always listed. */
        val from: LocalDate?,
        /** Records that do not say whose they are are only added when asked, and are marked. */
        val withUnnamed: Boolean = false,
        val withNotes: Boolean = false,
        val own: Own = Own(Whose.SOMEONE_ELSE),
    )

    enum class Whose { MINE, SOMEONE_ELSE, UNCLEAR }

    /** Allergies the signed-in person entered outside the health records. They are used only when the summary is surely about that person. */
    data class Own(val whose: Whose, val sosCard: String = "", val profile: String = "")

    /**
     * Is the chosen name the signed-in person? Never guessed from a part of a name, and unclear when two family members have it.
     * [memberNames] = everyone in the family, the signed-in person included.
     */
    fun whose(person: String, myNames: List<String>, memberNames: List<String>): Whose = when {
        key(person).isEmpty() || myNames.none { key(it) == key(person) } -> Whose.SOMEONE_ELSE
        memberNames.count { key(it) == key(person) } > 1 -> Whose.UNCLEAR
        else -> Whose.MINE
    }

    const val PROFILE = "Health profile"
    const val ALLERGY_LINE = "Allergies: only if entered in these records. Please ask."

    private val DAY = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH)

    private fun line(s: String) = s.trim().replace(Regex("\\s+"), " ")
    private fun text(r: Map<String, Any?>, key: String) = line((r[key] as? String).orEmpty())
    private fun key(name: String) = name.trim().lowercase().replace(Regex("\\s+"), " ")
    private fun day(r: Map<String, Any?>, field: String, zone: ZoneId): LocalDate? = (r[field] as? Number)?.toLong()?.let { CourseDay.of(it, zone) }
    private fun usable(r: Map<String, Any?>) = r["isDeleted"] != true && r["type"] in setOf("medicine", "vital", "health")

    /** Everyone these records name, once each, as written on the first record. */
    fun people(records: Collection<Map<String, Any?>>): List<String> =
        records.filter(::usable).map { text(it, "memberName") }.filter { it.isNotEmpty() }.distinctBy(::key).sortedBy(::key)

    fun unnamed(records: Collection<Map<String, Any?>>): Int = records.count { usable(it) && text(it, "memberName").isEmpty() }

    fun build(records: Collection<Map<String, Any?>>, q: Request, zone: ZoneId, today: LocalDate): String {
        val mine = records.filter { r ->
            usable(r) && text(r, "memberName").let { if (it.isEmpty()) q.withUnnamed else key(it) == key(q.person) }
        }
        fun mark(r: Map<String, Any?>) = if (text(r, "memberName").isEmpty()) " (record does not say whose)" else ""
        fun notes(r: Map<String, Any?>) = text(r, "notes").takeIf { q.withNotes && it.isNotEmpty() }?.let { "\n  Notes: $it" }.orEmpty()
        fun since(d: LocalDate?) = q.from == null || d == null || !d.isBefore(q.from)
        val left = ArrayList<String>()
        val out = StringBuilder()
        out.append("Health summary for ").append(q.person.ifBlank { "records without a name" }).append('\n')
        out.append("Made on ").append(DAY.format(today)).append(" from entries in SARAH AI. Copied as entered, not checked by a clinician.\n")
        if (q.from != null) out.append("Readings, results and visits since ").append(DAY.format(q.from)).append(".\n")

        val profiles = mine.filter { it["type"] == "health" && key(text(it, "category")) == key(PROFILE) }
        out.append('\n').append(PROFILE.uppercase()).append('\n')
        val sos = line(q.own.sosCard).takeIf { q.own.whose == Whose.MINE }.orEmpty()
        val own = line(q.own.profile).takeIf { q.own.whose == Whose.MINE }.orEmpty()
        if (profiles.isEmpty() && sos.isEmpty() && own.isEmpty()) out.append("None entered.\n")
        if (sos.isNotEmpty() && key(sos) == key(own)) out.append("- Allergies, from the SOS card and the person's own profile: ").append(sos).append('\n')
        else {
            if (sos.isNotEmpty()) out.append("- Allergies, from the SOS card: ").append(sos).append('\n')
            if (own.isNotEmpty()) out.append("- Allergies, from the person's own profile: ").append(own).append('\n')
        }
        profiles.sortedByDescending { day(it, "dateMillis", zone) ?: LocalDate.MIN }.forEach { r ->
            out.append("- ").append(date(day(r, "dateMillis", zone))).append(": ").append(text(r, "title")).append(mark(r))
            text(r, "notes").takeIf { it.isNotEmpty() }?.let { out.append("\n  Details: ").append(it) }
            out.append('\n')
        }
        out.append(ALLERGY_LINE).append('\n')
        fun older(part: Part, n: Int, one: String, many: String) { if (part in q.parts && n > 0) left.add("$n older " + if (n == 1) one else many) }

        fun section(part: Part, lines: List<String>) {
            if (part !in q.parts) return
            out.append('\n').append(part.title.uppercase()).append('\n')
            if (lines.isEmpty()) out.append("None entered").append(if (q.from != null && part != Part.MEDICINES) " for this time" else "").append(".\n")
            else lines.forEach { out.append("- ").append(it).append('\n') }
        }

        val meds = mine.filter { it["type"] == "medicine" }
        val (now, before) = meds.partition { m ->
            MedicineModel.status(m) in setOf("Active", "Paused") && day(m, "endMillis", zone)?.isBefore(today) != true
        }
        section(Part.MEDICINES, now.sortedBy { key(text(it, "title")) }.map { m -> medicine(m, zone, today) + mark(m) + notes(m) })
        if (Part.MEDICINES in q.parts && before.isNotEmpty()) left.add("${before.size} finished or stopped " + if (before.size == 1) "medicine" else "medicines")

        val readings = mine.filter { it["type"] == "vital" }.map { it to day(it, "dateMillis", zone) }
        section(Part.READINGS, readings.filter { since(it.second) }.sortedWith(compareByDescending<Pair<Map<String, Any?>, LocalDate?>> { it.second ?: LocalDate.MIN }.thenBy { text(it.first, "kind") })
            .map { (r, d) -> "${date(d)}: ${text(r, "kind")} ${text(r, "value")}" + mark(r) + notes(r) })

        older(Part.READINGS, readings.count { !since(it.second) }, "reading", "readings")

        val reports = mine.filter { it["type"] == "health" }
        val labs = reports.mapNotNull { r -> LabRecords.from(r, zone)?.let { r to it.copy(on = day(r, LabRecords.DATE, zone) ?: it.on) } }
        section(Part.LABS, labs.filter { since(it.second.on) }.sortedWith(compareByDescending<Pair<Map<String, Any?>, com.familyhub.app.health.labs.LabResult>> { it.second.on }.thenBy { key(it.second.test) }).map { (r, l) ->
            val flag = when (LabResults.flag(l)) { LabFlag.LOW -> ", below that range"; LabFlag.HIGH -> ", above that range"; else -> "" }
            "${date(l.on)}: ${l.test} ${l.value.toPlainString()} ${l.unit}" + (LabRecords.range(l)?.let { " (range on the report: $it)" } ?: " (no range entered)") + flag + mark(r) + notes(r)
        })

        older(Part.LABS, labs.count { !since(it.second.on) }, "lab result", "lab results")

        val labRecords = labs.map { it.first }
        val others = reports.filter { r -> labRecords.none { it === r } && (profiles.none { it === r } || text(r, LabRecords.VALUE).isNotEmpty()) }.map { r ->
            // A result that cannot be read as a number still has the day of its test.
            r to ((if (text(r, LabRecords.VALUE).isNotEmpty()) day(r, LabRecords.DATE, zone) else null) ?: day(r, "dateMillis", zone))
        }
        section(Part.OTHER, others.filter { since(it.second) }.sortedByDescending { it.second ?: LocalDate.MIN }.map { (r, d) ->
            listOf(date(d), text(r, "category")).filter { it.isNotEmpty() }.joinToString(", ") + ": " + text(r, "title") +
                // A typed result that cannot be read as a number is shown as typed, never dropped without a word.
                text(r, LabRecords.VALUE).let { if (it.isEmpty()) "" else ", result as typed: $it ${text(r, LabRecords.UNIT)}".trimEnd() } + mark(r) + notes(r)
        })

        older(Part.OTHER, others.count { !since(it.second) }, "visit, vaccine or report", "visits, vaccines or reports")

        if (q.own.whose == Whose.UNCLEAR && (q.own.sosCard.isNotBlank() || q.own.profile.isNotBlank()))
            left.add("allergies on an SOS card or in an own profile, because two family members have this name")

        Part.entries.filter { it !in q.parts }.forEach { left.add(it.title.lowercase()) }
        if (!q.withUnnamed) unnamed(records).let { if (it > 0) left.add("$it " + (if (it == 1) "record that does" else "records that do") + " not say whose " + (if (it == 1) "it is" else "they are")) }
        if (!q.withNotes && mine.any { r -> text(r, "notes").isNotEmpty() && profiles.none { it === r } }) left.add("notes")
        if (left.isNotEmpty()) out.append("\nNot included: ").append(left.joinToString("; ")).append(".\n")
        return out.toString()
    }

    private fun date(d: LocalDate?) = d?.let { DAY.format(it) } ?: "No date"

    private fun medicine(m: Map<String, Any?>, zone: ZoneId, today: LocalDate): String {
        val unit = MedicineModel.unit(m)
        val asNeeded = MedicineModel.isAsNeeded(m)
        val times = MedicineModel.rows(m).joinToString(", ") { r ->
            "%02d:%02d".format(Locale.ENGLISH, r.time.hour, r.time.minute) + r.qty?.let { " ${Qty.text(it)} $unit" }.orEmpty() + r.food.takeIf { it.isNotBlank() }?.let { " ${it.lowercase()}" }.orEmpty()
        }
        val start = day(m, "startMillis", zone); val end = day(m, "endMillis", zone)
        return listOfNotNull(
            text(m, "title"),
            text(m, "dose").takeIf { it.isNotEmpty() },
            if (asNeeded) "as needed" else MedicineModel.frequency(m).lowercase(),
            times.takeIf { it.isNotEmpty() && !asNeeded }?.let { "at $it" } ?: text(m, "times").takeIf { it.isNotEmpty() && !asNeeded }?.let { "times as typed: $it" },
            start?.let { (if (it.isAfter(today)) "starts " else "since ") + DAY.format(it) },
            end?.let { "last day " + DAY.format(it) },
            "PAUSED".takeIf { MedicineModel.status(m) == "Paused" },
        ).joinToString(", ")
    }
}
