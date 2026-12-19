import com.familyhub.app.ui.modules.SettingsSection
import com.familyhub.app.ui.modules.settingsResults

fun main() {
    val channels = listOf("Medicines and timed reminders", "Bank transactions", "Incoming calls")
    fun results(query: String, navigation: Boolean = true) = settingsResults(query, navigation, channels)
    check(results("   ").size == SettingsSection.values().size)
    for (query in listOf("sound", "SILENT", "test alert", "alerts", "medicine sound", "bank notifications", "incoming calls", "DND")) {
        check(results(query) == setOf(SettingsSection.ALERTS)) { query }
    }
    check(results("notifications") == setOf(SettingsSection.NOTIFICATIONS, SettingsSection.ALERTS))
    check(results("private widget") == setOf(SettingsSection.NOTIFICATIONS))
    check(results("  MEMORY   ai ") == setOf(SettingsSection.AI))
    check(results("text size") == setOf(SettingsSection.DISPLAY))
    check(results("back up") == setOf(SettingsSection.DATA))
    check(results("plugins", false).isEmpty())
    check(results("Groq", false).isEmpty())
    check(results("sign out", false) == setOf(SettingsSection.ADVANCED))
    check(results("no such setting").isEmpty())
    val visible = mapOf(
        SettingsSection.DISPLAY to listOf("Display", "Appearance", "Accessibility"),
        SettingsSection.NOTIFICATIONS to listOf("Morning brief", "Morning brief time", "Private widgets"),
        SettingsSection.ALERTS to listOf("Alerts and sound", "Send a test alert", "Refresh") + channels,
        SettingsSection.AI to listOf("AI & Intelligence", "AI and Intelligence", "AI providers", "AI settings", "AI memory"),
        SettingsSection.CONNECTED to listOf("Connected Apps"),
        SettingsSection.DATA to listOf("Data & Storage", "Data & backup", "Data—backup"),
        SettingsSection.DEVICES to listOf("Devices & Web", "SARAH AI on the web", "Send the link to myself"),
        SettingsSection.ADVANCED to listOf("Advanced", "Plugins", "Sign out / switch Google account")
    )
    visible.forEach { (section, labels) ->
        labels.forEach { label -> check(section in results(label)) { "Missing $label" } }
    }
    check(results("AI & Intelligence", false).isEmpty())
    check(results("AI") == setOf(SettingsSection.AI, SettingsSection.DEVICES))
    println("ALL PASSED (Settings search)")
}
