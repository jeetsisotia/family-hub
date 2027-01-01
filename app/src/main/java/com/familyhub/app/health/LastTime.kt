package com.familyhub.app.health

/**
 * What the person did the last time, from their own saved gym workouts: the sets of one exercise, and the earlier workout of the same
 * name. Only saved numbers are repeated; nothing is suggested. Pure Kotlin, tested by LastTimeTest.
 */
object LastTime {
    data class Sets(val atMillis: Long, val sets: List<Pair<Double, Int>>)

    private fun n(m: Map<*, *>, k: String) = (m[k] as? Number)?.toDouble()
    private fun same(a: String, b: String) = a.trim().replace(Regex("\\s+"), " ").equals(b.trim().replace(Regex("\\s+"), " "), true)
    /** Workouts are saved with their day only, so two of one day are told apart by when they were saved. */
    private val order = compareBy<Map<String, Any?>>({ n(it, "dateMillis") ?: 0.0 }, { n(it, "createdAt") ?: 0.0 }, { it["id"].toString() })

    private fun sets(r: Map<String, Any?>, exercise: String): List<Pair<Double, Int>> = (r["gymSets"] as? List<*>).orEmpty().mapNotNull { e ->
        val m = e as? Map<*, *> ?: return@mapNotNull null
        val w = n(m, "weight"); val reps = n(m, "reps")
        if (!same(m["exercise"] as? String ?: "", exercise) || w == null || !w.isFinite() || w < 0 || reps == null || reps !in 1.0..1000.0 || reps % 1.0 != 0.0) null else w to reps.toInt()
    }

    /** [own] are the person's own workouts; [exceptId] is the one going on, which may be saved already. Days after [dayEnd] do not count. */
    fun of(own: List<Map<String, Any?>>, exercise: String, exceptId: String, dayEnd: Long): Sets? =
        own.filter { it["isDeleted"] != true && it["id"] != exceptId && (n(it, "dateMillis") ?: 0.0) in 1.0..dayEnd.toDouble() }
            .sortedWith(order).asReversed().firstNotNullOfOrNull { r -> sets(r, exercise).takeIf { it.isNotEmpty() }?.let { Sets(n(r, "dateMillis")!!.toLong(), it) } }

    /** The name a workout was saved under ("Push: Bench press, Dip"), or null when it has none or is an unnamed one. */
    private fun name(r: Map<String, Any?>) = (r["notes"] as? String)?.substringBefore(":", "")?.trim()?.takeIf { it.isNotEmpty() && !it.equals("Workout", true) }

    /** The volume of the workout before [rec] with the same name; null = there is none to compare with. */
    fun volumeBefore(own: List<Map<String, Any?>>, rec: Map<String, Any?>): Double? {
        val name = name(rec) ?: return null
        return own.filter { it["isDeleted"] != true && it["id"] != rec["id"] && name(it)?.let { o -> same(o, name) } == true && order.compare(it, rec) < 0 }
            .maxWithOrNull(order)?.let { n(it, "volumeKg") }?.takeIf { it.isFinite() && it > 0 }
    }
}
