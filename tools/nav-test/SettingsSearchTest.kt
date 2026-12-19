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
    println("ALL PASSED (Settings search)")
}
