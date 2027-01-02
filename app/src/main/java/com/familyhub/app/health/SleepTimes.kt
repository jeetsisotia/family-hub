package com.familyhub.app.health

import java.time.LocalDate

/**
 * When sleep started and ended on the last days, as recorded (pure Kotlin, tested by SleepTimesTest). It only describes: no score, no
 * "debt" and no advice. Times of day are compared around the clock, so 23:50 and 00:10 are twenty minutes apart.
 */
object SleepTimes {
    const val DAYS = 14
    /** Fewer days than this say nothing about what is usual. */
    const val ENOUGH = 3
    /** A shorter sleep is a nap and does not stand for the night. */
    const val MAIN_MS = 3 * 60 * 60_000L

    /** [date] is the day it ended on; [start] and [end] are minutes of the day, 0..1439. [phone]: estimated from phone use and agreed to. [own]: entered by the person. */
    data class Night(val date: LocalDate, val start: Int, val end: Int, val phone: Boolean = false, val stages: SleepStages? = null, val own: Boolean = false)
    data class Times(val usual: Int, val earliest: Int, val latest: Int) { val spread: Int get() = Math.floorMod(latest - earliest, 1440) }
    data class Summary(val nights: List<Night>, val start: Times?, val end: Times?)

    /** The main sleep of a day: the longest one, when it is long enough. */
    fun main(day: List<HealthMath.HealthInterval>): HealthMath.HealthInterval? = day.maxByOrNull { it.end - it.start }?.takeIf { it.end - it.start >= MAIN_MS }

    /** The times in the order of the clock, beginning after the longest stretch without any, so that midnight is no border. */
    fun around(minutes: List<Int>): Times? {
        if (minutes.isEmpty()) return null
        val s = minutes.sorted()
        val cut = s.indices.maxByOrNull { i -> Math.floorMod(s[i] - s[(i + s.size - 1) % s.size], 1440).let { if (it == 0 && s.first() == s.last()) 1440 else it } }!!
        val order = s.drop(cut) + s.take(cut)
        return Times(order[(order.size - 1) / 2], order.first(), order.last())
    }

    /** What the person entered wins, then what a watch or sleep app recorded; the nights from phone use only fill the other days. */
    fun joined(recorded: List<Night>, phone: List<Night>): List<Night> {
        val own = phone.filter { it.own }
        return recorded.filter { r -> own.none { it.date == r.date } } + own + phone.filter { p -> !p.own && recorded.none { it.date == p.date } }
    }

    fun summary(nights: List<Night>): Summary = nights.filter { it.start in 0..1439 && it.end in 0..1439 }.sortedByDescending { it.date }.let { n ->
        if (n.size < ENOUGH) Summary(n, null, null) else Summary(n, around(n.map { it.start }), around(n.map { it.end })) }

    fun clock(minute: Int): String = "%02d:%02d".format(java.util.Locale.US, minute / 60, minute % 60)
    fun length(minutes: Int): String = if (minutes < 60) "$minutes min" else "${minutes / 60} h" + if (minutes % 60 == 0) "" else " ${minutes % 60} min"
}
