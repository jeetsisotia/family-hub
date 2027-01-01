package com.familyhub.app.core.emoji

/** The outline drawn round a person or a thing on a photo. Points are parts of the photo's width and height (0 to 1). Pure Kotlin. */
object Cutout {
    data class P(val x: Float, val y: Float)
    /** Where the cut piece goes on the square sticker: photo pixels times [scale], then moved by [dx], [dy]. */
    data class Fit(val scale: Float, val dx: Float, val dy: Float)

    /** Points closer than [step] to the last one are left out, then corners are rounded once. Fewer than three points are no outline. */
    fun outline(drawn: List<P>, step: Float = 0.008f): List<P> {
        val kept = ArrayList<P>()
        for (p in drawn) { val q = P(p.x.coerceIn(0f, 1f), p.y.coerceIn(0f, 1f)); val l = kept.lastOrNull()
            if (l == null || (q.x - l.x) * (q.x - l.x) + (q.y - l.y) * (q.y - l.y) >= step * step) kept += q }
        if (kept.size < 3) return emptyList()
        return kept.indices.flatMap { i -> val a = kept[i]; val b = kept[(i + 1) % kept.size]
            listOf(P(a.x * .75f + b.x * .25f, a.y * .75f + b.y * .25f), P(a.x * .25f + b.x * .75f, a.y * .25f + b.y * .75f)) }
    }

    /** Large enough to be a sticker: a tap or a short line is not. */
    fun usable(o: List<P>): Boolean = o.size >= 6 && area(o) >= 0.004f
    fun area(o: List<P>): Float = kotlin.math.abs(o.indices.sumOf { i -> val a = o[i]; val b = o[(i + 1) % o.size]; (a.x * b.y - b.x * a.y).toDouble() }.toFloat()) / 2f

    fun whole() = listOf(P(0f, 0f), P(1f, 0f), P(1f, 1f), P(0f, 1f))
    fun circle(w: Int, h: Int): List<P> { val r = minOf(w, h) / 2f
        return (0 until 72).map { val t = it * Math.PI * 2 / 72; P(.5f + (Math.cos(t) * r / w).toFloat(), .5f + (Math.sin(t) * r / h).toFloat()) } }

    /** The piece as large as it fits into [side] with [edge] free all round, in the middle. */
    fun fit(o: List<P>, w: Int, h: Int, side: Int, edge: Float): Fit {
        val x0 = o.minOf { it.x } * w; val x1 = o.maxOf { it.x } * w; val y0 = o.minOf { it.y } * h; val y1 = o.maxOf { it.y } * h
        val s = minOf((side - 2 * edge) / maxOf(1f, x1 - x0), (side - 2 * edge) / maxOf(1f, y1 - y0))
        return Fit(s, side / 2f - (x0 + x1) / 2f * s, side / 2f - (y0 + y1) / 2f * s)
    }
}
