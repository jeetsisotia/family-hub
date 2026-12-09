package com.familyhub.app.ui.home

/** Local recommendations. Inputs describe the current authorized Home space. */
object SmartDock {
    data class Card(val id: String, val title: String, val reason: String, val route: String)

    fun cards(hour: Int, hasDue: Boolean, family: Boolean, pinned: String?, dismissed: Set<String>): List<Card> {
        val agenda = when (hour) {
            in 5..11 -> "Start of the day"
            in 17..23 -> "Review today's plans"
            else -> "Today's plan"
        }
        val cards = buildList {
            if (hasDue) add(Card("reminders", "Review reminders", "Something is due soon", "reminders"))
            add(Card("calendar", "Open calendar", agenda, "calendar"))
            if (!family) add(Card("health", "Open Health", "Review your daily activity", "health_hub"))
            add(Card("finance", "Open Money", "Review transactions in this space", "finance"))
            add(Card("assistant", "Ask SARAH", "Get help with a question", "ai_tab"))
        }
        return cards.filterNot { it.id in dismissed }.sortedByDescending { it.id == pinned }
    }
}
