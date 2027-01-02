package com.familyhub.app.family

/** Where the vehicle stands (pure Kotlin, tested by ParkingTest). One place, kept on the phone as one line of text. */
object Parking {
    const val MAX_NOTE = 120
    /** [lat] and [lng] are both there or both null. [accuracy] in metres, as the phone said. */
    data class Spot(val at: Long, val note: String, val lat: Double? = null, val lng: Double? = null, val accuracy: Double? = null) {
        val placed: Boolean get() = lat != null && lng != null
    }

    fun clean(note: String): String = note.replace(Regex("[\\s\\p{Cntrl}]+"), " ").trim().take(MAX_NOTE).trim()

    /** Null when there is nothing to find the vehicle by. An impossible position counts as none. */
    fun spot(at: Long, note: String, lat: Double?, lng: Double?, accuracy: Double?): Spot? {
        val ok = lat != null && lng != null && lat.isFinite() && lng.isFinite() && lat in -90.0..90.0 && lng in -180.0..180.0 && !(lat == 0.0 && lng == 0.0)
        val text = clean(note)
        return if (!ok && text.isEmpty()) null else Spot(at, text, if (ok) lat else null, if (ok) lng else null, if (ok) accuracy?.takeIf { it.isFinite() && it > 0 } else null)
    }

    fun encode(s: Spot): String = listOf(s.at, s.lat ?: "", s.lng ?: "", s.accuracy ?: "", s.note).joinToString("|")
    fun decode(text: String?): Spot? {
        val p = text.orEmpty().split("|", limit = 5)
        if (p.size < 5) return null
        return spot(p[0].toLongOrNull() ?: return null, p[4], p[1].toDoubleOrNull(), p[2].toDoubleOrNull(), p[3].toDoubleOrNull())
    }

    /** How near the kept position is, rounded up, so it never sounds more exact than it was. */
    fun nearText(s: Spot): String {
        if (!s.placed) return "No position was kept, only your note."
        val m = s.accuracy ?: return "How exact the position is was not said."
        return if (m <= 1000) "Position within about ${(Math.ceil(m / 5.0) * 5).toInt()} m" else "Position only within about ${Math.ceil(m / 1000.0).toInt()} km. Add a note to find it."
    }
    /** "5 min ago", "3 h 20 min ago", "2 days ago". */
    fun since(at: Long, now: Long): String {
        val min = ((now - at) / 60_000).coerceAtLeast(0)
        return when {
            min < 1 -> "just now"
            min < 60 -> "$min min ago"
            min < 24 * 60 -> "${min / 60} h" + (if (min % 60 > 0) " ${min % 60} min" else "") + " ago"
            else -> (min / 1440).let { if (it == 1L) "1 day ago" else "$it days ago" }
        }
    }
}
