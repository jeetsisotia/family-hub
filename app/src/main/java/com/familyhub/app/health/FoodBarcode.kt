package com.familyhub.app.health

import kotlin.math.roundToInt

/** A food found by its barcode, and the arithmetic for what was eaten. No Android, no network: tested by FoodBarcodeTest. */
object FoodBarcode {
    /** [kcal100] is per 100 g or ml; null when the database has none, or a value no food can have. */
    data class Product(val code: String, val name: String, val brand: String, val kcal100: Double?, val serving: String, val oddEnergy: Boolean,
        /** Protein, carbs and fat in 100 g or ml. */
        val macros100: Macros = Macros()) {
        val title: String get() = if (brand.isBlank() || name.contains(brand, ignoreCase = true)) name else "$name ($brand)"
    }

    /** EAN-8, UPC-A, EAN-13 or a 14 digit code with a right check digit; null otherwise. Spaces are allowed, nothing else. */
    fun code(typed: String): String? {
        val c = typed.filterNot { it.isWhitespace() }
        if (c.length !in listOf(8, 12, 13, 14) || !c.all { it in '0'..'9' }) return null
        val sum = c.dropLast(1).reversed().mapIndexed { i, d -> (d - '0') * if (i % 2 == 0) 3 else 1 }.sum()
        return c.takeIf { (10 - sum % 10) % 10 == c.last() - '0' }
    }

    /**
     * A shop's own label, such as the B08... code Amazon prints on fresh food: it has letters, so it is no product number and no food
     * database can know it. The code cleaned for showing, or null.
     */
    fun shopLabel(read: String): String? = clean(read, 40).takeIf { c -> c.any { it.isLetter() } }

    /** The short UPC-E code of small packets written out as the UPC-A number the database uses; null when it is not one. */
    fun fromUpcE(short: String): String? {
        val c = short.trim()
        if (c.length != 8 || !c.all { it in '0'..'9' } || c[0] !in '0'..'1') return null
        val d = c.substring(1, 7)
        val body = when (val last = d[5]) {
            '0', '1', '2' -> d.substring(0, 2) + last + "0000" + d.substring(2, 5)
            '3' -> d.substring(0, 3) + "00000" + d.substring(3, 5)
            '4' -> d.substring(0, 4) + "00000" + d[4]
            else -> d.substring(0, 5) + "0000" + last
        }
        return code(c[0] + body + c[7])
    }

    private fun number(v: Any?): Double? = (v as? Number)?.toDouble() ?: (v as? String)?.trim()?.toDoubleOrNull()
    private fun clean(s: String?, max: Int) = s.orEmpty().filterNot { it.isISOControl() }.trim().take(max)

    /** From the database's fields. Null when it has no name: then there is nothing to show. */
    fun product(code: String, name: String?, brands: String?, kcal100: Any?, kj100: Any?, serving: String?,
                protein100: Any? = null, carbs100: Any? = null, fat100: Any? = null): Product? {
        val n = clean(name, 120)
        if (n.isEmpty()) return null
        val raw = number(kcal100) ?: number(kj100)?.let { it / 4.184 }
        // Pure fat has about 900 kcal in 100 g.
        val ok = raw?.takeIf { it >= 0.0 && it <= 920.0 }
        return Product(code, n, clean(brands, 80).substringBefore(',').trim(), ok, clean(serving, 40), raw != null && ok == null, Macros.per100(protein100, carbs100, fat100))
    }

    /** Grams or millilitres as typed; a comma is a decimal point. Null when it is not an amount one eats at once. */
    fun amount(typed: String): Double? = typed.trim().replace(',', '.').toDoubleOrNull()?.takeIf { it > 0.0 && it <= 5000.0 }

    fun kcal(per100: Double, amount: Double): Int = (per100 * amount / 100.0).roundToInt()
}
