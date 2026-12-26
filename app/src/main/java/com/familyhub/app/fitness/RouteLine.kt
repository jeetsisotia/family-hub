package com.familyhub.app.fitness

import kotlin.math.cos

/** A place of a kept route. [at] = recorded time without pauses. [joined] = false after a pause or a gap: no line is drawn to it. */
data class RoutePoint(val lat: Double, val lng: Double, val at: Long, val joined: Boolean)

/** A route as it is kept on this phone (pure Kotlin). [meters] and [ms] are the saved totals, null while the recording is not finished. */
data class RouteLine(val kind: RouteKind, val points: List<RoutePoint>, val meters: Double? = null, val ms: Long? = null) {
    /** Time of the last place. */
    val end: Long get() = points.lastOrNull()?.at ?: 0L

    /** Places as x, y between 0 and 1 in a square, north up, with the true shape. */
    fun shape(): List<Pair<Double, Double>> {
        if (points.isEmpty()) return emptyList()
        // Counted from the first place, so a route across the 180th meridian stays in one piece.
        val lng = points.map { p -> (p.lng - points[0].lng).let { if (it > 180) it - 360 else if (it < -180) it + 360 else it } }
        val wide = cos(Math.toRadians((points.minOf { it.lat } + points.maxOf { it.lat }) / 2))
        val x = lng.map { it * wide }; val y = points.map { -it.lat }
        val size = maxOf(x.max() - x.min(), y.max() - y.min())
        if (size <= 0) return points.map { 0.5 to 0.5 }
        val left = (x.max() + x.min()) / 2; val top = (y.max() + y.min()) / 2
        return x.indices.map { 0.5 + (x[it] - left) / size to 0.5 + (y[it] - top) / size }
    }

    /** For the replay: the last place reached at [time], and how far (0 to 1) on the way to the next one; 0 when no line leads there. */
    fun reached(time: Long): Pair<Int, Double>? {
        if (points.isEmpty()) return null
        val i = points.indexOfLast { it.at <= time }.coerceAtLeast(0)
        val next = points.getOrNull(i + 1)?.takeIf { it.joined && it.at > points[i].at } ?: return i to 0.0
        return i to ((time - points[i].at).toDouble() / (next.at - points[i].at)).coerceIn(0.0, 1.0)
    }

    companion object {
        fun head(kind: RouteKind) = "route1;${kind.name}\n"
        fun line(p: RoutePoint) = "${p.lat};${p.lng};${p.at};${if (p.joined) 1 else 0}\n"
        fun total(meters: Double, ms: Long) = "total;$meters;$ms\n"

        /** Null = not a route. A line cut off when the phone went out is left out. */
        fun read(text: String): RouteLine? {
            val whole = text.substringBeforeLast("\n", "").split("\n")
            val kind = whole.first().split(";").takeIf { it.size == 2 && it[0] == "route1" }?.let { h -> RouteKind.entries.firstOrNull { it.name == h[1] } } ?: return null
            val points = ArrayList<RoutePoint>(); var meters: Double? = null; var ms: Long? = null; var broken = false
            for (l in whole.drop(1)) {
                val p = l.split(";")
                if (p.size == 3 && p[0] == "total") { meters = p[1].toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0 }; ms = p[2].toLongOrNull()?.takeIf { it >= 0 }; continue }
                val lat = p[0].toDoubleOrNull()?.takeIf { it in -90.0..90.0 }; val lng = p.getOrNull(1)?.toDoubleOrNull()?.takeIf { it in -180.0..180.0 }
                val at = p.getOrNull(2)?.toLongOrNull()?.takeIf { it >= (points.lastOrNull()?.at ?: 0L) }
                // Nothing is drawn across a line that could not be read.
                if (p.size != 4 || lat == null || lng == null || at == null) { broken = true; continue }
                points += RoutePoint(lat, lng, at, p[3] == "1" && !broken && points.isNotEmpty()); broken = false
            }
            return RouteLine(kind, points, meters, ms)
        }
    }
}
