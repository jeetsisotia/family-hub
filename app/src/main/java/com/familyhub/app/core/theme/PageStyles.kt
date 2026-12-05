package com.familyhub.app.core.theme

import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance

/**
 * Approved SARAH AI web page accents, mirrored for Android.
 * Source of truth: web/sarah-experience-v2.css body[data-sarah-page].
 * Pages keep their accent in light and dark; Settings → Look and feel chooses light, dark or the phone's setting.
 *
 * App navigation sometimes uses different names than web (FINANCE/money,
 * CHATS/chat, etc.). Resolve those aliases once rather than drifting by screen.
 */
object PageStyles {
    val active = mutableStateOf("home")

    private val accents: Map<String, Long> = mapOf(
        "home" to 0xFFBD924A, "today" to 0xFFC7842C,
        "inbox" to 0xFFAE6E9B, "apps" to 0xFF399399,
        "money" to 0xFFC6A152, "insights" to 0xFF429B86,
        "records" to 0xFF8396A8, "docs" to 0xFFAB794D,
        "family" to 0xFFB76D7E, "chat" to 0xFF32958F,
        "decisions" to 0xFFAD832D, "memories" to 0xFFB36D88,
        "plan" to 0xFF9674B4, "tasks" to 0xFF7D8945,
        "trips" to 0xFF498EC7, "products" to 0xFFB77653,
        "health" to 0xFF46906A, "learning" to 0xFF6682BA,
        "notes" to 0xFF9E7793, "tools" to 0xFF818B97,
        "ai" to 0xFF329EAD, "search" to 0xFF5B82C5,
        "settings" to 0xFF9299A3
    )

    private val charcoalPages = setOf("money", "records", "insights", "ai", "settings")

    private val aliases = mapOf(
        "finance" to "money", "finance_all" to "money",
        "accounts" to "money", "loans" to "money",
        "cards" to "money", "import" to "money",
        "accuracy" to "insights", "health_hub" to "health",
        "chats" to "chat", "family_inbox" to "inbox",
        "assistant" to "ai", "assistant_family" to "ai", "ai_home" to "ai", "agent_hub" to "ai",
        "assistant_voice" to "ai", "ai_tab" to "ai",
        "ai_settings" to "ai", "ai_providers" to "ai",
        "calendar" to "plan", "planner" to "plan",
        "reminders" to "plan", "reminders_hub" to "plan",
        "shopping" to "tasks", "shopping_list" to "tasks",
        "travel" to "trips", "trip" to "trips",
        "family_hub" to "family", "families" to "family",
        "documents" to "docs", "document" to "docs",
        "vault" to "docs", "medicine" to "health",
        "vitals" to "health", "fitness" to "health",
        "browser" to "apps", "browse" to "apps",
        "apps_tab" to "apps", "all_modules" to "apps",
        "more" to "apps", "you" to "family",
        "profile" to "family", "profile_hub" to "family",
        "memories_hub" to "memories",
        "task" to "tasks", "reminder" to "plan",
        "settings" to "settings", "app_design" to "settings",
        "themes" to "settings", "home_hub" to "home",
        "life_hub" to "home", "search" to "search"
    )

    private val palettes by lazy {
        accents.mapValues { (page, value) ->
            val accent = Color(value)
            // The web uses #141822 for these five dark workspaces;
            // the remaining views use the black-gold luxury shell.
            val background = if (page in charcoalPages) Color(0xFF141822) else Color(0xFF090A0D)
            Palettes.make(
                id = "sarah_$page",
                name = page.replaceFirstChar { it.uppercase() },
                tagline = "SARAH AI fixed page identity",
                group = "SARAH AI",
                // Light mode: the same hue, darkened until it reads at 4.5:1 even on the tinted chips and
                // selected rows drawn over ivory (QA-07; the web uses the same rule).
                accent = readableOn(accent, LIGHT_TINT, 4.6f),
                accentDark = accent,
                second = accent,
                darkBase = background,
                lightBase = LIGHT_BASE
            )
        }
    }

    fun routeFor(tab: String, route: String?): String {
        val raw = (route ?: tab).lowercase().replace('-', '_')
        if (raw.startsWith("chat:")) return "chat"
        if (raw.startsWith("trip:") || raw.startsWith("agent_trip")) return "trips"
        if (raw.startsWith("memory:")) return "memories"
        if (raw.startsWith("acct:") || raw.startsWith("loan:") || raw.startsWith("ccard:")) return "money"
        if (raw.startsWith("browser:") || raw.startsWith("webagent:")) return "apps"
        if (raw.startsWith("tool:")) return "tools"
        if (raw.startsWith("agent_hub")) return "ai"
        // Transactions, categories and Accuracy drill-downs are Money pages (recordings showed "App Hub" on them).
        if (raw.startsWith("transactions") || raw == "categories" || raw == "duplicates" || raw == "recurring" || raw == "budget_planner" || raw == "reports") return "money"
        return aliases[raw] ?: raw.takeIf { it in accents } ?: when {
            raw.contains("health") || raw.contains("medical") -> "health"
            raw.contains("finance") || raw.contains("money") -> "money"
            raw.contains("chat") -> "chat"
            raw.contains("calendar") || raw.contains("reminder") -> "plan"
            raw.contains("task") -> "tasks"
            raw.contains("family") -> "family"
            raw.contains("document") -> "docs"
            raw.contains("learning") || raw.contains("study") -> "learning"
            else -> "apps"
        }
    }

    /**
     * The name shown in the top bar. A tab can borrow another page's colours (You uses Family's, Browse uses
     * App Hub's), but it keeps its own name, matching the selected bottom tab (owner recording, 4 Dec 2026).
     */
    fun titleFor(tab: String, route: String?): String {
        val raw = (route ?: tab).lowercase().replace('-', '_')
        return when {
            raw == "you" || raw == "profile" || raw == "profile_hub" -> "You"
            raw == "browse" || raw == "browser" || raw.startsWith("browser:") || raw.startsWith("webagent:") -> "Browser"
            raw == "apps_hub" || raw == "all_modules" || raw == "more" || raw == "apps" -> "App Hub"
            else -> pageTitle(routeFor(tab, route))
        }
    }

    fun pageTitle(page: String): String = when (page) {
        "ai" -> "Assistant"
        "apps" -> "App Hub"
        "chat" -> "Chat"
        "plan" -> "Calendar"
        "money" -> "Money"
        "docs" -> "Documents"
        "trips" -> "Travel"
        "tools" -> "Utilities"
        "inbox" -> "Family Inbox"
        "home" -> "Home"
        else -> page.replaceFirstChar { it.uppercase() }
    }

    val LIGHT_BASE = Color(0xFFF8F4EC)
    /** The darkest accent-tinted surface in light mode (chips, selected rows). */
    val LIGHT_TINT = Color(0xFFDEDEDB)

    private fun contrast(a: Color, b: Color): Float {
        val la = a.luminance(); val lb = b.luminance()
        return (maxOf(la, lb) + 0.05f) / (minOf(la, lb) + 0.05f)
    }

    /** [accent] mixed towards black in small steps until text in it reaches 4.5:1 on [background]. */
    fun readableOn(accent: Color, background: Color, minimum: Float = 4.5f): Color {
        var c = accent
        var step = 0
        while (contrast(c, background) < minimum && step < 40) { c = lerp(accent, Color.Black, ++step * 0.025f) }
        return c
    }

    fun accent(page: String): Color = Color(accents[page] ?: accents.getValue("home"))
    fun palette(page: String): Palette = palettes[page] ?: palettes.getValue("home")
}
