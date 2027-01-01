package com.familyhub.app.family

/**
 * Fuel fills of one vehicle and what they say about mileage and cost (roadmap 2.7). The fills are kept inside the vehicle's own record
 * (`fuel.<id>`), so they are seen and changed by exactly the people who may see and change the vehicle.
 *
 * Mileage is counted only from one full tank to the next: the fuel put in after the first one, up to and with the second, is what the
 * distance between them used. A part fill in between is added up. Where a fill was forgotten, the count starts again at the next full
 * tank. Nothing is guessed; without two full tanks with a meter reading there is no mileage. No Android: tested by FuelLogTest.
 */
object FuelLog {
    /** [km] is the meter reading. [full] = filled to the top. [missed] = a fill before this one was not written down. */
    data class Fill(val id: String, val atMillis: Long, val km: Double?, val qty: Double, val inr: Double, val full: Boolean = true, val missed: Boolean = false)

    /** What one stretch from full tank to full tank used. */
    data class Stretch(val fill: Fill, val km: Double, val qty: Double, val inr: Double) {
        val perUnit: Double get() = km / qty
    }

    /** [serviceInr] = services logged in the same time. */
    data class Running(val km: Double, val fuelInr: Double, val serviceInr: Double) {
        val perKm: Double get() = (fuelInr + serviceInr) / km
    }

    enum class Unit(val id: String, val label: String, val mileage: String) {
        LITRE("L", "Litres (petrol, diesel)", "km/L"), KG("kg", "Kilograms (CNG)", "km/kg"), KWH("kWh", "Units (electric)", "km/unit")
    }
    fun unit(vehicle: Map<String, Any?>): Unit = Unit.values().firstOrNull { it.id == vehicle["fuelUnit"] } ?: Unit.LITRE

    /** Added in paise, like all money in the app. */
    private fun rupees(values: List<Double>): Double = values.sumOf { Math.round(it * 100) } / 100.0

    private fun number(v: Any?): Double? = (v as? Number)?.toDouble()?.takeIf { it.isFinite() }

    /** Oldest first. An entry that cannot be read is left out. */
    fun fills(vehicle: Map<String, Any?>): List<Fill> = (vehicle["fuel"] as? Map<*, *>).orEmpty().mapNotNull { (k, v) ->
        val m = v as? Map<*, *> ?: return@mapNotNull null
        val at = (m["at"] as? Number)?.toLong() ?: return@mapNotNull null
        val qty = number(m["qty"])?.takeIf { it > 0 } ?: return@mapNotNull null
        Fill(k.toString(), at, number(m["km"])?.takeIf { it >= 0 }, qty, (number(m["inr"]) ?: 0.0).coerceAtLeast(0.0), m["full"] != false, m["missed"] == true)
    }.sortedWith(compareBy({ it.atMillis }, { it.km ?: 0.0 }, { it.id }))

    fun fields(f: Fill): Map<String, Any?> = mapOf("at" to f.atMillis, "qty" to f.qty, "inr" to f.inr, "full" to f.full, "missed" to f.missed) +
        (if (f.km == null) emptyMap() else mapOf("km" to f.km))

    /** Full tank to full tank, oldest first. */
    fun stretches(fills: List<Fill>): List<Stretch> {
        val out = ArrayList<Stretch>()
        var from: Fill? = null; var qty = 0.0; var inr = 0.0
        for (f in fills) {
            if (f.missed) from = null
            val start = from
            if (start != null) { qty += f.qty; inr = rupees(listOf(inr, f.inr)) }
            if (!f.full) continue
            // A full tank without a meter reading ends nothing and starts nothing: its fuel stays in the running stretch.
            val km = f.km ?: continue
            if (start != null && km > start.km!!) out += Stretch(f, km - start.km, qty, inr)
            from = f; qty = 0.0; inr = 0.0
        }
        return out
    }

    /** Over all stretches together, so a long one weighs more than a short one. */
    fun average(stretches: List<Stretch>): Double? = stretches.takeIf { it.isNotEmpty() }?.let { s -> s.sumOf { it.km } / s.sumOf { it.qty } }

    /** Cost per km since [since], from whole stretches only, with the services logged between their first and last day. */
    fun running(fills: List<Fill>, services: List<Maintenance.Log>, since: Long): Running? {
        val s = stretches(fills).filter { it.fill.atMillis >= since }.ifEmpty { return null }
        val starts = fills.filter { it.full && it.km != null }
        val begin = starts.lastOrNull { it.atMillis <= s.first().fill.atMillis && it.id != s.first().fill.id }?.atMillis ?: s.first().fill.atMillis
        val end = s.last().fill.atMillis
        return Running(s.sumOf { it.km }, rupees(s.map { it.inr }), services.filter { it.atMillis in begin..end }.map { it.cost }.let(::rupees))
    }

    fun spent(fills: List<Fill>, since: Long): Double = rupees(fills.filter { it.atMillis >= since }.map { it.inr })

    /** Why this fill cannot be saved, or null. [others] are the fills already there, without the one that is being changed. */
    fun problem(f: Fill, others: List<Fill>, now: Long): String? {
        if (f.qty <= 0 || f.qty > 500) return "Enter how much you filled, up to 500."
        if (f.inr <= 0 || f.inr > 100_000) return "Enter what you paid, up to ₹1,00,000."
        if (f.atMillis > now + 86_400_000L) return "This day has not come yet."
        val km = f.km ?: return null
        if (km > 3_000_000) return "Check the meter reading."
        // The meter only goes up. On the same day the order is not known, so only other days count.
        fun day(t: Long) = java.util.Calendar.getInstance().apply { timeInMillis = t }.let { it.get(java.util.Calendar.YEAR) * 1000 + it.get(java.util.Calendar.DAY_OF_YEAR) }
        val before = others.filter { it.km != null && day(it.atMillis) < day(f.atMillis) }.maxOfOrNull { it.km!! }
        val after = others.filter { it.km != null && day(it.atMillis) > day(f.atMillis) }.minOfOrNull { it.km!! }
        if (before != null && km < before) return "The meter was already at ${whole(before)} km before this day."
        if (after != null && km > after) return "The meter was only at ${whole(after)} km after this day."
        return null
    }

    /** The newest [keep] fills stay; older ones are named here for removal, so the vehicle's record cannot grow without end. */
    fun tooOld(fills: List<Fill>, keep: Int = 400): List<String> = fills.dropLast(keep).map { it.id }

    fun whole(v: Double): String = java.text.NumberFormat.getIntegerInstance(java.util.Locale("en", "IN")).format(Math.round(v))
}
