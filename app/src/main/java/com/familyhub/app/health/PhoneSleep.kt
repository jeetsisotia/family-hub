package com.familyhub.app.health

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/**
 * A guess at the night from the phone: from when it was last put down to when it was first picked up (pure Kotlin, tested by PhoneSleepTest).
 * It is only ever a question to the person. Reading a book or lying awake looks the same as sleep, so nothing counts before they say yes.
 */
object PhoneSleep {
    const val MINUTE = 60_000L
    /** Shorter times without the phone do not count as a part of the night. */
    const val QUIET_MS = 90 * MINUTE
    /** Less than this is no night. */
    const val LEAST_MS = 180 * MINUTE
    /** Once this much is found, an evening or morning without the phone is not added to it. */
    const val FULL_MS = 360 * MINUTE
    /** A look at the phone in the night, up to this long. */
    const val LOOK_MS = 30 * MINUTE
    const val KEEP_MS = 3 * 24 * 60 * MINUTE

    /** USE = unlocked, OFF = the screen went off, START = the counting began again, so what was before it may be missing. */
    enum class Kind(val code: Char) { USE('u'), OFF('o'), START('s') }
    data class Event(val at: Long, val kind: Kind)

    /** Minutes of the day between which a night is looked for; it may go across midnight. */
    data class Window(val from: Int = 20 * 60, val to: Int = 11 * 60) {
        val length: Int get() = Math.floorMod(to - from, 1440)
        val problem: String? get() = if (length < 300) "Choose at least 5 hours." else null
    }

    /** [away] = time the phone was used in between. [unsure]: the counting was interrupted in this time, so the phone may have been used. */
    data class Guess(val date: LocalDate, val start: Long, val end: Long, val away: Long, val unsure: Boolean) { val minutes: Int get() = ((end - start - away) / MINUTE).toInt() }

    /** A night the person agreed to, kept by the day it ended on. */
    data class Night(val start: Long, val end: Long, val away: Long) { val minutes: Int get() = ((end - start - away) / MINUTE).toInt().coerceAtLeast(0) }

    fun encode(events: List<Event>): String = events.joinToString(";") { "${it.at},${it.kind.code}" }
    fun decode(text: String?): List<Event> = text.orEmpty().split(';').mapNotNull { row ->
        val p = row.split(','); val at = p[0].toLongOrNull(); val kind = Kind.entries.firstOrNull { p.size == 2 && p[1] == it.code.toString() }
        if (at == null || kind == null) null else Event(at, kind)
    }

    /** Adds one and forgets what is older than three days. An event from the future (the clock was changed) is forgotten as well. */
    fun add(events: List<Event>, e: Event): List<Event> {
        val last = events.lastOrNull()
        if (last != null && last.kind == e.kind && e.kind != Kind.OFF && e.at - last.at in 0 until MINUTE) return events
        return (events.filter { it.at <= e.at && it.at > e.at - KEEP_MS } + e).takeLast(3_000)
    }

    /** The times the phone was in use. One that was open when the counting stopped ends where it began again: when it was put down is not known. */
    fun uses(events: List<Event>, now: Long): List<HealthMath.HealthInterval> {
        val out = ArrayList<HealthMath.HealthInterval>(); var open: Long? = null
        for (e in events.filter { it.at <= now }.sortedBy { it.at }) when (e.kind) {
            Kind.USE -> if (open == null) open = e.at
            Kind.OFF, Kind.START -> open?.let { out += HealthMath.HealthInterval(it, e.at); open = null }
        }
        open?.let { out += HealthMath.HealthInterval(it, now) }
        // Several looks close together are one.
        val near = ArrayList<HealthMath.HealthInterval>()
        for (u in out) { val l = near.lastOrNull(); if (l != null && u.start - l.end < LOOK_MS) near[near.size - 1] = HealthMath.HealthInterval(l.start, maxOf(l.end, u.end)) else near += u }
        return near
    }

    /** The night that ended on [date], or null when the phone does not show one or it may still go on. */
    fun guess(events: List<Event>, date: LocalDate, window: Window, zone: ZoneId, now: Long): Guess? {
        if (window.problem != null) return null
        fun at(d: LocalDate, m: Int) = d.atTime(LocalTime.of(m / 60, m % 60)).atZone(zone).toInstant().toEpochMilli()
        val lo = at(if (window.from > window.to) date.minusDays(1) else date, window.from); val hi = at(date, window.to)
        val u = uses(events, now)
        fun quiet(i: Int) = if (i < 0 || i + 1 >= u.size) 0L else u[i + 1].start - u[i].end
        fun inside(i: Int) = quiet(i) >= QUIET_MS && u[i].end >= lo && u[i + 1].start <= hi
        var first = (0 until u.size - 1).filter(::inside).maxByOrNull(::quiet) ?: return null
        var last = first; var slept = quiet(first); var away = 0L
        while (slept < FULL_MS) {
            val before = (first - 1).takeIf { inside(it) && u[first].end - u[first].start <= LOOK_MS }
            val after = (last + 1).takeIf { inside(it) && u[last + 1].end - u[last + 1].start <= LOOK_MS }
            if (before != null && (after == null || quiet(before) >= quiet(after))) { away += u[first].end - u[first].start; slept += quiet(before); first = before }
            else if (after != null) { away += u[after].end - u[after].start; slept += quiet(after); last = after }
            else break
        }
        val start = u[first].end; val end = u[last + 1].start
        if (slept < LEAST_MS || (now < hi && now - end < QUIET_MS)) return null
        return Guess(date, start, end, away, events.any { it.kind == Kind.START && it.at in start..end })
    }

    /** A night from two times of day, as the person corrected them: it ends on [date] and began within the 24 hours before. */
    fun fromClock(date: LocalDate, start: Int, end: Int, zone: ZoneId, away: Long = 0): Night {
        val e = date.atTime(end / 60, end % 60).atZone(zone).toInstant().toEpochMilli()
        val s = (if (start >= end) date.minusDays(1) else date).atTime(start / 60, start % 60).atZone(zone).toInstant().toEpochMilli()
        return Night(s, e, away.coerceIn(0, maxOf(0L, e - s)))
    }
    fun problem(n: Night, now: Long): String? = when {
        n.end > now -> "The end is still to come."
        n.end - n.start > 16 * 60 * MINUTE -> "This is longer than 16 hours. Please check the times."
        n.minutes < 30 -> "This is shorter than half an hour. Please check the times."
        else -> null
    }

    fun minuteOfDay(ms: Long, zone: ZoneId): Int = Instant.ofEpochMilli(ms).atZone(zone).let { it.hour * 60 + it.minute }
}
