package com.familyhub.app.health

/** Drinks other than water, by kind and amount (pure Kotlin, tested by DrinksTest). It only adds up what was noted: no advice, and no drink is called good or bad. */
object Drinks {
    /** The usual kinds with a start amount in ml; the person can change it or write another kind. */
    val KINDS = listOf("Tea" to 150, "Coffee" to 150, "Milk" to 200, "Juice" to 200, "Buttermilk" to 200, "Lassi" to 250, "Coconut water" to 250, "Soft drink" to 300)
    const val MAX_ML = 3000
    const val DAYS = 30

    data class Drink(val id: String, val kind: String, val ml: Int, val at: Long)

    /** A kind in the person's own words, on one line; a usual kind keeps its usual spelling. */
    fun clean(kind: String): String = kind.replace(Regex("[\\s\\p{Cntrl}]+"), " ").trim().take(30).trim().let { k -> KINDS.firstOrNull { it.first.equals(k, true) }?.first ?: k.replaceFirstChar { it.uppercase() } }
    fun problem(kind: String, ml: Int?): String? = when {
        clean(kind).isEmpty() -> "Choose or write a drink."
        ml == null || ml !in 1..MAX_ML -> "Write an amount from 1 to $MAX_ML ml."
        else -> null
    }

    /** The saved drinks of one day, in the order of their time. What cannot be read is left out. */
    fun read(saved: Any?): List<Drink> = (saved as? Map<*, *>).orEmpty().mapNotNull { (id, v) ->
        val m = v as? Map<*, *>; val kind = clean(m?.get("kind") as? String ?: ""); val ml = (m?.get("ml") as? Number)?.toInt(); val at = (m?.get("at") as? Number)?.toLong()
        if (id !is String || at == null || ml == null || problem(kind, ml) != null) null else Drink(id, kind, ml, at)
    }.sortedWith(compareBy({ it.at }, { it.id }))

    fun amount(ml: Int): String = if (ml < 1000) "$ml ml" else "${ml / 1000}" + (ml % 1000 / 10).let { if (it == 0) "" else ".%02d".format(java.util.Locale.US, it).trimEnd('0') } + " l"
    private fun byKind(all: List<Drink>) = all.groupBy { it.kind.lowercase() }.values.sortedWith(compareByDescending<List<Drink>> { d -> d.sumOf { it.ml } }.thenBy { it[0].kind })

    /** "Tea 2 (300 ml), Coffee 1 (150 ml)", the most first; "" for none. */
    fun day(all: List<Drink>): String = byKind(all).joinToString(", ") { "${it[0].kind} ${it.size} (${amount(it.sumOf { d -> d.ml })})" }

    /** One line for each kind over several [days] (each a list of drinks). Days without a note are not counted as days without a drink. */
    fun history(days: List<List<Drink>>): List<String> = byKind(days.flatten()).map { k ->
        val on = days.count { d -> d.any { it.kind.equals(k[0].kind, true) } }
        "${k[0].kind}: ${k.size} ${if (k.size == 1) "time" else "times"} on $on ${if (on == 1) "day" else "days"}, ${amount(k.sumOf { it.ml })}"
    }
}
