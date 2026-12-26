package com.familyhub.app.health

import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * When to remind of a break (pure Kotlin). Times are minutes after midnight on the phone's clock. An [end] before the [start] means the
 * next morning, so night shifts work; such a stretch belongs to the day it starts on.
 */
data class BreakPlan(val on: Boolean = false, val days: Set<DayOfWeek> = WEEKDAYS, val start: Int = 10 * 60, val end: Int = 18 * 60, val every: Int = 60) {
    data class Slot(val at: Long, val day: LocalDate)

    private val length: Int get() = Math.floorMod(end - start, DAY)

    /** What to correct, or null. */
    val problem: String? get() = when {
        days.isEmpty() -> "Choose at least one day"
        start !in 0 until DAY || end !in 0 until DAY || every !in EVERY -> "Choose the times again"
        length <= every -> "The time from start to end must be longer than the time between breaks"
        else -> null
    }

    /** Breaks on one of the chosen days. */
    val perDay: Int get() = if (problem == null) (length - 1) / every else 0

    /**
     * The first break after [after]. The first one is [every] minutes after the start, and none comes at the end itself.
     * [skip] = a day the person asked to leave out.
     */
    fun next(after: Long, zone: ZoneId, skip: LocalDate? = null): Slot? {
        if (!on || problem != null) return null
        val today = Instant.ofEpochMilli(after).atZone(zone).toLocalDate()
        for (d in -1L..8L) {
            val day = today.plusDays(d)
            if (day.dayOfWeek !in days || day == skip) continue
            for (n in 1..perDay) {
                val at = day.atStartOfDay().plusMinutes((start + n * every).toLong()).atZone(zone).toInstant().toEpochMilli()
                if (at > after) return Slot(at, day)
            }
        }
        return null
    }

    /** The break to show now, or null. A late alarm still shows it while it is useful: see [current]. [handled] = up to when breaks have been dealt with. */
    fun due(handled: Long, now: Long, zone: ZoneId, skip: LocalDate? = null): Slot? = current(handled, now, zone, skip)?.takeIf { it.at <= now }

    /** What to set the alarm for. A break that is due but not shown yet stays the next one, so setting the alarm again cannot lose it. */
    fun alarm(handled: Long, now: Long, zone: ZoneId, skip: LocalDate? = null): Long? = current(handled, now, zone, skip)?.at

    /**
     * The next break that still matters. One that is late (Android held the alarm back, or the phone was off) counts until the next one is
     * due, at most an hour, and never after the end time.
     */
    private fun current(handled: Long, now: Long, zone: ZoneId, skip: LocalDate?): Slot? {
        // A clock that was put back must not silence the reminders until it catches up.
        val from = if (handled > now) now else maxOf(handled, now - minOf(every, 60) * 60_000L)
        val slot = next(from, zone, skip) ?: return null
        return if (slot.at <= now && now >= endOf(slot.day, zone)) next(now, zone, skip) else slot
    }

    private fun endOf(day: LocalDate, zone: ZoneId) = day.atStartOfDay().plusMinutes((start + length).toLong()).atZone(zone).toInstant().toEpochMilli()

    /** Is the stretch that starts on [skip] left out right now? A night shift stays paused after midnight, until it ends. */
    fun paused(skip: LocalDate?, now: Long, zone: ZoneId): Boolean =
        skip != null && !Instant.ofEpochMilli(now).atZone(zone).toLocalDate().isBefore(skip) &&
            (Instant.ofEpochMilli(now).atZone(zone).toLocalDate() == skip || now < endOf(skip, zone))

    fun encode(): String = listOf(if (on) 1 else 0, days.map { it.value }.sorted().joinToString("."), start, end, every).joinToString(";")

    companion object {
        private const val DAY = 24 * 60
        val EVERY = listOf(30, 45, 60, 90, 120)
        val WEEKDAYS: Set<DayOfWeek> = DayOfWeek.entries.filter { it.value <= 5 }.toSet()

        /** Saved settings; anything unreadable gives the switched-off default. */
        fun decode(text: String?): BreakPlan {
            val p = text?.split(";")?.takeIf { it.size == 5 } ?: return BreakPlan()
            val days = p[1].split(".").mapNotNull { it.toIntOrNull() }.filter { it in 1..7 }.map { DayOfWeek.of(it) }.toSet()
            val plan = BreakPlan(p[0] == "1", days, p[2].toIntOrNull() ?: -1, p[3].toIntOrNull() ?: -1, p[4].toIntOrNull() ?: -1)
            return if (plan.problem == null) plan else BreakPlan()
        }
    }
}
