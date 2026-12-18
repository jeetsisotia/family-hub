package com.familyhub.app.health

/**
 * How long a medicine's stock lasts, from the doses scheduled each day. Pure arithmetic on what the person entered:
 * the stock count, the times of day and the last day. It assumes one unit per dose (the app does not read the dose text),
 * so the result is "about", never a medical instruction. Tested in tools/health-test.
 */
object MedicineSupply {
    private const val DAY_MS = 24 * 60 * 60_000L

    /** Warn when this many days (or fewer) of stock remain. */
    const val WARN_DAYS = 3

    enum class Status { OUT, LOW, OK, ENOUGH_TO_FINISH, UNKNOWN }

    data class Supply(
        val status: Status,
        /** Whole days of doses left at the current schedule; null when stock or schedule is unknown. */
        val daysLeft: Int?,
        /** Units still needed to the last day, if the medicine has one. */
        val unitsNeededToEnd: Int?
    )

    /** Calendar day in the phone's own time zone (course end dates are stored as local noon; "now" is a real instant). */
    private fun localDate(millis: Long): java.time.LocalDate =
        java.time.Instant.ofEpochMilli(millis).atZone(java.time.ZoneId.systemDefault()).toLocalDate()

    /** Units a medicine still needs from [now]'s day to its last day (both included), or null with no last day. */
    fun unitsNeeded(dosesPerDay: Int, endMillis: Long?, now: Long): Int? {
        if (endMillis == null || dosesPerDay <= 0) return null
        val days = (java.time.temporal.ChronoUnit.DAYS.between(localDate(now), localDate(endMillis)) + 1).coerceAtLeast(0)
        return (days * dosesPerDay).toInt()
    }

    fun supply(stock: Double?, dosesPerDay: Int, endMillis: Long?, now: Long): Supply {
        if (stock == null || !stock.isFinite() || dosesPerDay <= 0) return Supply(Status.UNKNOWN, null, null)
        val need = unitsNeeded(dosesPerDay, endMillis, now)
        val left = Math.floor(stock / dosesPerDay).toInt().coerceAtLeast(0)
        val status = when {
            // A course that ends before the stock does needs no refill.
            need != null && stock >= need -> Status.ENOUGH_TO_FINISH
            stock <= 0.0 -> Status.OUT
            left <= WARN_DAYS -> Status.LOW
            else -> Status.OK
        }
        return Supply(status, left, need)
    }

    /** "About 2 days left", "Out of stock" or null when there is nothing worth saying. */
    fun label(s: Supply): String? = when (s.status) {
        Status.OUT -> "Out of stock"
        Status.LOW -> when (s.daysLeft) { 0 -> "Less than a day left"; 1 -> "About 1 day left"; else -> "About ${s.daysLeft} days left" }
        else -> null
    }
}
