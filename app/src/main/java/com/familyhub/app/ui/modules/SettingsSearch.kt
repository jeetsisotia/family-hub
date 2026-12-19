package com.familyhub.app.ui.modules

/** Search only settings that are actually available from the current host. */
internal enum class SettingsSection(val needsNavigation: Boolean, vararg val terms: String) {
    DISPLAY(true, "Display appearance theme system light dark mode", "Accessibility text size feedback font vibration"),
    NOTIFICATIONS(false, "Notifications morning brief time schedule", "Private widgets home screen"),
    ALERTS(false, "Notifications alerts sound silent vibration ringtone volume send a test alert refresh",
        "Notification permission blocked Do Not Disturb DND", "Battery background exact alarms reminders"),
    AI(true, "AI intelligence providers Gemini OpenRouter Groq keys", "AI settings assistant answers",
        "AI memory SARAH remembers"),
    CONNECTED(true, "Connected apps Gmail Calendar connectors permissions"),
    DATA(true, "Data storage backup back up restore recently deleted reset"),
    DEVICES(false, "Devices web computer Windows Chrome Edge Linux Chromebook install", "SARAH AI on the web", "Send the link to myself"),
    ADVANCED(false, "Advanced sign out switch Google account log out")
}

private val separators = Regex("[^\\p{L}\\p{N}]+")
private fun searchWords(text: String) = text.lowercase().split(separators)
    .filter { it.isNotEmpty() && it != "and" }

internal fun settingsResults(
    query: String, canNavigate: Boolean, channelLabels: List<String>
): Set<SettingsSection> {
    val words = searchWords(query)
    return SettingsSection.values().filterTo(linkedSetOf()) { section ->
        if (section.needsNavigation && !canNavigate) return@filterTo false
        val terms = when (section) {
            SettingsSection.ALERTS -> section.terms.toList() + channelLabels.map { "Notifications alerts sound $it" }
            SettingsSection.ADVANCED -> section.terms.toList() + if (canNavigate) listOf("Plugins optional features") else emptyList()
            else -> section.terms.toList()
        }
        terms.any { term ->
            val tokens = searchWords(term)
            words.all { word -> tokens.any { it.startsWith(word) } }
        }
    }
}
