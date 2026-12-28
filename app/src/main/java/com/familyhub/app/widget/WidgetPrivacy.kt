package com.familyhub.app.widget

import com.familyhub.app.core.security.AccountScope

/** Launcher data is usable only for the signed-in account and the active family. */
object WidgetPrivacy {
    fun owner(uid: String): String? = AccountScope.key(uid)
    fun family(id: String): String? = AccountScope.key(id)

    // Merged emissions may be cached, placeholders or errors; they do not prove server completeness.
    fun summaryReady(profileResolved: Boolean, memberActive: Boolean, familyId: String, emissions: List<Boolean>): Boolean =
        profileResolved && memberActive && familyId.isNotBlank() && emissions.size == 5 && emissions.all { it }

    val healthRoutes = setOf("medicines", "vitals", "health", "period", "periods", "health_hub", "food", "workouts", "gym")

    fun overviewHeading(overdue: Int, week: Int, hasAlerts: Boolean): String = when {
        !hasAlerts -> "No due items shown"
        overdue > 0 -> "Available: $overdue overdue · $week due this week"
        else -> "Available: $week due this week"
    }

    fun shoppingHeading(count: Int): String =
        if (count == 0) "No shopping items shown" else "Available: $count to buy"

    fun canShow(snapshotOwner: String?, snapshotFamily: String?, currentUid: String?): Boolean =
        currentUid?.let(::owner)?.let { it == snapshotOwner && snapshotFamily != null } == true
}
