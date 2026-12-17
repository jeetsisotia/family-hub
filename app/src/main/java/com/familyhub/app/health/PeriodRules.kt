package com.familyhub.app.health

/**
 * Checks for adding or editing a logged period (pure, unit-tested). Days are compared in the phone's time zone through
 * [dayOf], so a period entered at noon and one entered at midnight on the same date count as the same day.
 * Records only; no predictions or medical advice here.
 */
object PeriodRules {
    data class Span(val id: String, val start: Long, val end: Long?)

    /** Null when the dates can be saved; otherwise the reason, in words. [editingId] is the period being edited, if any. */
    fun problem(spans: List<Span>, start: Long, end: Long?, now: Long, editingId: String?, dayOf: (Long) -> Long): String? {
        val s = dayOf(start)
        val e = end?.let(dayOf)
        if (s > dayOf(now)) return "The start date cannot be in the future."
        if (e != null && e < s) return "The end date must be on or after the start date."
        val clash = spans.filter { it.id != editingId }.firstOrNull { o ->
            val os = dayOf(o.start)
            // An ongoing period covers only its start day here, so an earlier forgotten end never blocks a new period.
            val oe = o.end?.let(dayOf) ?: os
            s <= oe && (e ?: s) >= os
        }
        return clash?.let { "These dates overlap a period you already logged." }
    }
}
