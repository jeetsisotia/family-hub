package com.familyhub.app.health.inventory

import java.time.LocalDate
import java.time.temporal.ChronoUnit

// Medicine expiry arithmetic (QA-developed package, isolated: pure Kotlin, no Android/Firebase/network). It only compares the expiry date the person
// copied from the pack with today's date. It never says a medicine is safe to use: an expired or unreadable date always says "check the pack / ask a pharmacist".
//  X1  Expiry printed as month/year (e.g. 08/2026) means the LAST day of that month, the common pack convention; a full date is used as is.
//  X2  State is by calendar day in the caller's local date: EXPIRED when the expiry day is before today, EXPIRES_SOON within WARN_DAYS (today included), else OK.
//  X3  Several batches: the earliest unexpired batch is the one to use first; when every batch is expired the result is EXPIRED.
enum class ExpiryState { OK, EXPIRES_SOON, EXPIRED, UNKNOWN }

object MedicineExpiry {
    const val WARN_DAYS = 30L
    private val MONTH_YEAR = Regex("^(0?[1-9]|1[0-2])\\s*[/.-]\\s*(\\d{4})$")
    private val ISO = Regex("^(\\d{4})-(\\d{2})-(\\d{2})$")

    /** "08/2026" -> 2026-08-31, "2026-08-15" -> 2026-08-15; null for anything else (never guessed). */
    fun parse(text: String?): LocalDate? {
        val t = text?.trim() ?: return null
        MONTH_YEAR.matchEntire(t)?.let { m -> return LocalDate.of(m.groupValues[2].toInt(), m.groupValues[1].toInt(), 1).let { it.withDayOfMonth(it.lengthOfMonth()) } }
        ISO.matchEntire(t)?.let { m -> return runCatching { LocalDate.of(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt()) }.getOrNull() }
        return null
    }

    fun state(expiry: LocalDate?, today: LocalDate): ExpiryState {
        if (expiry == null) return ExpiryState.UNKNOWN
        val d = ChronoUnit.DAYS.between(today, expiry)
        return when { d < 0 -> ExpiryState.EXPIRED; d <= WARN_DAYS -> ExpiryState.EXPIRES_SOON; else -> ExpiryState.OK }
    }

    /** Overall state across batches that still hold stock (the caller passes only those). */
    fun overall(expiries: Collection<LocalDate?>, today: LocalDate): ExpiryState {
        val states = expiries.map { state(it, today) }
        return when {
            states.isEmpty() || states.all { it == ExpiryState.UNKNOWN } -> ExpiryState.UNKNOWN
            states.filter { it != ExpiryState.UNKNOWN }.all { it == ExpiryState.EXPIRED } -> ExpiryState.EXPIRED
            states.any { it == ExpiryState.EXPIRES_SOON } -> ExpiryState.EXPIRES_SOON
            else -> ExpiryState.OK
        }
    }

    /** The medicine field that holds the date copied from the pack in use. */
    const val FIELD = "expiry"

    /** What to correct before saving, or null. An empty date is allowed. */
    fun problem(text: String?): String? =
        if (text.isNullOrBlank() || parse(text) != null) null else "Expiry on the pack: write it as month/year, for example 08/2027"

    /** The state of a saved medicine; UNKNOWN when no readable date was entered. */
    fun of(doc: Map<String, Any?>, today: LocalDate): ExpiryState = state(parse(doc[FIELD] as? String), today)

    fun message(s: ExpiryState): String? = when (s) {
        ExpiryState.EXPIRED -> "Past the expiry date on the pack. Do not rely on it: check the pack and ask a pharmacist."
        ExpiryState.EXPIRES_SOON -> "Expires soon. Check the date on the pack."
        ExpiryState.UNKNOWN -> null
        ExpiryState.OK -> null
    }
}
