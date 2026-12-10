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

    // Medicines running out (5 or fewer doses left).
    for (m in items.filter { it.str("type") == "medicine" }) {
        val stock = m.num("stock") ?: continue
        val end = m.lng("endMillis")
        if (end != null && daysUntil(end) < 0) continue
        if (stock <= 5) {
            out.add(AlertItem("Refill " + m.str("title"), "${stock.toInt()} left", System.currentTimeMillis(), "medicines", stock <= 0))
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
        .filter { d -> !emiPaidByUnlinkedDebit(d, data, now) }
        .filter { d ->
            val days = daysUntil(d.dueMillis, now)
            days <= when (d.kind) { "subscription" -> 7; "card" -> 10; else -> 30 }
        }
        .map { d ->
            val what = when (d.kind) { "card" -> "Card bill due"; "emi" -> "EMI due"; "subscription" -> "Renews"; "policy" -> "Premium due"; else -> "Bill due" }
            AlertItem(d.title, if (d.amount > 0) "$what • ${inr(d.amount)}" else what, d.dueMillis, "due_calendar", daysUntil(d.dueMillis, now) < 0)
        }

/** An EMI due whose exact bank debit is already in the ledger but not linked yet: no reminder for it. */
private fun emiPaidByUnlinkedDebit(d: Ledger.Due, data: Map<String, List<Rec>>, now: Long): Boolean {
    if (d.kind != "emi" || d.sourceCollection != "items" || !d.key.startsWith("loan:")) return false
    val no = d.key.substringAfterLast(':').toIntOrNull() ?: return false
    val loan = data["items"].orEmpty().firstOrNull { Ledger.id(it) == d.sourceId } ?: return false
    val expenses = data["expenses"].orEmpty()
    val inst = Ledger.loanStatus(loan, expenses, now).schedule.firstOrNull { it.no == no } ?: return false
    val debit = com.familyhub.app.money.EmiLink.likelyPaidBy(loan, inst, expenses) ?: return false
    // Two loans with the same EMI amount: one debit cannot be told apart, so neither reminder is hidden.
    val sameScope = data["items"].orEmpty().filter { it["type"] == "loan" && Ledger.isPersonal(it) == Ledger.isPersonal(loan) && Ledger.live(it) }
    val claimants = sameScope.count { other ->
        val o = Ledger.loanStatus(other, expenses, now).schedule.firstOrNull { it.status != "PAID" && kotlin.math.abs(it.dueMillis - inst.dueMillis) <= 25L * 86_400_000L }
        o != null && com.familyhub.app.money.EmiLink.likelyPaidBy(other, o, expenses)?.let { Ledger.id(it) == Ledger.id(debit) } == true
    }
    return claimants <= 1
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
