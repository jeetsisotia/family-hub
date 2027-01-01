package com.familyhub.app.health

import com.familyhub.app.ui.common.asciiDigits

/**
 * The readings a person typed, as numbers in one unit, for the tiles, the weight chart and the suggestions. Read by the same rules as
 * the trends (VitalsTrend), so "154 lb" is 69.9 kg and not 154, and "7:30" is not 730 hours. A reading that cannot be read is left out.
 */
object OwnReadings {
    enum class Kind(val prefix: String, val key: String) {
        WEIGHT_KG("weight", "weight (kg)"), SLEEP_HOURS("sleep", "sleep (hours)"), HEART_RATE("heart", "heart rate")
    }

    data class Value(val number: Double, val atMillis: Long, val record: Map<String, Any?>)

    private const val KG_PER_LB = 0.45359237

    private fun number(kind: Kind, raw: Any?): Double? {
        val text = (raw as? String) ?: (raw as? Number)?.toString() ?: return null
        val (n, unit) = VitalsTrend.read(kind.key, text.asciiDigits()) ?: return null
        return when (kind) {
            Kind.WEIGHT_KG -> when (unit?.lowercase()) { "kg", "kgs" -> n; "lb", "lbs" -> n * KG_PER_LB; else -> null }
            Kind.SLEEP_HOURS -> n.takeIf { unit?.lowercase() in setOf("h", "hr", "hrs", "hour", "hours") }
            Kind.HEART_RATE -> n.takeIf { unit?.lowercase() == "bpm" }
        }
    }

    /** Newest first. A reading dated in the future is left out. */
    fun all(records: List<Map<String, Any?>>, kind: Kind, now: Long, since: Long = 1L): List<Value> = records.mapNotNull { r ->
        if (r["type"] != "vital" || r["isDeleted"] == true || !(r["kind"] as? String).orEmpty().trim().startsWith(kind.prefix, ignoreCase = true)) return@mapNotNull null
        val at = (r["dateMillis"] as? Number)?.toLong()?.takeIf { it >= since && it <= now + 86_400_000L } ?: return@mapNotNull null
        number(kind, r["value"])?.let { Value(it, at, r) }
    }.sortedByDescending { it.atMillis }

    fun latest(records: List<Map<String, Any?>>, kind: Kind, now: Long, since: Long = 1L): Value? = all(records, kind, now, since).firstOrNull()
}
