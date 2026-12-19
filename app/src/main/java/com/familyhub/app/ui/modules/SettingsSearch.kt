package com.familyhub.app.ui.modules

/** Search only settings that are actually available from the current host. */
internal enum class SettingsSection(val needsNavigation: Boolean, vararg val terms: String) {
    DISPLAY(true, "Display appearance theme system light dark mode", "Accessibility text size feedback font vibration"),
    NOTIFICATIONS(false, "Notifications morning brief time schedule", "Private widgets home screen"),
    ALERTS(false, "Notifications alerts sound silent vibration ringtone volume test refresh",
        "Notification permission blocked Do Not Disturb DND", "Battery background exact alarms reminders"),
    AI(true, "AI intelligence providers Gemini OpenRouter Groq keys", "AI settings assistant answers",
        "AI memory SARAH remembers"),
    CONNECTED(true, "Connected apps Gmail Calendar connectors permissions"),
    DATA(true, "Data storage backup back up restore recently deleted reset"),
    DEVICES(false, "Devices web computer Windows Chrome Edge Linux Chromebook install send the link"),
    ADVANCED(false, "Advanced sign out switch Google account log out")
}

internal fun settingsResults(
    query: String, canNavigate: Boolean, channelLabels: List<String>
): Set<SettingsSection> {
    val words = query.trim().lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
    return SettingsSection.values().filterTo(linkedSetOf()) { section ->
        if (section.needsNavigation && !canNavigate) return@filterTo false
        val terms = when (section) {
            SettingsSection.ALERTS -> section.terms.toList() + channelLabels.map { "Notifications alerts sound $it" }
            SettingsSection.ADVANCED -> section.terms.toList() + if (canNavigate) listOf("Plugins optional features") else emptyList()
            else -> section.terms.toList()
        }
        terms.any { term -> words.all { it in term.lowercase() } }
    }
}
