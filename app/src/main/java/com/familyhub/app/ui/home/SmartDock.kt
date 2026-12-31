package com.familyhub.app.ui.home

import com.familyhub.app.data.remote.PRIVATE_FLAG

/** Local recommendations. Inputs describe the current authorized Home space. */
object SmartDock {
    data class Card(val id: String, val title: String, val reason: String, val route: String)

    fun hasDueGoal(items: List<Map<String, Any?>>, now: Long): Boolean = items.any { item ->
        val due = (item["dueMillis"] as? Number)?.toLong() ?: 0L
        item[PRIVATE_FLAG] == true && item["type"] == "project" && item["planKind"] == "Goal" &&
            item["isDeleted"] != true && item["status"] != "Done" && due > 0 && due in (now - 30L * 86_400_000)..(now + 7L * 86_400_000)
    }

    fun cards(hour: Int, hasDue: Boolean, family: Boolean, pinned: String?, dismissed: Set<String>, hasGoalDue: Boolean = false): List<Card> {
        val agenda = when (hour) {
            in 5..11 -> "Start of the day"
            in 17..23 -> "Review today's plans"
            else -> "Today's plan"
        }
        val cards = buildList {
            if (!family && hasGoalDue) add(Card("goals", "Review goals", "A goal deadline is near or overdue", "projects"))
            if (hasDue) add(Card("reminders", "Review reminders", "Something is due soon", "reminders"))
            add(Card("calendar", "Open calendar", agenda, "calendar"))
            if (!family) add(Card("health", "Open Health", "Review your daily activity", "health_hub"))
            add(Card("finance", "Open Money", "See the transactions in this space", "finance"))
            add(Card("assistant", "Ask SARAH", "Get help with a question", "ai_tab"))
        }
        return cards.filterNot { it.id in dismissed }.sortedByDescending { it.id == pinned }
    }
}
