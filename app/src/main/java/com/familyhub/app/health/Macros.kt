package com.familyhub.app.health

/** Protein, carbs and fat in grams (pure Kotlin, tested by MacrosTest); null = not known, which is not zero. Typed or taken from the packet's data, never estimated. */
data class Macros(val protein: Double? = null, val carbs: Double? = null, val fat: Double? = null) {
    val list: List<Double?> get() = listOf(protein, carbs, fat)
    val known: Boolean get() = list.any { it != null }

    /** "Protein 12 g, carbs 40.5 g"; "" when nothing is known. */
    fun text(): String = NAMES.zip(list).mapNotNull { (n, v) -> v?.let { "$n ${grams(it)}" } }.joinToString(", ").replaceFirstChar { it.uppercase() }

    /** What [amount] g or ml hold when these are the values of 100. */
    fun eaten(amount: Double): Macros = of(list.map { v -> v?.let { Math.round(it * amount / 10.0) / 10.0 } })
    fun fields(): Map<String, Any?> = KEYS.zip(list).toMap()

    /** One of the three over several meals. [without] = meals that do not say it. */
    data class Total(val name: String, val grams: Double, val without: Int, val target: Int?) {
        fun text(): String = "$name: ${grams(grams)}" + (target?.let { " of $it g" } ?: "") +
            if (without == 0) "" else ", not known for $without ${if (without == 1) "meal" else "meals"}"
    }

    companion object {
        val KEYS = listOf("proteinG", "carbsG", "fatG")
        private val NAMES = listOf("protein", "carbs", "fat")
        const val MAX = 1000
        private fun of(v: List<Double?>) = Macros(v[0], v[1], v[2])
        private fun valid(v: Double?) = v?.takeIf { it.isFinite() && it >= 0 && it <= MAX }
        fun grams(v: Double): String = (Math.round(v * 10) / 10.0).let { if (it % 1.0 == 0.0) "${it.toInt()}" else "$it" } + " g"

        fun read(r: Map<String, Any?>): Macros = of(KEYS.map { valid((r[it] as? Number)?.toDouble()) })

        /** A typed value: null = cannot be read. Empty is "not known" and is no mistake. */
        fun typed(t: String): Double? = valid(t.trim().replace(',', '.').toDoubleOrNull())

        /** The database's values for 100 g or ml. 100 g cannot hold more than 100 g, so then none of them is used. */
        fun per100(protein: Any?, carbs: Any?, fat: Any?): Macros {
            val v = listOf(protein, carbs, fat).map { (it as? Number)?.toDouble() ?: (it as? String)?.trim()?.toDoubleOrNull() }
            // Labels are rounded, so a little over 100 together is possible.
            return if (v.filterNotNull().any { !it.isFinite() || it < 0 || it > 100 } || v.filterNotNull().sum() > 103) Macros() else of(v)
        }

        fun totals(meals: List<Macros>, targets: List<Int?>): List<Total> = NAMES.indices.map { i ->
            Total(NAMES[i].replaceFirstChar { it.uppercase() }, meals.sumOf { it.list[i] ?: 0.0 }, meals.count { it.list[i] == null }, targets.getOrNull(i)?.takeIf { it > 0 })
        }
    }
}
