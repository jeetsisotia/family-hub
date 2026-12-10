package com.familyhub.app.core.agent

import java.time.Instant
import java.time.ZoneId

/**
 * Proactive tasks, like Hark Pro: ALZÉRA looks at what is coming up and offers to do the work.
 * Pure Kotlin (tools/agent-test checks it). Nothing here books, pays or sends: a suggestion only opens an agent,
 * and every agent stops before the final step for you to approve.
 */
object TaskSuggester {
    /** What the phone knows, reduced to what a suggestion needs. Health records are never passed in. */
    data class Signal(val kind: String, val title: String, val whenMillis: Long, val place: String = "", val category: String = "")
    data class Suggestion(val id: String, val title: String, val why: String, val route: String, val icon: String)

    private const val HOUR = 3_600_000L
    private const val DAY = 24 * HOUR
    private val PLACE_EVENT = Regex("(?i)\\b(office|meeting|doctor|clinic|hospital|airport|station|school|interview|appointment|dinner|party)\\b")

    private val PLACE = Regex("(?i)\\b(office|doctor|clinic|hospital|airport|station|school)\\b")

    fun suggest(signals: List<Signal>, now: Long, dismissed: Set<String> = emptySet(), max: Int = 6): List<Suggestion> {
        if (max <= 0) return emptyList()
        val out = ArrayList<Suggestion>()
        for (s in signals.sortedBy { it.whenMillis }) {
            val inMs = s.whenMillis - now
            val sug = when (s.kind) {
                // An event somewhere else today or tomorrow: get a cab there in time.
                "event" -> if (inMs in HOUR..(36 * HOUR) && (s.place.isNotBlank() || PLACE_EVENT.containsMatchIn(s.title + " " + s.category))) {
                    val to = s.place.ifBlank { (PLACE.find(s.category) ?: PLACE.find(s.title))?.value?.lowercase().orEmpty() }
                    Suggestion("cab:${s.title}:${s.whenMillis}", if (to.isNotBlank()) "Book a cab to $to" else "Book a cab for ${s.title}",
                        "For \"${s.title}\" ${whenText(inMs)}", "cab:uber|$to", "cab")
                } else null
                // A bill or card due soon: open the biller's page and get it ready to pay (you pay).
                "bill" -> if (inMs in -3 * DAY..(5 * DAY)) Suggestion("bill:${s.title}:${s.whenMillis}", "Get ${s.title} ready to pay",
                    if (inMs < 0) "Overdue" else "Due ${whenText(inMs)}",
                    "webagent:Find the official payment page for ${s.title}, open it and fill in what you can. Stop before paying.", "bill") else null
                "renewal" -> if (inMs in 0..(7 * DAY)) Suggestion("renew:${s.title}:${s.whenMillis}", "Review ${s.title} before it renews",
                    "Renews ${whenText(inMs)}", "webagent:Open the ${s.title} account page and show the plan, price and how to cancel. Do not cancel or change anything.", "renew") else null
                "birthday" -> if (inMs in 0..(7 * DAY)) Suggestion("gift:${s.title}:${s.whenMillis}", "Find a gift for ${s.title.removeSuffix("'s birthday")}",
                    "${s.title} ${whenText(inMs)}", "webagent:Find 5 well-reviewed birthday gift ideas under ₹2,000 that deliver before the date, and compare prices. Do not buy.", "gift") else null
                "expiry" -> if (inMs in -30 * DAY..(90 * DAY)) Suggestion("renewdoc:${s.title}", "Start ${s.title.removeSuffix(" expires")} renewal",
                    if (inMs < 0) "Expired" else "Expires ${whenText(inMs)}",
                    "webagent:Open the official government site to renew the ${s.title.removeSuffix(" expires")} and list the steps and documents needed. Do not submit.", "doc") else null
                "trip" -> if (inMs in 0..(21 * DAY)) Suggestion("trip:${s.title}", "Plan ${s.title}", "Starts ${whenText(inMs)}", "trip:${s.place.ifBlank { s.title }}", "trip") else null
                else -> null
            }
            if (sug != null && sug.id !in dismissed && out.none { it.id == sug.id }) out.add(sug)
            if (out.size >= max) break
        }
        return out
    }

    fun nextOccurrence(lastAt: Long, days: Int, zone: ZoneId): Long =
        Instant.ofEpochMilli(lastAt).atZone(zone).plusDays(days.toLong()).toInstant().toEpochMilli()

    fun whenText(inMs: Long): String = when {
        inMs < 0 -> "already passed"
        inMs < DAY && inMs < 12 * HOUR -> "in ${maxOf(1, inMs / HOUR)} h"
        inMs < 2 * DAY -> "tomorrow"
        else -> "in ${inMs / DAY} days"
    }
}
