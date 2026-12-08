package com.familyhub.app.health

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

internal object DailySteps {
    data class Day(val date: LocalDate, val zone: ZoneId) {
        val key: String get() = date.format(DateTimeFormatter.BASIC_ISO_DATE)
        val startMillis: Long get() = date.atStartOfDay(zone).toInstant().toEpochMilli()
    }

    data class Session(val uid: String, val generation: Long)

    class Accounts {
        var uid: String? = null
            private set
        private var generation = 0L
        private var cutoff = 0L

        fun changeTo(nextUid: String, previousUid: String?, elapsedNanos: Long): Boolean {
            if (uid == nextUid) return false
            uid = nextUid
            generation++
            if (previousUid != nextUid) cutoff = elapsedNanos
            return true
        }

        fun current(): Session? = uid?.takeIf { it.isNotEmpty() }?.let { Session(it, generation) }

        fun accepts(eventNanos: Long): Boolean = current() != null && eventNanos >= cutoff
    }

    data class Reading(val day: Day, val boot: Int, val elapsedNanos: Long, val count: Long)

    fun day(millis: Long, zone: ZoneId) = Day(Instant.ofEpochMilli(millis).atZone(zone).toLocalDate(), zone)

    fun endingOn(day: Day, days: Int) =
        (days - 1 downTo 0).map { Day(day.date.minusDays(it.toLong()), day.zone) }

    fun delta(previous: Reading?, current: Reading): Long {
        if (previous == null || previous.day != current.day || previous.boot != current.boot ||
            current.elapsedNanos <= previous.elapsedNanos || current.count < previous.count
        ) return 0
        return (current.count - previous.count).takeIf { it in 0..40_000 } ?: 0
    }

    fun total(phone: Long?, healthConnect: Long?): Long? =
        listOfNotNull(phone, healthConnect).filter { it >= 0 }.maxOrNull()
}
