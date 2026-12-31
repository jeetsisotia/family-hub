package com.familyhub.app.ui.modules

/** Headings are shared by the screen and its search index. */
internal enum class SettingsSection(val heading: String, val needsNavigation: Boolean, vararg val terms: String) {
    ACCOUNT("Account & Profile", false, "Advanced sign out switch Google account log out"),
    FAMILY("Family & Sharing", true, "My families switch join create household"),
    NOTIFICATIONS("Notifications & Sounds", false, "Morning brief time schedule",
        "Alerts alert categories sound silent vibration ringtone volume send a test alert refresh",
        "Notification permission blocked Do Not Disturb DND", "Battery background exact alarms reminders"),
    DISPLAY("Appearance & Display", true, "Appearance theme system light dark mode", "Accessibility text size feedback font vibration"),
    HOME("Home & Navigation", false, "Private widgets home screen"),
    PRIVACY("Privacy & Security", true, "Privacy centre app lock", "Connected apps Gmail Calendar connectors permissions"),
    AI("AI Preferences", true, "AI intelligence services providers Gemini OpenRouter Groq keys", "AI settings assistant answers",
        "What SARAH remembers AI memory"),
    LOCALE("Language & Region", false, "Device language locale", "Date time zone format"),
    DATA("Data & Backup", true, "Data storage backup back up restore recently deleted reset"),
    BATTERY("Background & Battery", false, "Battery app info background limits power reminders"),
    HELP("Help & Support", false, "Troubleshooting guide sync reminders help"),
    ABOUT("About SARAH AI", false, "App version build", "Devices web computer Windows Chrome Edge Linux Chromebook install",
        "SARAH AI on the web", "Send the link to myself")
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
        val extra = when (section) {
            SettingsSection.ACCOUNT -> if (canNavigate) listOf("My profile contact details") else emptyList()
            SettingsSection.NOTIFICATIONS -> channelLabels + if (canNavigate) listOf("Notification inbox") else emptyList()
            SettingsSection.HELP -> if (canNavigate) listOf("App status App health sync storage space last crash") else emptyList()
            SettingsSection.HOME -> if (canNavigate) listOf("Arrange home widgets", "Plugins optional features") else emptyList()
            else -> emptyList()
        }
        val heading = searchWords(section.heading)
        (section.terms.toList() + extra).any { term ->
            val tokens = heading + searchWords(term)
            words.all { word -> tokens.any { it.startsWith(word) } }
        }
    }
}
