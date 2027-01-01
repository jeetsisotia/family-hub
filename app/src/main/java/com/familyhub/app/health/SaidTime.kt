package com.familyhub.app.health

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime

/** The day and the time of a dose as a sentence says them. Nothing is guessed: what cannot be read makes it unclear. */
object SaidTime {
    enum class Part(val from: Int, val until: Int) { MORNING(4, 12), AFTERNOON(12, 17), EVENING(16, 21), NIGHT(19, 24) }

    /** [times] empty = no time was said. Two times = "at 8", which may be morning or evening. */
    data class Said(val day: LocalDate, val times: List<LocalTime> = emptyList(), val part: Part? = null, val clear: Boolean = true)

    private const val NUMBER = "(\\d{1,2}|an?|one|two|three|four|five|six|half an?)"
    private val several = Regex("\\b(since|from|until|till|between|midnight|twice|thrice)\\b|\\bfor\\s+(?:\\d+|an?|the|one|two|three|four|five|six)\\s*(?:days?|weeks?|months?)\\b|" +
        "\\b(?:\\d+|two|three|four|both|all)\\s+(?:doses|times)\\b")
    private val ago = Regex("\\b$NUMBER\\s*(hours?|hrs?|minutes?|mins?)\\s*(?:ago|back)\\b")
    private val otherAgo = Regex("\\b(?:hours?|hrs?|minutes?|mins?|while|half|days?)\\s+(?:ago|back)\\b")
    private val twelve = Regex("\\b(\\d{1,2})(?:[:.](\\d{2}))?\\s*([ap])\\.?\\s?m\\b")
    private val clock = Regex("\\b(\\d{1,2}):(\\d{2})\\b")
    private val hour = Regex("\\bat\\s+(?:about\\s+|around\\s+)?(\\d{1,2})(?:\\.(\\d{2}))?(?![\\d.]*\\s*(?:mg|mcg|ml|g|iu|k|tablets?|pills?|capsules?|drops?)\\b)\\b|\\b(\\d{1,2})\\s*o\\s?'?\\s?clock\\b")
    private val lastNight = Regex("\\blast\\s+(night|evening)\\b")
    private val words = mapOf("a" to 1, "an" to 1, "one" to 1, "two" to 2, "three" to 3, "four" to 4, "five" to 5, "six" to 6)

    /** [sentence] in lower case, without its date; [day] is that date, or today when none was named ([named] = false). */
    fun read(sentence: String, day: LocalDate, named: Boolean, now: LocalDateTime): Said {
        val unclear = Said(day, clear = false)
        if (several.containsMatchIn(sentence)) return unclear
        ago.findAll(sentence).toList().let { all ->
            if (all.size > 1 || all.isNotEmpty() && named) return unclear
            all.firstOrNull()?.let { m ->
                val minutes = m.groupValues[2].startsWith("m"); val n = m.groupValues[1]
                if (n.startsWith("half") && minutes) return unclear
                val total = if (n.startsWith("half")) 30L else (n.toIntOrNull() ?: words.getValue(n)) * (if (minutes) 1L else 60L)
                val at = now.minusMinutes(total)
                return Said(at.toLocalDate(), listOf(at.toLocalTime().withSecond(0).withNano(0)))
            }
        }
        if (otherAgo.containsMatchIn(sentence)) return unclear

        var rest = sentence
        val said = ArrayList<List<LocalTime>>()
        fun take(rx: Regex, times: (MatchResult) -> List<LocalTime>?): Boolean {
            for (m in rx.findAll(rest).toList()) said += times(m) ?: return false
            rest = rest.replace(rx, " "); return true
        }
        fun time(h: Int, m: Int) = if (h in 0..23 && m in 0..59) LocalTime.of(h, m) else null
        fun either(text: String, minute: String): List<LocalTime>? {
            val h = text.toInt(); val m = minute.ifEmpty { "0" }.toInt(); val first = time(h, m) ?: return null
            return if (h == 0 || h > 12 || text.startsWith("0")) listOf(first) else listOfNotNull(time(h % 12, m), time(h % 12 + 12, m))
        }
        if (!take(twelve) { m ->
                val h = m.groupValues[1].toInt()
                if (h !in 1..12) null else time(h % 12 + (if (m.groupValues[3] == "p") 12 else 0), m.groupValues[2].ifEmpty { "0" }.toInt())?.let { listOf(it) }
            }) return unclear
        if (!take(clock) { m -> either(m.groupValues[1], m.groupValues[2]) }) return unclear
        if (!take(hour) { m -> either(m.groupValues[1].ifEmpty { m.groupValues[3] }, m.groupValues[2]) }) return unclear
        if (Regex("\\bnoon\\b").containsMatchIn(rest)) said += listOf(LocalTime.NOON)
        if (said.size > 1) return unclear

        val last = lastNight.containsMatchIn(sentence)
        if (last && named) return unclear
        val on = if (last) day.minusDays(1) else day
        val parts = Part.values().filter { Regex("\\b${it.name.lowercase()}\\b").containsMatchIn(sentence) }
        if (parts.size > 1) return unclear
        val part = parts.singleOrNull(); val times = said.singleOrNull().orEmpty()
        if (times.isEmpty() || part == null) return Said(on, times, part)
        val fits = times.filter { t ->
            when (part) { Part.MORNING -> t.hour < 12; Part.AFTERNOON -> t.hour in 12..18; Part.EVENING -> t.hour in 15..23; Part.NIGHT -> t.hour in 18..23 }
        }
        return if (fits.size == 1) Said(on, fits) else unclear
    }
}
