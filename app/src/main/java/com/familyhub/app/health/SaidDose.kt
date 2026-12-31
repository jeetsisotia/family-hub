package com.familyhub.app.health

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Which scheduled dose a sentence like "took my Vitamin D yesterday at 8 am" means. It gives a dose only when there is exactly one it
 * can be; otherwise the person is told what is missing, and nothing is saved. Marking the wrong one would silence a reminder that is
 * still needed. No Android: tested by SaidDoseTest.
 */
object SaidDose {
    sealed class Answer {
        /** This dose of that day. */
        data class Dose(val day: LocalDate, val time: LocalTime) : Answer() {
            val slot: String get() = String.format(Locale.US, "%04d%02d%02d_%02d%02d", day.year, day.monthValue, day.dayOfMonth, time.hour, time.minute)
        }
        /** A medicine without fixed times, taken now. */
        object Now : Answer()
        /** Nothing can be saved; [text] says why and what to do. */
        data class Ask(val text: String) : Answer()
    }

    /** A dose may be taken this much before its time, and a said time may be this far from the planned one. */
    private const val NEAR_MINUTES = 120L

    /** [planned] = the said time is the planned time of the dose itself (from the card), not when it was taken. */
    fun find(doc: Map<String, Any?>, said: SaidTime.Said, nowMs: Long, zone: ZoneId, planned: Boolean = false): Answer {
        val now = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDateTime(); val today = now.toLocalDate()
        val title = (doc["title"] as? String).orEmpty().trim(); val day = said.day
        val on = when (day) { today -> "today"; today.minusDays(1) -> "yesterday"; else -> "on " + day.format(DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH)) }
        fun ask(why: String, how: String = "") = Answer.Ask("$why Nothing was added." + if (how.isEmpty()) "" else " $how")
        fun example(t: LocalTime) = "Say it with the time, for example \"took $title $on at $t\"."

        if (!said.clear) return ask("I could not tell which dose of $title you mean.", "Say one day and one time, for example \"took $title yesterday at 8 am\".")
        if (day.isAfter(today)) return ask("That day has not come yet.")
        if (MedicineModel.isAsNeeded(doc))
            return if (day == today && said.times.isEmpty() && said.part == null) Answer.Now else ask("$title has no fixed times.", "Mark this dose in Health, where you can choose its time.")
        val then = MedicineModel.scheduleOn(doc, day, zone) ?: return ask("I do not know the times of $title $on.")
        if (!MedicineModel.isActive(then)) return ask("$title was ${MedicineModel.status(then).lowercase(Locale.ROOT)} $on.")
        val times = MedicineModel.rows(doc).map { it.time }
        if (times.isEmpty())
            return if (day == today && said.times.isEmpty() && said.part == null) Answer.Now else ask("$title has no dose times.", "Add its times in Health first.")
        // The amount comes from the present plan, so a time that is no longer in it cannot be saved with a sure amount.
        val due = MedicineModel.dueOnThen(doc, zone, day).map { it.time }.filter { it in times }
        if (due.isEmpty()) return ask("No dose of $title was due $on.")

        fun marked(field: String, t: LocalTime) = (doc[field] as? Map<*, *>)?.get(Answer.Dose(day, t).slot) == true
        val soon = now.plusMinutes(NEAR_MINUTES)
        val possible = due.filter { !day.atTime(it).isAfter(soon) }
        val list = due.joinToString(" and ")
        val exact = said.times.filter { !day.atTime(it).isAfter(if (planned) soon else now.plusMinutes(5)) }
        val meant = when {
            said.times.isNotEmpty() && exact.isEmpty() -> return ask("That time has not come yet.")
            exact.isNotEmpty() -> possible.filter { it in exact }.ifEmpty {
                fun away(t: LocalTime) = exact.minOf { s -> Math.abs(java.time.Duration.between(s, t).toMinutes()) }
                val near = possible.filter { away(it) <= NEAR_MINUTES }
                // The nearest one, unless "at 8" could be two times or two doses are equally near.
                if (exact.size == 1) near.filter { t -> away(t) == near.minOf { away(it) } } else near
            }
            said.part != null -> possible.filter { it.hour in said.part.from until said.part.until }
            else -> possible
        }
        if (meant.isEmpty()) return when {
            said.times.isEmpty() && said.part == null -> ask("The next dose of $title is at ${due.first()} today.", "If you took yesterday's, say \"took $title yesterday\".")
            else -> ask("$title has no dose near that time. Its times $on: $list.", example(due.first()))
        }
        val open = meant.filter { !marked("taken", it) }
        if (open.isEmpty()) return ask("The ${meant.joinToString(" and ")} dose of $title is already marked taken $on.")
        // A dose skipped on purpose is changed only when its time was said.
        val sure = if (exact.isNotEmpty()) open else open.filter { !marked("skipped", it) }
        if (sure.isEmpty()) return ask("The ${open.joinToString(" and ")} dose of $title is marked skipped $on.", example(open.first()))
        return sure.singleOrNull()?.let { Answer.Dose(day, it) } ?: ask("$title has more than one dose this could be $on: ${sure.joinToString(" and ")}.", example(sure.first()))
    }
}
