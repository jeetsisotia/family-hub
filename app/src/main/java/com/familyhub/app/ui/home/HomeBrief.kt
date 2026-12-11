package com.familyhub.app.ui.home

import com.familyhub.app.ui.modules.AlertItem

/** Builds the Home brief lines from already-computed alerts and the month's spend, so it cannot disagree with them. */
object HomeBrief {
    private const val DAY = 86_400_000L

    fun lines(alerts: List<AlertItem>, spentPaise: Long, changePct: Int?, now: Long): List<String> {
        val out = ArrayList<String>()
        val dues = alerts.filter { it.route == "due_calendar" }
        val overdue = dues.filter { it.overdue }
        val soon = dues.filter { !it.overdue && it.dateMillis < now + 7 * DAY }
        overdue.take(2).forEach { out.add("${it.title}: ${it.label} (overdue)") }
        soon.take(3).forEach { out.add("${it.title}: ${it.label}") }
        if (dues.isEmpty() || (overdue.isEmpty() && soon.isEmpty())) out.add("No payments due in the next 7 days.")
        val spent = "Spent \u20B9" + java.text.NumberFormat.getIntegerInstance(java.util.Locale("en", "IN")).format(spentPaise / 100)
        out.add(spent + " this month" + (changePct?.let { if (it > 0) " (up $it% on last month)" else if (it < 0) " (down ${-it}% on last month)" else " (same as last month)" } ?: ""))
        return out
    }
}
