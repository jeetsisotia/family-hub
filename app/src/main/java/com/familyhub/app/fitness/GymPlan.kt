package com.familyhub.app.fitness

/** A gym plan the person made. Kept as a private entry of their own. Pure Kotlin, tested by GymPlanTest. [id] is empty until it is saved. */
data class GymPlan(val id: String, val name: String, val exercises: List<GymDraft.Exercise>) {
    val problem: String? get() = when {
        clean(name, NAME).isEmpty() -> "Give the plan a name."
        exercises.isEmpty() -> "Add at least one exercise."
        else -> null
    }
    val items: List<Pair<String, String>> get() = exercises.map { it.name to it.target }

    fun named(text: String) = copy(name = text.filterNot { it.isISOControl() }.take(NAME))
    fun add(exercise: String): GymPlan = clean(exercise, NAME).let { n ->
        if (n.isEmpty() || exercises.size >= MAX || exercises.any { it.name.equals(n, true) }) this else copy(exercises = exercises + GymDraft.Exercise(n))
    }
    val joined: Set<String> get() = exercises.filter { it.joined }.map { it.name }.toSet()
    fun join(i: Int) = copy(exercises = exercises.joinedAt(i))
    /** When the first of a superset goes, the next one does not join a stranger above it. */
    fun remove(i: Int) = copy(exercises = exercises.mapIndexed { n, e -> if (n == i + 1 && e.joined && !exercises[i].joined) e.copy(joined = false) else e }.filterIndexed { n, _ -> n != i }.firstFree())
    fun up(i: Int): GymPlan = if (i !in 1 until exercises.size) this else copy(exercises = exercises.toMutableList().apply { add(i - 1, removeAt(i)) }
        // Moving one parts it from its neighbours; joined again only by the person.
        .mapIndexed { n, e -> if (n in i - 1..i + 1 && e.joined) e.copy(joined = false) else e })
    fun target(i: Int, text: String) = copy(exercises = exercises.mapIndexed { n, e -> if (n == i) e.copy(target = text.filterNot { it.isISOControl() }.take(TARGET)) else e })

    fun fields(now: Long): Map<String, Any?> = mapOf("type" to TYPE, "title" to clean(name, NAME), "updatedAt" to now,
        "exercises" to exercises.map { mapOf("name" to it.name, "target" to it.target.trim()) + (if (it.joined) mapOf("joined" to true) else emptyMap()) })

    /** One text, so that the page keeps it when Android rebuilds it. */
    fun write(): String = (listOf(id, name) + exercises.flatMap { listOf((if (it.joined) JOINED else "") + it.name, it.target) }).joinToString("\n")

    companion object {
        const val TYPE = "gym_plan"; const val NAME = 80; const val TARGET = 40; const val MAX = 40
        /** Cannot be typed: names have no control characters. */
        private const val JOINED = "\u0001"
        private fun clean(s: String, max: Int) = s.map { if (it.isISOControl()) ' ' else it }.joinToString("").trim().take(max).trim()

        fun read(text: String): GymPlan? = text.split("\n").takeIf { it.size >= 2 && it.size % 2 == 0 }?.let { l ->
            GymPlan(l[0], l[1], l.drop(2).chunked(2).map { GymDraft.Exercise(it[0].removePrefix(JOINED), it[1], it[0].startsWith(JOINED)) }) }

        /** Null when it is not such an entry or nothing in it can be read. */
        fun of(rec: Map<String, Any?>): GymPlan? {
            val id = rec["id"] as? String ?: return null
            if (rec["type"] != TYPE || rec["isDeleted"] == true || id.isBlank()) return null
            val list = (rec["exercises"] as? List<*>).orEmpty().mapNotNull { e ->
                val m = e as? Map<*, *> ?: return@mapNotNull null
                clean(m["name"] as? String ?: "", NAME).takeIf { it.isNotEmpty() }?.let { GymDraft.Exercise(it, clean(m["target"] as? String ?: "", TARGET), m["joined"] == true) }
            }.distinctBy { it.name }.take(MAX).firstFree()
            return if (list.isEmpty()) null else GymPlan(id, clean(rec["title"] as? String ?: "", NAME).ifEmpty { "My plan" }, list)
        }

        /** A new plan from the sets of a saved workout, in the order they were done: "3×8", or "3×8–10" when the reps differed. Weights are not taken over. */
        fun fromSets(name: String, sets: List<Map<*, *>>): GymPlan {
            val by = LinkedHashMap<String, MutableList<Int>>()
            for (s in sets) {
                val n = clean(s["exercise"] as? String ?: "", NAME); val r = (s["reps"] as? Number)?.toInt() ?: 0
                if (n.isNotEmpty()) by.getOrPut(n) { ArrayList() }.add(r)
            }
            return GymPlan("", clean(name, NAME), by.entries.take(MAX).map { (n, all) ->
                val reps = all.filter { it > 0 }
                GymDraft.Exercise(n, if (reps.size != all.size) if (all.size == 1) "1 set" else "${all.size} sets" else "${all.size}×${reps.min()}" + if (reps.min() == reps.max()) "" else "–${reps.max()}")
            })
        }
    }
}
