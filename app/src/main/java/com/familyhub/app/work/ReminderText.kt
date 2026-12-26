package com.familyhub.app.work

/** One line of the general reminder notification (pure Kotlin). It can show on a locked phone, so private things are named only by kind. */
object ReminderText {
    fun line(route: String, title: String, label: String): String = when (route) {
        // Document titles can hold numbers or personal details.
        "documents" -> "A document: ${label.lowercase()} soon"
        // Medicine and test names say what someone is treated for. The app shows them once it is open.
        "medicines" -> "A medicine: $label"
        "health" -> "A health record: $label"
        else -> "$title: $label"
    }
}
