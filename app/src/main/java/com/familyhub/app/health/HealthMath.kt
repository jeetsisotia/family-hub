package com.familyhub.app.health

import java.util.Calendar
import java.util.Locale

/**
 * Health sums in plain Kotlin (no Android code), tested in tools/health-test. They only count what the person
 * entered; nothing is estimated or invented, and nothing here is a medical judgement.
 */
object HealthMath {
    /** Body mass index from height in cm and weight in kg: one decimal, half up. Null for anything missing or implausible (height 50-275 cm, weight 2-700 kg). No bands or labels. */
    fun bmi(heightCm: Double?, weightKg: Double?): Double? {
        if (heightCm == null || weightKg == null || !heightCm.isFinite() || !weightKg.isFinite()) return null
        if (heightCm < 50.0 || heightCm > 275.0 || weightKg < 2.0 || weightKg > 700.0) return null
        val m = heightCm / 100.0
        val v = weightKg / (m * m)
        return java.math.BigDecimal(v).setScale(1, java.math.RoundingMode.HALF_UP).toDouble()
    }

    /** The number as text with a dot whatever the phone's language, or an em dash when there is none. */
    fun bmiText(bmi: Double?): String = if (bmi == null || !bmi.isFinite()) "—" else String.format(java.util.Locale.ROOT, "%.1f", bmi)

    private const val DAY_MS = 24 * 60 * 60_000L

    data class HealthInterval(val start: Long, val end: Long)

    /** Merge overlapping device records before attributing a session to its wake date. */
    fun distinctSleepIntervals(records: List<HealthInterval>): List<HealthInterval> {
        val merged = ArrayList<HealthInterval>()
        for (reading in records.filter { it.end > it.start }.sortedBy { it.start }) {
            val previous = merged.lastOrNull()
            if (previous != null && reading.start < previous.end) {
                merged[merged.lastIndex] = previous.copy(end = maxOf(previous.end, reading.end))
            } else merged += reading
        }
        return merged
    }

    /** Time asleep in one merged night: without the parts any of its sources recorded as awake or out of bed. Awake parts may overlap. */
    fun asleepMillis(night: HealthInterval, awake: List<HealthInterval>): Long {
        val inside = awake.map { HealthInterval(maxOf(it.start, night.start), minOf(it.end, night.end)) }
        return (night.end - night.start - distinctSleepIntervals(inside).sumOf { it.end - it.start }).coerceAtLeast(0L)
    }

    /** The person measured may differ from the account that logged the reading. */
    fun isPersonalMeasurement(record: Map<String, Any?>, uid: String, name: String, otherNames: List<String>): Boolean {
        if (uid.isBlank() || record["isDeleted"] == true) return false
        val subjectUid = (record["memberUid"] as? String).orEmpty().trim()
        if (subjectUid.isNotEmpty()) return subjectUid == uid
        val subjectName = (record["memberName"] as? String).orEmpty().trim()
        if (subjectName.isNotEmpty()) {
            return subjectName.equals(name.trim(), ignoreCase = true) &&
                otherNames.none { subjectName.equals(it.trim(), ignoreCase = true) }
        }
        val creator = (record["createdByUid"] as? String).orEmpty()
        return record["_private"] == true && (creator.isBlank() || creator == uid)
    }

    /**
     * Whose workout or meal it is: the same as a measurement, except that one with no name on it, also a shared one, belongs to
     * whoever logged it. For a person's own totals and bests.
     */
    fun isOwnEntry(record: Map<String, Any?>, uid: String, name: String, otherNames: List<String>): Boolean =
        (record["type"] == "workout" || record["type"] == "food") && (isPersonalMeasurement(record, uid, name, otherNames) ||
            uid.isNotBlank() && record["isDeleted"] != true && record["createdByUid"] == uid &&
            (record["memberUid"] as? String).isNullOrBlank() && (record["memberName"] as? String).isNullOrBlank())

    /** Dated today or on one of the [days] - 1 days before; never in the future. */
    fun inLastDays(dateMillis: Long?, now: Long, days: Int = 7): Boolean {
        val today = startOfDay(now)
        return dateMillis != null && startOfDay(dateMillis) in startOfDay(today - (days - 1) * DAY_MS + DAY_MS / 2)..today
    }

    /** A dose is counted as missed only after this long, so a dose just due is not "missed" yet. */
    const val GRACE_MS = 60 * 60_000L

    /** One medicine: its times each day, its dates, and the doses marked taken ("yyyyMMdd_HHmm"). */
    data class MedPlan(
        val times: List<Pair<Int, Int>>, val start: Long?, val end: Long?, val taken: Set<String>,
        /** Doses skipped on purpose: not counted as taken and not counted as missed. */
        val skipped: Set<String> = emptySet(),
        /** When the repeat pattern is not every day: the times due on a given date (year, month 1-12, day). Null = [times] every day. */
        val timesOn: ((Int, Int, Int) -> List<Pair<Int, Int>>)? = null
    )

    data class Adherence(val scheduled: Int, val taken: Int) {
        val missed: Int get() = scheduled - taken
        /** Whole percent, or null when nothing was due. */
        val percent: Int? get() = if (scheduled == 0) null else (taken * 100 + scheduled / 2) / scheduled
    }

    private fun startOfDay(t: Long): Long = Calendar.getInstance().apply {
        timeInMillis = t
        set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis

    private fun at(day: Long, h: Int, m: Int): Long = Calendar.getInstance().apply {
        timeInMillis = day
        set(Calendar.HOUR_OF_DAY, h); set(Calendar.MINUTE, m); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis

    fun slot(t: Long, h: Int, m: Int): String {
        val c = Calendar.getInstance().apply { timeInMillis = t }
        return String.format(Locale.US, "%04d%02d%02d_%02d%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH), h, m)
    }

    /**
     * Doses due in the last [days] days (today included) and how many were marked taken. Doses before the
     * medicine started, after its last day, or less than an hour old are not counted.
     */
    fun adherence(meds: List<MedPlan>, now: Long, days: Int = 7): Adherence {
        var scheduled = 0
        var taken = 0
        val today = startOfDay(now)
        for (m in meds) {
            val start = m.start?.let { startOfDay(it) }
            val end = m.end?.let { startOfDay(it) }
            for (i in 0 until days) {
                val day = startOfDay(today - i * DAY_MS + 12 * 60 * 60_000L)
                if (start != null && day < start) continue
                if (end != null && day > end) continue
                val cal = Calendar.getInstance().apply { timeInMillis = day }
                val dueTimes = m.timesOn?.invoke(cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH)) ?: m.times
                for ((h, mi) in dueTimes.distinct()) {
                    val due = at(day, h, mi)
                    if (due + GRACE_MS > now) continue
                    if (slot(day, h, mi) in m.skipped && slot(day, h, mi) !in m.taken) continue
                    scheduled++
                    if (slot(day, h, mi) in m.taken) taken++
                }
            }
        }
        return Adherence(scheduled, taken)
    }

    data class FoodEntry(val dateMillis: Long, val kcal: Double?)

    data class FoodSummary(
        /** Calories entered for today. */
        val todayKcal: Int,
        /** Average a day over the last 7 days that have any calories entered (today included); null if none. */
        val weekAverageKcal: Int?,
        /** Entries today without calories. */
        val todayWithoutKcal: Int
    )

    fun foodSummary(entries: List<FoodEntry>, now: Long): FoodSummary {
        val today = startOfDay(now)
        val weekStart = today - 6 * DAY_MS
        val todays = entries.filter { startOfDay(it.dateMillis) == today }
        val byDay = entries.filter { it.kcal != null && it.kcal > 0 && startOfDay(it.dateMillis) in weekStart..today }
            .groupBy { startOfDay(it.dateMillis) }
            .mapValues { (_, v) -> v.sumOf { it.kcal ?: 0.0 } }
        return FoodSummary(
            todayKcal = Math.round(todays.sumOf { it.kcal?.takeIf { k -> k > 0 } ?: 0.0 }).toInt(),
            weekAverageKcal = if (byDay.isEmpty()) null else Math.round(byDay.values.sum() / byDay.size).toInt(),
            todayWithoutKcal = todays.count { it.kcal == null || it.kcal < 0 || it.kcal.isNaN() }  // an explicit 0 is a known zero (water, black coffee), not unknown
        )
    }
}
