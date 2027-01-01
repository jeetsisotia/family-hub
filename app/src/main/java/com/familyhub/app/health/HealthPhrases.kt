package com.familyhub.app.health

import com.familyhub.app.ui.common.asciiDigits
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale

/**
 * Reads short health sentences on the phone. No Android and no network: tested by HealthPhrasesTest.
 * It offers something only for a plain statement of what happened. A question, a plan, a "not", an unknown date or a number that
 * is not clearly the reading gives nothing, and the person is told; a wrong reading is worse than none.
 */
object HealthPhrases {
    data class Found(val kind: String, val title: String, val day: LocalDate, val value: String = "", val flow: String = "",
        val symptoms: List<String> = emptyList(), val minutes: Int? = null, val count: Int? = null,
        /** For a medicine: the day and time said. */
        val said: SaidTime.Said? = null)

    /** [unclear] stays on the phone. [rest] may go to the AI. */
    data class Result(val found: List<Found>, val unclear: List<String>, val rest: String)

    private val otherPeriods = Regex("\\b(notice|grace|trial|probation|lock[- ]?in|waiting|warranty|return|refund|cooling|cooling[- ]off|free[- ]?look|school|class|time|billing|policy|statement|maturity|loan|tax|holding|booking|contract|interest[- ]free|moratorium)\\s+periods?\\b|\\bperiods?\\s+of\\s+\\d")
    private val healthWords = Regex(
        "\\b(periods?|menstrua\\w*|menses|chums|cramps?|weight|weigh\\w*|bp|blood pressure|sugar|glucose|pulse|" +
            "heart rate|spo2|oxygen|temperature|fever|slept|sleep|medicines?|tablets?|pills?|dose)\\b")
    /** Full stops (but not "63.5", "Rs." or "Dr."), semicolons, new lines and "then"/"also". */
    private val clauseSplit = Regex(
        "(?<![0-9]|rs|Rs|RS|dr|Dr|mr|Mr|mrs|Mrs|ms|Ms|no|No)\\.|(?<=[0-9])\\.(?![0-9])|[;\\n]+|\\s+(?:and then|also|then)\\s+")
    /** "8 a.m." is one word; its dots end no sentence. */
    private val dotted = Regex("(?i)(?<=\\d|\\d\\s)([ap])\\.\\s?m\\b\\.?")
    private val money = Regex("(\\brs\\.?|₹|\\binr|\\brupees?)\\s*\\d|\\d+\\s*(rs|rupees?|₹)\\b|\\b(expense|spent|paid|bill|bought)\\b")
    /** Shopping, tasks and reminders go to the AI even if they mention sugar or medicine. */
    private val everyday = Regex("\\b(shopping|buy|purchase|grocery|list|remind|reminder|task|todo|to-do|event|meeting|note|order)\\b")

    private val question = Regex("\\?|^(?:please\\s+|hey\\s+|sarah\\s+|and\\s+|but\\s+|so\\s+)*(what|whats|what's|when|whens|when's|why|how|who|which|where|is|are|am|was|were|do|does|did|can|could|should|shall|will|would|may|might|has|show|tell|give|suggest|recommend|plan|make|create|find|explain|compare|predict|calculate|help|if)\\b")
    private val notDone = Regex("\\b(not|never|no|without|forgot|forget|forgotten|missed|miss|skip|skipped|stop|avoid|cannot|cant|dont|didnt|havent|hasnt|wasnt|isnt|wont)\\b|n['’]t\\b")
    private val planned = Regex("\\b(tomorrow|tonight|later|will|going to|gonna|need to|have to|has to|want to|wants to|plan to|must|should|supposed to|goal|target|next (?:day|week|month|time)|soon|about to|let me|let's|lets)\\b")

    private val symptomWords = listOf(
        "Cramps" to "cramps?|cramping", "Headache" to "head ?aches?", "Mood swings" to "mood\\w*", "Bloating" to "bloat\\w*",
        "Back pain" to "back ?(?:pain|ache)", "Tired" to "tired|fatigued?|weak|weakness", "Acne" to "acne|pimples?", "Cravings" to "cravings?"
    ).map { (n, rx) -> n to Regex("\\b(?:$rx)\\b") }
    private val workoutWords = listOf(
        "Walk" to "walk(?:ed|ing)?", "Run" to "ran|run|running|jog(?:ged|ging)?", "Cycling" to "cycl(?:e|ed|ing)|bik(?:e|ed|ing)", "Yoga" to "yoga",
        "Gym" to "gym|workout|exercised?|weights|weight ?lifting|weight training", "Swimming" to "swim|swam|swimming", "Dance" to "danc(?:e|ed|ing)",
        "Sports" to "sports?|cricket|football|badminton|tennis"
    ).map { (n, rx) -> n to Regex("\\b(?:$rx)\\b") }
    private val notRunning = Regex("\\b(?:ran|run|running)\\s+(?:late|out|low|into|behind|short)\\b")
    private val numberWords = mapOf("a" to 1, "an" to 1, "one" to 1, "two" to 2, "three" to 3, "four" to 4, "five" to 5, "six" to 6)

    fun parse(text: String, medicines: List<String>, periodOngoing: Boolean, now: Long, zone: ZoneId = ZoneId.systemDefault()): Result {
        val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        val found = ArrayList<Found>(); val unclear = ArrayList<String>(); val rest = ArrayList<String>()
        for (c in text.asciiDigits().replace(dotted, "$1m").split(clauseSplit).map { it.trim() }.filter { it.isNotEmpty() }) {
            val l = c.lowercase(Locale.ROOT).replace(otherPeriods, " ").replace('’', '\'')
            val elsewhere = money.containsMatchIn(l) || everyday.containsMatchIn(l)
            val some = if (elsewhere) emptyList() else clause(l, medicines, periodOngoing, today, Instant.ofEpochMilli(now).atZone(zone).toLocalDateTime())
            when {
                some.isNotEmpty() -> found += some
                !elsewhere && (healthWords.containsMatchIn(l) || medicines.any { mentioned(it, l) }) -> unclear += c
                else -> rest += c
            }
        }
        return Result(found, unclear, rest.joinToString(". "))
    }

    private val months = listOf("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
    private const val MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"
    private val dayMonth = Regex("\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+$MONTH\\b")
    private val monthDay = Regex("\\b$MONTH\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b")
    private val daysAgo = Regex("\\b(\\d{1,3}|a|one|two|three|four|five|six)\\s*days?\\s*(?:ago|back)\\b")
    private val weekday = Regex("\\b(?:on|last|since|from)\\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b")
    private val vague = Regex("\\b(last|previous|past)\\s+(week|month|year|few|couple|\\d+)|\\b(weeks?|months?|years?)\\s+(ago|back)\\b|\\bthe other day\\b|\\b\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}\\b|\\b(usually|always|every|daily|average)\\b")

    /** The day meant, today when none is named, and the sentence without the date. Null when a day is meant that cannot be read. */
    private fun dated(l: String, today: LocalDate): Pair<LocalDate, String>? {
        if (vague.containsMatchIn(l)) return null
        fun past(day: String, month: String): LocalDate? = runCatching {
            val d = LocalDate.of(today.year, months.indexOf(month) + 1, day.toInt()); if (d.isAfter(today)) d.minusYears(1) else d
        }.getOrNull()
        dayMonth.find(l)?.let { m -> return past(m.groupValues[1], m.groupValues[2])?.let { it to l.replace(m.value, " ") } }
        monthDay.find(l)?.let { m -> return past(m.groupValues[2], m.groupValues[1])?.let { it to l.replace(m.value, " ") } }
        daysAgo.find(l)?.let { m ->
            val n = m.groupValues[1].let { it.toIntOrNull() ?: numberWords.getValue(it) }
            return today.minusDays(n.toLong()) to l.replace(m.value, " ")
        }
        if ("day before yesterday" in l) return today.minusDays(2) to l.replace("day before yesterday", " ")
        if (Regex("\\byesterday\\b").containsMatchIn(l)) return today.minusDays(1) to l.replace("yesterday", " ")
        weekday.find(l)?.let { m ->
            val want = DayOfWeek.valueOf(m.groupValues[1].uppercase(Locale.ROOT))
            val back = ((today.dayOfWeek.value - want.value + 7) % 7).let { if (it == 0) 7 else it }
            return today.minusDays(back.toLong()) to l.replace(m.value, " ")
        }
        return today to l
    }

    /** Between a word and its number only such words may stand; "weight lifting 30" is no weight. */
    private const val GAP = "(?:[\\s:=,()-]|\\b(?:is|was|were|reading|level|rate|value|now|today|this|morning|evening|afternoon|night|noon|came|came to|at|about|around|approx|approximately|currently|just|only|my|the|of|to|in|measured|checked|shows?|showed|with|and|has been|been)\\b)*"
    /** What makes a number something else than the reading. */
    private const val NOT_READING = "(?!\\d|[.,:/]\\d|\\s*(?:days?|weeks?|months?|years?|hours?|hrs?|h|min\\w*|mg|mcg|ml|g|gm|grams?|spoons?|tsp|cups?|tablets?|pills?|times|reps?|sets?|units?|am|pm)\\b)"
    private fun reading(word: String, number: String, after: String = "", percent: Boolean = false) =
        Regex("\\b(?:$word)\\b$GAP$number$NOT_READING${if (percent) "" else "(?!\\s*%)"}$after")

    private val pressure = Regex("\\b(?:bp|blood pressure)\\b$GAP(\\d{2,3})\\s*(?:/|over|by|-|\\s)\\s*(\\d{2,3})$NOT_READING")
    private val weight = reading("weight|weigh|weighs|weighed|weighing", "(\\d{1,3}(?:[.,]\\d{1,2})?)", "\\s*(kgs?|kilos?|kilograms?|lbs?|pounds?|stones?|st)?\\b")
    private val weightAlone = Regex("^$GAP(\\d{2,3}(?:[.,]\\d{1,2})?)\\s*(kgs?|kilos?|kilograms?|lbs?|pounds?)\\b$GAP(?:(?:body )?weight)?$GAP$")
    private const val MEAL = "(?:fasting|empty stomach|before food|before breakfast|after food|after meals?|after breakfast|after lunch|after dinner|after eating|post meal|post lunch|post dinner|pp|ppbs|fbs|random)"
    private val sugar = Regex("\\b(?:sugar|glucose|fbs|ppbs)\\b$GAP(?:$MEAL)?$GAP(\\d{1,3}(?:[.,]\\d{1,2})?)$NOT_READING(?!\\s*%)\\s*(mg/dl|mmol/l|mmol)?")
    private val fasting = Regex("\\b(fasting|empty stomach|before food|before breakfast|fbs)\\b")
    private val afterFood = Regex("\\b(after (?:food|meals?|breakfast|lunch|dinner|eating)|post (?:meal|lunch|dinner)|pp|ppbs)\\b")
    private val heart = reading("pulse(?: rate)?|heart ?(?:rate|beat)", "(\\d{2,3})")
    private val oxygen = reading("spo2|oxygen", "(\\d{2,3})", percent = true)
    private val warmth = reading("temperature|temp|fever", "(\\d{2,3}(?:[.,]\\d)?)", "\\s*(?:°|degrees?)?\\s*(c|f|celsius|fahrenheit)?\\b")
    private const val HOURS = "(\\d{1,2})(?:[.,](\\d{1,2}))?\\s*(?:h|hr|hrs|hours?)\\b(?:\\s*(?:and\\s*)?(\\d{1,2})\\s*(?:m|min|mins|minutes?)\\b)?"
    private val spoken = Regex("\\b(\\d{1,2})\\s+and\\s+(?:a\\s+)?half\\s+hours?\\b|\\b(\\d{1,2})\\s*hours?\\s+and\\s+a\\s+half\\b")
    private val clock = Regex("\\b(\\d{1,2}):(\\d{2})\\s*(?:h|hr|hrs|hours?)\\b")
    private val hours = Regex("(?<![\\d.,:])$HOURS")
    private val minutesOnly = Regex("(?<![\\d.,:])(\\d{1,3})\\s*(?:min|mins|minutes?)\\b")
    private val notDuration = Regex("^\\s*(ago|back|late|before|after|earlier)\\b")

    /** Minutes of the only duration in the sentence, or null when there is none or more than one. */
    private fun duration(l: String): Int? {
        val t = l.replace(spoken) { m -> "${m.groupValues[1].ifEmpty { m.groupValues[2] }}.5 hours" }
            .replace(clock) { m -> "${m.groupValues[1]} hours ${m.groupValues[2]} minutes" }
        val h = hours.findAll(t).toList()
        val m = if (h.isEmpty()) minutesOnly.findAll(t).toList() else minutesOnly.findAll(t).filter { x -> h.none { x.range.first in it.range } }.toList()
        val one = (h + m).singleOrNull() ?: return null
        if (notDuration.containsMatchIn(t.substring(one.range.last + 1))) return null
        if (h.isEmpty()) return one.groupValues[1].toInt()
        val (whole, part, extra) = one.destructured
        if (part.isNotEmpty() && extra.isNotEmpty() || (extra.toIntOrNull() ?: 0) > 59) return null
        return Math.round(((whole + "." + part.ifEmpty { "0" }).toDouble()) * 60).toInt() + (extra.toIntOrNull() ?: 0)
    }

    private fun clause(l: String, medicines: List<String>, ongoing: Boolean, today: LocalDate, now: java.time.LocalDateTime): List<Found> {
        if (question.containsMatchIn(l) || notDone.containsMatchIn(l) || planned.containsMatchIn(l)) return emptyList()
        val (day, t) = dated(l, today) ?: return emptyList()
        val out = ArrayList<Found>()

        val symptoms = symptomWords.filter { (_, rx) -> rx.containsMatchIn(t) }.map { it.first }
        val periodWord = Regex("\\b(periods?|menstrua\\w*|menses|chums)\\b").containsMatchIn(t)
        if (periodWord || (symptoms.isNotEmpty() && ongoing)) {
            if (Regex("\\b(late|delayed|due|early|expected|irregular|overdue|tracker)\\b").containsMatchIn(t)) return emptyList()
            val flow = when {
                Regex("\\bheavy\\b").containsMatchIn(t) -> "Heavy"
                Regex("\\b(medium|moderate|normal flow)\\b").containsMatchIn(t) -> "Medium"
                Regex("\\b(light|spotting)\\b").containsMatchIn(t) -> "Light"
                else -> ""
            }
            val ended = periodWord && Regex("\\b(end|ended|ends|stopped|over|finished|done)\\b").containsMatchIn(t)
            val started = periodWord && Regex("\\b(start|started|starts|began|begin|begun|got|came|come|first day|day 1|day one)\\b").containsMatchIn(t)
            return when {
                ended && started -> emptyList()
                ended -> listOf(Found("period_end", "Period ended", day, flow = flow, symptoms = symptoms))
                started || (!ongoing && flow.isNotEmpty()) -> listOf(Found("period", "Period started", day, flow = flow, symptoms = symptoms))
                ongoing && (flow.isNotEmpty() || symptoms.isNotEmpty()) -> listOf(Found("period_log", "Period symptoms", day, flow = flow, symptoms = symptoms))
                else -> emptyList()
            }
        }

        // A value the trends could not use is not offered.
        fun vital(kind: String, value: String) { if (VitalsTrend.formQuestion(kind, value) == null) out += Found("vital", kind, day, value = value) }
        fun dot(s: String) = s.replace(',', '.')
        pressure.find(t)?.let { vital("Blood pressure", it.groupValues[1] + "/" + it.groupValues[2]) }
        (weight.find(t) ?: weightAlone.find(t))?.let { m ->
            val unit = m.groupValues[2]
            when { unit.startsWith("st") -> Unit; unit.startsWith("lb") || unit.startsWith("pound") -> vital("Weight (kg)", dot(m.groupValues[1]) + " lb"); else -> vital("Weight (kg)", dot(m.groupValues[1])) }
        }
        sugar.find(t)?.let { m ->
            val mmol = m.groupValues[2].startsWith("mmol"); val n = dot(m.groupValues[1]); val low = (n.toDoubleOrNull() ?: 0.0) < 30
            // Fasting or after food must be said, and a small number only counts with its unit: neither is guessed.
            val kind = when { fasting.containsMatchIn(t) == afterFood.containsMatchIn(t) -> null; fasting.containsMatchIn(t) -> "Sugar fasting"; else -> "Sugar after food" }
            if (kind != null && (mmol || !low)) vital(kind, if (mmol) "$n mmol/L" else n)
        }
        heart.find(t)?.let { vital("Heart rate", it.groupValues[1]) }
        oxygen.find(t)?.let { vital("SpO2 (%)", it.groupValues[1]) }
        warmth.find(t)?.let { m ->
            val n = dot(m.groupValues[1]); val unit = m.groupValues[2].take(1).uppercase(Locale.ROOT)
            if (n.toDouble() in 30.0..45.0 || n.toDouble() in 86.0..113.0) vital("Temperature", if (unit.isEmpty()) n else "$n $unit")
        }
        val length = duration(t)
        val slept = Regex("\\b(slept|sleep)\\b").containsMatchIn(t)
        if (slept && length != null && length in 1..1440) {
            vital("Sleep (hours)", java.math.BigDecimal(length).divide(java.math.BigDecimal(60), 2, java.math.RoundingMode.HALF_UP).stripTrailingZeros().toPlainString())
        }

        Regex("\\b(\\d{1,2}|a|an|one|two|three|four|five|six)\\s*(?:glass(?:es)?|cups?|bottles?)\\s*(?:of\\s*)?water\\b").find(t)?.let {
            val n = it.groupValues[1].toIntOrNull() ?: numberWords.getValue(it.groupValues[1])
            if (n in 1..30) out += Found("water", "Water", day, count = n)
        }
        if (!slept && length != null && length in 1..600 && !notRunning.containsMatchIn(t))
            workoutWords.firstOrNull { (_, rx) -> rx.containsMatchIn(t) }?.let { out += Found("workout", it.first, day, minutes = length) }

        if (Regex("\\b(took|taken|had|take)\\b").containsMatchIn(t)) {
            // "since Monday" is more than one day.
            val said = SaidTime.read(t, day, t != l, now).let { if (sinceDay.containsMatchIn(l)) it.copy(clear = false) else it }
            medicines.filter { named(it, t) }.distinctBy { it.lowercase(Locale.ROOT) }.forEach { out += Found("medicine_taken", it, said.day, said = said) }
        }
        return out
    }

    private val sinceDay = Regex("\\b(?:since|from)\\s+(?:mon|tues|wednes|thurs|fri|satur|sun)day\\b")
    private val timeWord = Regex("hours?|hrs?|minutes?|mins?|days?|am|pm|o'clock")
    private fun words(s: String) = s.lowercase(Locale.ROOT).split(Regex("[^\\p{L}\\p{N}.]+")).filter { it.isNotEmpty() }
    private val doseWord = Regex("(?:\\d[\\d.]*)?(?:mg|mcg|ml|g|iu|k)?|tablets?|tabs?|capsules?|caps?|syrup|drops?|injection|cream|\\d[\\d.]*[a-z]{0,4}")

    private fun mustHave(title: String) = words(title).let { name -> name.filterNot { doseWord.matches(it) }.ifEmpty { name } }
    /** Its name is there, whatever the strength: enough to keep the sentence on the phone. */
    private fun mentioned(title: String, l: String) = mustHave(title).let { it.isNotEmpty() && words(l).containsAll(it) }

    /**
     * Whether the sentence names this medicine. Every word of its name must be there; only its strength ("650", "50 mcg", "tablet") may
     * be left out, and another strength is another medicine. So "vitamin c" is never "Vitamin D".
     */
    private fun named(title: String, l: String): Boolean {
        val name = words(title); val said = words(l)
        if (!mentioned(title, l)) return false
        val must = mustHave(title)
        val next = said.getOrNull(said.indexOf(must.last()) + 1).orEmpty()
        // "Vitamin D 20 minutes ago": a time, not a strength.
        if (timeWord.matches(said.getOrNull(said.indexOf(must.last()) + 2).orEmpty())) return true
        return !Regex("\\d{2,}[\\d.]*(?:mg|mcg|ml|k)?").matches(next) || name.any { it.takeWhile { c -> c.isDigit() || c == '.' } == next.takeWhile { c -> c.isDigit() || c == '.' } }
    }
}
