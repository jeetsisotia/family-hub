package com.familyhub.app.health

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * How the doses of the last days were marked, per medicine, up to yesterday (today stands in its own list). Each day follows the times set
 * on that day ([HealthDay.dosesOn]). A dose nobody marked is "not marked": whether it was taken is not known, so it is never called missed.
 * Paused and stopped medicines stay in it. Pure Kotlin, tested by DoseHistoryTest.
 */
object DoseHistory {
    const val DAYS = 30
    data class Day(val date: LocalDate, val doses: List<HealthDay.Dose>) {
        val text: String get() = doses.joinToString(", ") { d -> "${d.time} " + when (d.state) {
            HealthDay.State.TAKEN -> "taken"; HealthDay.State.SKIPPED -> "skipped"; HealthDay.State.OPEN -> "not marked yet"; HealthDay.State.NOT_MARKED -> "not marked" } }
    }
    data class Medicine(val key: String, val title: String, val person: String, val days: List<Day>) {
        private fun count(s: HealthDay.State) = days.sumOf { d -> d.doses.count { it.state == s } }
        val taken = count(HealthDay.State.TAKEN); val skipped = count(HealthDay.State.SKIPPED); val notMarked = count(HealthDay.State.NOT_MARKED)
        val text: String get() = "Taken $taken, skipped $skipped, not marked $notMarked"
    }

    /** Newest day first. A medicine without any dose in these days is left out. */
    fun build(medicines: List<Map<String, Any?>>, zone: ZoneId, now: Long): List<Medicine> {
        val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        return medicines.filter { it["type"] == "medicine" && it["isDeleted"] != true }.mapNotNull { m ->
            val days = (1L..DAYS).map { today.minusDays(it) }.map { Day(it, HealthDay.dosesOn(m, it, zone, now)) }.filter { it.doses.isNotEmpty() }
            if (days.isEmpty()) null else Medicine("${m["id"]}|${m["_private"] == true}", (m["title"] as? String).orEmpty().trim().ifEmpty { "Medicine" }, (m["memberName"] as? String).orEmpty().trim(), days)
        }.sortedWith(compareBy({ it.title.lowercase() }, { it.person.lowercase() }, { it.key }))
    }
}
