import com.familyhub.app.ui.modules.SettingsSection
import com.familyhub.app.ui.modules.settingsResults

fun main() {
    val channels = listOf("Medicines and timed reminders", "Bank transactions", "Incoming calls")
    fun results(query: String, navigation: Boolean = true) = settingsResults(query, navigation, channels)
    check(results("   ").size == SettingsSection.values().size)
    for (query in listOf("sound", "SILENT", "test alert", "alerts", "medicine sound", "bank notifications", "incoming calls", "DND")) {
        check(results(query) == setOf(SettingsSection.NOTIFICATIONS)) { query }
    }
    check(results("notifications") == setOf(SettingsSection.NOTIFICATIONS))
    check(results("private widget") == setOf(SettingsSection.HOME))
    check(results("  MEMORY   ai ") == setOf(SettingsSection.AI))
    check(results("text size") == setOf(SettingsSection.DISPLAY))
    check(results("back up") == setOf(SettingsSection.DATA))
    check(results("plugins", false).isEmpty())
    check(results("Groq", false).isEmpty())
    check(results("sign out", false) == setOf(SettingsSection.ACCOUNT))
    check(results("no such setting").isEmpty())
    val visible = mapOf(
        SettingsSection.DISPLAY to listOf("Display", "Appearance", "Accessibility"),
        SettingsSection.NOTIFICATIONS to listOf("Morning brief", "Morning brief time", "Notification inbox",
            "Alert categories", "Alerts and sound", "Send a test alert", "Refresh") + channels,
        SettingsSection.AI to listOf("AI & Intelligence", "AI and Intelligence", "AI services", "AI providers", "AI settings", "What SARAH remembers", "AI memory"),
        SettingsSection.PRIVACY to listOf("Connected Apps", "Privacy centre"),
        SettingsSection.DATA to listOf("Data & Storage", "Data & backup", "Data—backup"),
        SettingsSection.ABOUT to listOf("App version", "Devices & Web", "SARAH AI on the web", "Send the link to myself"),
        SettingsSection.FAMILY to listOf("My families"),
        SettingsSection.HOME to listOf("Arrange home widgets", "Private widgets", "Optional features", "Plugins"),
        SettingsSection.LOCALE to listOf("Device language", "Date & time"),
        SettingsSection.BATTERY to listOf("Battery limits"),
        SettingsSection.HELP to listOf("Troubleshooting", "App status", "App health"),
        SettingsSection.ACCOUNT to listOf("Advanced", "My profile", "Sign out / switch Google account")
    )
    check(visible.size == 12 && visible.keys == SettingsSection.values().toSet())
    check(results("notification inbox", false).isEmpty())
    check(results("arrange home", false).isEmpty())
    check(results("my profile", false).isEmpty())
    visible.keys.forEach { check(it in results(it.heading)) { it.heading } }
    visible.forEach { (section, labels) ->
        labels.forEach { label -> check(section in results(label)) { "Missing $label" } }
    }
    check(results("AI & Intelligence", false).isEmpty())
    check(results("AI") == setOf(SettingsSection.AI, SettingsSection.ABOUT))
    check(settingsResults("app health", true, emptyList()) == setOf(SettingsSection.HELP)) { "App health is found under Help" }
    check(SettingsSection.HELP !in settingsResults("app health", false, emptyList())) { "App health needs navigation" }
    println("ALL PASSED (Settings search)")
}
