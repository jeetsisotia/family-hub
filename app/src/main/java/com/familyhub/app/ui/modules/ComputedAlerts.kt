package com.familyhub.app.ui.modules

import com.familyhub.app.data.model.FamilyMember
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.ui.health.PeriodMath
import com.familyhub.app.money.Ledger
import com.familyhub.app.ui.money.inr

/**
 * Alerts that are worked out rather than typed in: the next period and credit card bills.
 * Period records are private, so only their owner ever gets this alert.
 */
fun computedAlerts(data: Map<String, List<Rec>>): List<AlertItem> {
    val items = data["items"].orEmpty()
    val out = ArrayList<AlertItem>()

    val periods = items.filter { it.str("type") == "period" && it[PRIVATE_FLAG] == true }
    val p = PeriodMath.predict(periods)
    if (p != null) {
        val days = daysUntil(p.nextStart)
        if (days in -10..3) {
            out.add(AlertItem(if (days < 0) "Period is late" else "Period expected", "Period", p.nextStart, "periods", days < 0))
        }
    }

    // Medicines running out: days of doses left at the scheduled times, not a fixed number of units.
    val nowMs = System.currentTimeMillis()
    for (m in items.filter { it.str("type") == "medicine" && it["isDeleted"] != true }) {
        // A saved schedule whose times are not understood, or would now be read differently than before, is shown for checking.
        if (com.familyhub.app.health.TimeText.needsReview(m.str("times"))) {
            out.add(AlertItem("Check the times for " + m.str("title"), "Reminder times need a look", nowMs, "medicines", true))
        }
        val startMs = m.lng("startMillis"); val endMs = m.lng("endMillis")
        if (startMs != null && endMs != null && Math.floorDiv(endMs, 86_400_000L) < Math.floorDiv(startMs, 86_400_000L)) {
            out.add(AlertItem("Check the dates for " + m.str("title"), "The last day is before the start day, so no reminders will ring", nowMs, "medicines", true))
        }
        val sup = com.familyhub.app.health.MedicineModel.supply(m, java.time.ZoneId.systemDefault(), nowMs)
        if (sup.label != null) out.add(AlertItem("Refill " + m.str("title"), sup.label, nowMs, "medicines", sup.urgent))
        // The date on the pack in use. Paused and stopped medicines are left alone; as-needed ones matter most (they sit unused).
        if (com.familyhub.app.health.MedicineModel.isActive(m)) {
            val zone = java.time.ZoneId.systemDefault()
            val exp = com.familyhub.app.health.inventory.MedicineExpiry
            val state = exp.of(m, java.time.Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate())
            val label = exp.message(state)
            val on = exp.parse(m.str(exp.FIELD))
            if (label != null && on != null) out.add(AlertItem(
                m.str("title"), label, on.atTime(12, 0).atZone(zone).toInstant().toEpochMilli(), "medicines",
                state == com.familyhub.app.health.inventory.ExpiryState.EXPIRED))
        }
    }
    return out
}

/**
 * Bills, card bills, EMIs, renewals and premiums, from the same ledger as the due calendar, so a due that is
 * paid (or snoozed) stops reminding straight away. Card bills remind from 10 days before, renewals from 7.
 */
fun moneyAlerts(data: Map<String, List<Rec>>, now: Long = System.currentTimeMillis()): List<AlertItem> =
    Ledger.dues(data, now - 30 * DAY_MS, now + 30 * DAY_MS, now)
        .filter { it.status != "PAID" && (it.snoozedUntil ?: 0L) <= now }
        .filter { d -> !com.familyhub.app.money.EmiLink.paidByUnlinkedDebit(d, data, now) }
        .filter { d ->
            val days = daysUntil(d.dueMillis, now)
            days <= when (d.kind) { "subscription" -> 7; "card" -> 10; else -> 30 }
        }
        .map { d ->
            val what = when (d.kind) { "card" -> "Card bill due"; "emi" -> "EMI due"; "subscription" -> "Renews"; "policy" -> "Premium due"; else -> "Bill due" }
            AlertItem(d.title, if (d.amount > 0) "$what • ${inr(d.amount)}" else what, d.dueMillis, "due_calendar", daysUntil(d.dueMillis, now) < 0)
        }

/** Typed-in alerts plus worked-out ones, soonest first. */
fun allAlerts(data: Map<String, List<Rec>>): List<AlertItem> =
    (buildAlerts(data) + computedAlerts(data) + moneyAlerts(data)).sortedBy { it.dateMillis }

/** Passport and driving licence expiry, birthday and anniversary from your own profile. */
fun profileAlerts(userDoc: Rec): List<AlertItem> {
    val out = ArrayList<AlertItem>()
    for ((key, label) in listOf("idPassportExpiry" to "Passport", "idDlExpiry" to "Driving licence")) {
        val t = userDoc.lng(key) ?: continue
        val days = daysUntil(t)
        if (days in -30..90) out.add(AlertItem("$label expires", "Renew $label", t, "profile", days < 0))
    }
    return out
}

/** Birthdays and anniversaries of family members who chose to share them (and your own). */
fun memberAlerts(members: List<FamilyMember>, myUid: String): List<AlertItem> {
    val out = ArrayList<AlertItem>()
    for (m in members.filter { it.status == "ACTIVE" }) {
        val me = m.uid == myUid
        m.dobMillis?.let { dob ->
            val next = nextOccurrence(dob, "YEARLY")
            if (daysUntil(next) in 0..7) {
                out.add(AlertItem(if (me) "Your birthday" else "${m.name.substringBefore(' ')}'s birthday", "Birthday", next, "family", false))
            }
        }
        m.anniversaryMillis?.let { a ->
            val next = nextOccurrence(a, "YEARLY")
            if (daysUntil(next) in 0..7) {
                out.add(AlertItem(if (me) "Your anniversary" else "${m.name.substringBefore(' ')}'s anniversary", "Anniversary", next, "family", false))
            }
        }
    }
    return out
}
