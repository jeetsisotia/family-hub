package com.familyhub.app.health

/** Earlier meals to add again (pure Kotlin, tested by MealsAgainTest). The same food with other amounts or values is a meal of its own; nothing is merged or averaged. */
object MealsAgain {
    data class Meal(val title: String, val meal: String, val kcal: Double?, val macros: Macros, val notes: String, val times: Int, val last: Long) {
        /** "Lunch, 320 kcal, protein 12 g", for the list. */
        fun text(): String = listOf(meal, kcal?.takeIf { it > 0 }?.let { "${Math.round(it)} kcal" }.orEmpty(), macros.text().replaceFirstChar { it.lowercase() }).filter { it.isNotEmpty() }.joinToString(", ")
        /** What a new entry of it holds; the day is the caller's. */
        fun fields(): Map<String, Any?> = mapOf("title" to title, "meal" to meal, "kcal" to kcal, "notes" to notes) + macros.fields().filterValues { it != null }
    }

    private fun text(r: Map<String, Any?>, k: String) = (r[k] as? String).orEmpty().trim()

    /** The latest first. [search] looks in the name; every word must be there. */
    fun list(own: Collection<Map<String, Any?>>, search: String = ""): List<Meal> {
        val words = search.lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
        return own.filter { it["isDeleted"] != true && text(it, "title").isNotEmpty() && it["dateMillis"] is Number }
            .groupBy { r -> listOf(text(r, "title").lowercase(), text(r, "meal"), (r["kcal"] as? Number)?.toDouble()?.takeIf { it.isFinite() && it >= 0 }, Macros.read(r), text(r, "notes")) }
            .map { (k, same) -> val r = same.maxByOrNull { (it["dateMillis"] as Number).toLong() }!!
                Meal(text(r, "title"), text(r, "meal"), k[2] as Double?, k[3] as Macros, text(r, "notes"), same.size, (r["dateMillis"] as Number).toLong()) }
            .filter { m -> words.all { it in m.title.lowercase() } }
            .sortedWith(compareByDescending<Meal> { it.last }.thenBy { it.title })
    }
}
