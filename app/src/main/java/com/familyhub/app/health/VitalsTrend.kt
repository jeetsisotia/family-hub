package com.familyhub.app.health

import java.util.Calendar
import java.util.TimeZone

/**
 * Trend arithmetic over vital readings a person typed in (weight, blood pressure, sugar, heart rate, SpO2, temperature,
 * sleep). Pure Kotlin: no Android, no Firebase, no UI.
 *
 * What it does: reads each record's "value" text, keeps one reading per day (the latest), and reports the first, last,
 * lowest and highest value and the change over the last 7 / 30 / 90 days.
 * What it never does: label a reading normal / high / low, give advice, or guess a unit. Numbers are the person's own.
 *
 * Which records belong to whom is the caller's decision: pass `include` (for example
 * `{ HealthMath.isPersonalMeasurement(it, uid, name, others) }`). Deleted records are always dropped here.
 */
object VitalsTrend {
    /** One day of one kind. For blood pressure `value` is systolic and `second` is diastolic. */
    data class Point(val dayKey: Int, val atMillis: Long, val value: Double, val second: Double?, val unit: String?, val recordId: String)

    data class Window(
        val days: Int, val count: Int,
        val first: Point?, val last: Point?,
        val min: Double?, val max: Double?,
        val change: Double?, val changeSecond: Double?,
        /** True when readings in the window carry different units: no change is computed then. */
        val mixedUnits: Boolean
    )

    data class Series(val kind: String, val points: List<Point>, val w7: Window, val w30: Window, val w90: Window, val skipped: Int)

    /** Kinds in the app's Vitals form, with the unit implied by the kind (null: not assumed, taken from the text only). */
    private val DEFAULT_UNIT = mapOf(
        "weight (kg)" to "kg", "blood pressure" to "mmHg", "heart rate" to "bpm", "spo2 (%)" to "%", "sleep (hours)" to "h"
    )

    private val NUM = Regex("""^\s*(\d{1,6}(?:[.,]\d{1,3})?)\s*(?:/\s*(\d{1,6}(?:[.,]\d{1,3})?))?\s*([A-Za-z°%/]{0,10})\s*$""")

    private data class Parsed(val a: Double, val b: Double?, val unit: String?)

    /** "72.5", "72,5 kg", "120/80", "120 / 80 mmHg", "98.6 F". Null when it is not a plain number or pair. */
    private fun parse(kindKey: String, text: String): Parsed? {
        val m = NUM.matchEntire(text) ?: return null
        fun num(s: String): Double? = s.replace(',', '.').toDoubleOrNull()?.takeIf { it.isFinite() && it > 0.0 }
        val a = num(m.groupValues[1]) ?: return null
        val b = m.groupValues[2].takeIf { it.isNotEmpty() }?.let { num(it) ?: return null }
        val isBp = kindKey == "blood pressure"
        if (isBp != (b != null)) return null              // blood pressure needs "120/80"; nothing else takes a pair
        val unit = m.groupValues[3].trim().takeIf { it.isNotEmpty() } ?: DEFAULT_UNIT[kindKey]
        if (!plausible(kindKey, a, b, unit)) return null   // numeric impossibility, not a medical judgement
        return Parsed(a, b, unit)
    }

    /** The number and unit of one typed reading, by the same rules as the trends. Null when it is not a reading of this kind. */
    fun read(kind: String, text: String): Pair<Double, String?>? = parse(kind.trim().lowercase(), text)?.let { it.a to it.unit }

    /** Only impossible numbers are refused (a mistyped 99999 kg, SpO2 150 %): ranges are wide on purpose and carry no meaning about health. */
    private fun plausible(kindKey: String, a: Double, b: Double?, unit: String?): Boolean {
        val u = unit?.lowercase().orEmpty()
        return when (kindKey) {
            "weight (kg)" -> if (u == "lb" || u == "lbs") a in 4.0..1550.0 else if (u == "kg" || u.isEmpty()) a in 2.0..700.0 else true
            "spo2 (%)" -> a in 30.0..100.0
            "heart rate" -> a in 20.0..300.0
            "blood pressure" -> b != null && a in 40.0..300.0 && b in 20.0..200.0 && b < a
            "sleep (hours)" -> a in 0.0..24.0
            else -> true
        }
    }

    /**
     * A question to ask before saving a reading that the trends would leave out: not a number, or an impossible one. Null when there
     * is nothing to ask. It says nothing about health, and the person may still keep the reading as typed.
     */
    fun formQuestion(kind: String, text: String): String? {
        val key = kind.trim().lowercase()
        if (key.isEmpty() || key == "other" || parse(key, text) != null) return null
        val wanted = if (key == "blood pressure") "two numbers like 120/80, the larger first" else if (key == "sleep (hours)") "one number like 7.5" else "one number"
        return "\"${text.trim()}\" does not look like a $kind reading ($wanted), so it would not show in your trends. Correct it, or tap Save again to keep it as typed."
    }

    fun dayKey(millis: Long, zone: TimeZone): Int {
        val c = Calendar.getInstance(zone).apply { timeInMillis = millis }
        return c.get(Calendar.YEAR) * 10000 + (c.get(Calendar.MONTH) + 1) * 100 + c.get(Calendar.DAY_OF_MONTH)
    }

    private fun startOfDay(millis: Long, zone: TimeZone): Long {
        val c = Calendar.getInstance(zone).apply { timeInMillis = millis }
        c.set(Calendar.HOUR_OF_DAY, 0); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0)
        return c.timeInMillis
    }

    private fun daysAgoStart(now: Long, days: Int, zone: TimeZone): Long {
        val c = Calendar.getInstance(zone).apply { timeInMillis = startOfDay(now, zone) }
        c.add(Calendar.DAY_OF_MONTH, -(days - 1))        // "last 7 days" = today and the 6 days before it
        return c.timeInMillis
    }

    private fun millisOf(r: Map<String, Any?>): Long? =
        (r["dateMillis"] as? Number)?.toLong()?.takeIf { it > 0 }

    /** One series per kind that has at least one usable reading, kinds in order of first appearance, newest data kept. */
    fun series(records: List<Map<String, Any?>>, now: Long, zone: TimeZone = TimeZone.getDefault(),
               include: (Map<String, Any?>) -> Boolean = { true }): List<Series> {
        data class Row(val kind: String, val key: String, val p: Point, val updated: Long)
        val rows = ArrayList<Row>(); val skipped = HashMap<String, Int>(); val order = LinkedHashMap<String, String>()
        for (r in records) {
            if (r["type"] != "vital" || r["isDeleted"] == true || !include(r)) continue
            val kind = (r["kind"] as? String).orEmpty().trim()
            if (kind.isEmpty()) continue
            val key = kind.lowercase(); order.getOrPut(key) { kind }
            val at = millisOf(r); val parsed = parse(key, (r["value"] as? String) ?: (r["value"] as? Number)?.toString().orEmpty())
            if (at == null || at > now + 86_400_000L || parsed == null) { skipped[key] = (skipped[key] ?: 0) + 1; continue }
            rows += Row(kind, key, Point(dayKey(at, zone), at, parsed.a, parsed.b, parsed.unit, (r["id"] as? String).orEmpty()),
                (r["updatedAt"] as? Number)?.toLong() ?: 0L)
        }
        return order.map { (key, kind) ->
            // Duplicate collapse: the same reading saved twice (same moment, same numbers, same unit) counts once.
            val distinct = rows.filter { it.key == key }
                .distinctBy { Triple(it.p.atMillis, it.p.value to it.p.second, it.p.unit) }
            // One reading per day: the latest by time, then by last edit, then by id (stable and repeatable).
            val perDay = distinct.groupBy { it.p.dayKey }.map { (_, l) ->
                l.maxWith(compareBy<Row>({ it.p.atMillis }, { it.updated }, { it.p.recordId })).p
            }.sortedBy { it.atMillis }
            fun w(days: Int): Window {
                val from = daysAgoStart(now, days, zone)
                val inside = perDay.filter { it.atMillis >= from }
                val units = inside.map { it.unit }.distinct()
                val mixed = units.size > 1
                val first = inside.firstOrNull(); val last = inside.lastOrNull()
                return Window(days, inside.size, first, last, if (mixed) null else inside.minOfOrNull { it.value }, if (mixed) null else inside.maxOfOrNull { it.value },
                    if (first != null && last != null && inside.size > 1 && !mixed) last.value - first.value else null,
                    if (first?.second != null && last?.second != null && inside.size > 1 && !mixed) last.second!! - first.second!! else null,
                    mixed)
            }
            Series(kind, perDay, w(7), w(30), w(90), skipped[key] ?: 0)
        }.filter { it.points.isNotEmpty() || it.skipped > 0 }
    }
}
