package com.familyhub.app.health

import java.util.Locale

/**
 * Strict reading of typed times of day ("08:00, 8:30 pm", "0800 2000"), used for medicine reminders (TIME-1..7).
 * A typed time is either read exactly as meant or reported in [Parsed.unread]; it is never silently turned into a different time
 * or dropped. Pure Kotlin so it is unit-tested without Android.
 */
object TimeText {
    data class Parsed(val times: List<Pair<Int, Int>>, val unread: List<String>) { val clean get() = unread.isEmpty() }

    // One explicit time: 4 digits (0800), h[:.]mm with optional am/pm, or h:mm / h with am/pm. A bare number is allowed only alone.
    private val token = Regex("""(?<![0-9])(?:([0-9]{4})(?![0-9])|([0-9]{1,2})(?:[:.]([0-9]{2}))?(?![0-9])(?:\s*(am|pm))?)""")

    private fun normalise(raw: String): String {
        val sb = StringBuilder()
        for (c in raw.lowercase(Locale.ROOT)) {
            val d = if (c.code > 127 && Character.isDigit(c)) Character.digit(c, 10) else -1
            sb.append(if (d >= 0) ('0' + d) else c)
        }
        return sb.toString().replace("a.m.", "am").replace("p.m.", "pm").replace("&", " ").replace(Regex("""\band\b"""), " ").trim().trimEnd('.').trim()
    }

    /** Reads one comma/semicolon separated fragment into explicit times, or null when any part is not understood. */
    private fun fragment(text: String): List<Pair<Int, Int>>? {
        if (text.isEmpty()) return emptyList()
        val matches = token.findAll(text).toList()
        if (matches.isEmpty()) return null
        // Everything between and around the tokens must be whitespace: a "-", a word or stray text means it is not a plain list of times.
        var pos = 0
        for (m in matches) { if (text.substring(pos, m.range.first).isNotBlank()) return null; pos = m.range.last + 1 }
        if (text.substring(pos).isNotBlank()) return null
        val out = ArrayList<Pair<Int, Int>>()
        for (m in matches) {
            val four = m.groupValues[1]; val hh = m.groupValues[2]; val mm = m.groupValues[3]; val ap = m.groupValues[4]
            val h: Int; val min: Int
            if (four.isNotEmpty()) {
                if (ap.isNotEmpty()) return null
                h = four.substring(0, 2).toInt(); min = four.substring(2).toInt()
            } else {
                var hv = hh.toInt(); min = if (mm.isEmpty()) 0 else mm.toInt()
                if (ap.isNotEmpty()) {
                    if (hv !in 1..12) return null                    // "13pm", "0am"
                    if (ap == "pm" && hv < 12) hv += 12
                    if (ap == "am" && hv == 12) hv = 0
                } else if (matches.size > 1 && mm.isEmpty()) return null // "8 9": several bare numbers are ambiguous
                h = hv
            }
            if (h !in 0..23 || min !in 0..59) return null
            out.add(h to min)
        }
        return out
    }

    fun parse(text: String): Parsed {
        val times = ArrayList<Pair<Int, Int>>(); val unread = ArrayList<String>()
        for (raw in text.split(",", ";", "/", "\n")) {
            val t = normalise(raw)
            if (t.isEmpty()) continue
            val f = fragment(t)
            if (f == null || f.isEmpty()) unread.add(raw.trim()) else times.addAll(f)
        }
        return Parsed(times.distinct().sortedWith(compareBy({ it.first }, { it.second })), unread)
    }

    fun format(h: Int, m: Int) = "%02d:%02d".format(Locale.ROOT, h, m)
    fun canonical(times: List<Pair<Int, Int>>) = times.distinct().sortedWith(compareBy({ it.first }, { it.second })).joinToString(", ") { format(it.first, it.second) }

    /** The reading the app used before this check (kept to find saved schedules whose meaning would differ). */
    fun legacyReading(text: String): List<Pair<Int, Int>> {
        val out = ArrayList<Pair<Int, Int>>()
        for (raw in text.split(",", ";", "/", "\n")) {
            val t = raw.trim().lowercase(Locale.US)
            if (t.isEmpty()) continue
            val pm = t.endsWith("pm") || t.endsWith("p.m."); val am = t.endsWith("am") || t.endsWith("a.m.")
            val parts = t.replace(Regex("[^0-9:.]"), "").replace('.', ':').split(":").filter { it.isNotEmpty() }
            val h0 = parts.getOrNull(0)?.toIntOrNull() ?: continue
            val m = parts.getOrNull(1)?.toIntOrNull() ?: 0
            var h = h0
            if (pm && h < 12) h += 12
            if (am && h == 12) h = 0
            if (h in 0..23 && m in 0..59) out.add(h to m)
        }
        return out.distinct().sortedWith(compareBy({ it.first }, { it.second }))
    }

    /** A saved schedule that must be looked at: some text is not understood, or it reads differently now than it did before. */
    fun needsReview(text: String): Boolean {
        if (text.isBlank()) return false
        val p = parse(text)
        return !p.clean || p.times != legacyReading(text)
    }

    /**
     * The times reminders are actually scheduled for (TIME-8). A saved schedule whose meaning changed with the strict
     * reading ([needsReview]) keeps ringing exactly as it did before until the person reviews and re-saves it, so no
     * reminder moves or disappears silently. Anything already clean uses the strict reading.
     */
    fun activeTimes(text: String): List<Pair<Int, Int>> = if (needsReview(text)) legacyReading(text) else parse(text).times
}
