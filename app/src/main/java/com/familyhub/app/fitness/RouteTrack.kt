package com.familyhub.app.fitness

import com.familyhub.app.safety.SafetyLogic
import java.util.Locale

/** One position from the phone's GPS. [at] is on the clock that keeps counting while the phone sleeps. [speed] = metres per second as the GPS measured it, if it did. [hpa] = air pressure at that moment, on phones with the sensor. */
data class RouteFix(val lat: Double, val lng: Double, val accuracyM: Double, val at: Long, val speed: Double? = null, val hpa: Double? = null)

/** What the answer to a save means. It can come much later when there is no connection. */
enum class SaveAnswer {
    /** The recording as it was saved: it is cleared. */
    CLEARED,
    /** The person went on: the recording stays, and its next save writes the same workout. */
    PART,
    /** The person deleted the recording, but the save was already on its way. */
    DELETED,
    /** An earlier save had cleared it. */
    ALREADY;

    companion object {
        /** [same] = nothing changed since the save. [openId] and [deletedId] = the recording there is now and the one last deleted, 0 if none. */
        fun of(same: Boolean, savedId: Long, openId: Long, deletedId: Long) = when {
            same -> CLEARED
            deletedId == savedId -> DELETED
            openId == savedId -> PART
            else -> ALREADY
        }
    }
}

/** [stored] = the activity name in the workout log. [maxSpeed] = metres per second that nobody passes; a faster jump is a GPS error. */
enum class RouteKind(val stored: String, val maxSpeed: Double) { WALK("Walk", 4.0), RUN("Run", 10.0), RIDE("Cycling", 25.0) }

/**
 * Distance of a walk, run or ride from GPS positions (pure Kotlin). It counts only what was measured: poor positions, impossible jumps and
 * the way made without a signal are left out, never guessed. Only the last positions are held, in memory.
 */
data class RouteTrack(
    val kind: RouteKind,
    val meters: Double = 0.0,
    /** Active time at which each whole kilometre was reached. */
    val splits: List<Long> = emptyList(),
    /** Time without a usable position while recording. */
    val lostMs: Long = 0L,
    /** Null = this phone did not measure it. */
    val climb: RouteClimb? = null,
    private val anchor: RouteFix? = null,
    private val last: RouteFix? = null,
    private val lastActive: Long = 0L,
    private val anchorActive: Long = 0L,
    /** A position that did not fit; two more that fit to it mean the phone really is there. */
    private val odd: RouteFix? = null,
    private val oddCount: Int = 0,
    /** The last step was counted, so the few metres up to a stop belong to the way too. */
    private val moving: Boolean = false,
    /** Metres since [anchor] by the measured speed; null when a position came without one. */
    private val bySpeed: Double? = 0.0,
) {
    /** When the last usable position came, or null before the first one. */
    val lastFixAt: Long? get() = last?.at

    /** The last place the way was measured to. */
    val place: RouteFix? get() = anchor

    /** [active] = time recorded so far, without pauses. */
    fun add(fix: RouteFix, active: Long): RouteTrack {
        val next = way(fix, active)
        if (next === this || next.last !== fix) return next
        val before = last
        val whole = before != null && fix.at - before.at <= GAP_MS && !tooFast(before, fix)
        val climbed = if (whole) climb else climb?.cut()
        return next.copy(climb = if (fix.hpa == null) climbed else (climbed ?: RouteClimb()).add(fix.hpa, if (whole) (fix.at - before!!.at) / 1000.0 else 0.0))
    }

    private fun way(fix: RouteFix, active: Long): RouteTrack {
        if (!fix.lat.isFinite() || !fix.lng.isFinite() || !(fix.accuracyM > 0 && fix.accuracyM <= MAX_ERROR_M)) return this
        val before = last ?: return from(fix, active, lostMs + active - lastActive)
        val since = fix.at - before.at
        if (since <= 0) return this
        if (since > GAP_MS) return from(fix, active, lostMs + (active - lastActive).coerceAtLeast(0L))
        if (tooFast(before, fix)) {
            val fits = odd != null && fix.at > odd.at && !tooFast(odd, fix)
            if (fits && oddCount >= 2) return from(fix, active, lostMs + (active - lastActive).coerceAtLeast(0L))
            return copy(odd = fix, oddCount = if (fits) oddCount + 1 else 1)
        }
        val start = anchor ?: fix
        val stopped = fix.speed != null && fix.speed < STANDING
        val speeds = if (bySpeed == null || fix.speed == null) null else if (stopped) bySpeed else bySpeed + fix.speed * since / 1000
        val line = SafetyLogic.distanceM(start.lat, start.lng, fix.lat, fix.lng)
        // The positions show that the phone moved. How far is taken from the measured speed when there is one: position errors make a zigzag
        // that is longer than the way, and a straight line cuts the corners. It never counts more than twice the line.
        // A phone that says "standing" while it is clearly somewhere else does not measure speed; then the line counts.
        val wrongSpeed = stopped && line >= maxOf(FAR_M, 2 * (start.accuracyM + fix.accuracyM))
        val step = if (wrongSpeed) line else speeds?.coerceAtMost(line * 2) ?: line
        // Standing still, positions wander: without the measured speed, half an hour on a bench would look like a walk of some hundred metres.
        if (stopped && !moving && !wrongSpeed) return copy(anchorActive = active, last = fix, lastActive = active, odd = null, oddCount = 0)
        if (!stopped && line < maxOf(MIN_STEP_M, (start.accuracyM + fix.accuracyM) / 2)) return copy(last = fix, lastActive = active, odd = null, oddCount = 0, bySpeed = speeds)
        val total = meters + step
        val reached = (splits.size + 1..(total / 1000).toInt()).map { km -> anchorActive + ((active - anchorActive) * ((km * 1000 - meters) / step)).toLong() }
        return copy(meters = total, splits = splits + reached, anchor = fix, anchorActive = active, last = fix, lastActive = active, odd = null, oddCount = 0, moving = !stopped, bySpeed = 0.0)
    }

    /** At a pause: the way made until recording goes on is not counted. */
    fun pause(active: Long): RouteTrack = copy(anchor = null, last = null, lastActive = active, odd = null, oddCount = 0, moving = false, bySpeed = 0.0, climb = climb?.cut(),
        lostMs = lostMs + last.let { if (it == null) active - lastActive else (active - lastActive).takeIf { gap -> gap > GAP_MS } ?: 0L }.coerceAtLeast(0L))

    private fun from(fix: RouteFix, active: Long, lost: Long) = copy(anchor = fix, last = fix, anchorActive = active, lastActive = active, lostMs = lost.coerceAtLeast(0L), odd = null, oddCount = 0, moving = false, bySpeed = 0.0)
    private fun tooFast(a: RouteFix, b: RouteFix) = (SafetyLogic.distanceM(a.lat, a.lng, b.lat, b.lng) - (a.accuracyM + b.accuracyM) / 2) / ((b.at - a.at) / 1000.0) > kind.maxSpeed

    /** Seconds for one kilometre, or null while too little was measured. */
    fun secondsPerKm(active: Long): Long? = if (meters < 100 || active - lostMs <= 0) null else ((active - lostMs) / meters).toLong()

    /** "6:05 per km" on foot, "18.4 km/h" on a bicycle; only over the time with a signal. */
    fun paceText(active: Long): String? = secondsPerKm(active)?.let { s ->
        if (kind == RouteKind.RIDE) String.format(Locale.ENGLISH, "%.1f km/h", meters * 3600.0 / (active - lostMs)) else clock(s * 1000) + " per km"
    }

    /** For the workout log. */
    fun note(active: Long): String = listOfNotNull(
        km(meters) + " in " + clock(active) + (paceText(active)?.let { ", $it" } ?: ""),
        splits.takeIf { it.isNotEmpty() }?.let { s -> "Each km: " + s.mapIndexed { i, t -> clock(t - (if (i == 0) 0L else s[i - 1])) }.joinToString(", ") },
        climb?.text,
        lostMs.takeIf { it >= 60_000 }?.let { "No GPS for ${it / 60_000} min; that part is not in the distance" },
    ).joinToString(". ")

    /** Totals only: no position is ever written. */
    fun encode(): String = listOf(kind.name, meters, lostMs, lastActive, splits.joinToString(","), climb?.let { "${it.up},${it.down}" }.orEmpty()).joinToString(";")

    companion object {
        const val MAX_ERROR_M = 30.0
        const val MIN_STEP_M = 10.0
        const val GAP_MS = 30_000L
        const val FAR_M = 40.0
        /** Slower than the slowest walk. */
        const val STANDING = 0.3

        fun decode(text: String?): RouteTrack? {
            val p = text?.split(";")?.takeIf { it.size == 6 } ?: return null
            val kind = RouteKind.entries.firstOrNull { it.name == p[0] } ?: return null
            val meters = p[1].toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0 } ?: return null
            val splits = if (p[4].isEmpty()) emptyList() else p[4].split(",").map { it.toLongOrNull() ?: return null }
            val climb = if (p[5].isEmpty()) null else p[5].split(",").map { it.toDoubleOrNull()?.takeIf { m -> m.isFinite() && m >= 0 } ?: return null }.takeIf { it.size == 2 }?.let { RouteClimb(it[0], it[1]) } ?: return null
            return RouteTrack(kind, meters, splits, p[2].toLongOrNull()?.takeIf { it >= 0 } ?: return null, climb, lastActive = p[3].toLongOrNull()?.takeIf { it >= 0 } ?: return null)
        }

        fun km(meters: Double): String = String.format(Locale.ENGLISH, "%.2f km", Math.floor(meters / 10) / 100)
        fun clock(ms: Long): String {
            val s = ms.coerceAtLeast(0L) / 1000
            return if (s >= 3600) String.format(Locale.ENGLISH, "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) else String.format(Locale.ENGLISH, "%d:%02d", s / 60, s % 60)
        }
    }
}
