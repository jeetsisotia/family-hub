package com.familyhub.app.ui.navigation

/**
 * Which bottom tab is highlighted for the page on screen, in plain Kotlin (tested in tools/nav-test).
 *
 * UAT of build 244: You stayed highlighted on Money, Travel and AI tasks because the bar followed the tab a page was
 * opened from, not the page itself. Now the page decides: chats light Chats, the browser lights Browse, assistant and
 * agent pages light AI, account, family and settings pages light You, and a module opened from App Hub (Money,
 * Travel, Health…) lights no tab, so the bar never claims a place the person is not in.
 *
 * [tab] is the tab's name (HOME, CHATS, AI, BROWSE, YOU, or a library page such as FINANCE); [route] the page open on
 * top of it, or null. Returns the bar tab's name, or null for none.
 */
object ActiveTab {
    val BAR = listOf("HOME", "CHATS", "AI", "BROWSE", "YOU")

    private val AI_ROUTES = setOf(
        "ai_tab", "ai_home", "assistant", "assistant_voice", "assistant_family", "ai_settings", "ai_memory", "ai_providers",
        "agent", "agent_hub", "agent_tasks", "agent_jobs", "agent_cab", "agent_trip", "automations", "model_lab", "research", "omni", "career_profile"
    )
    private val YOU_ROUTES = setOf(
        "you", "profile", "profile_hub", "profile_tab", "settings", "families", "family", "privacy", "approvals", "spaces", "space_sharing",
        "shared_with_me", "children", "arrange", "arrange_home", "customize_layout", "data_tools", "themes", "app_design", "activity",
        "command_centre", "safety", "sos", "connectors", "plugins", "about"
    )

    fun of(tab: String, route: String?): String? {
        val t = tab.uppercase()
        if (route == null) return if (t in BAR) t else if (t == "FAMILY") "YOU" else null
        val r = route.lowercase()
        return when {
            r.startsWith("chat:") || r == "chats" || r == "calls" -> "CHATS"
            r == "browser" || r == "browse_tab" || r.startsWith("browser:") || r.startsWith("webagent:") || r == "services" -> "BROWSE"
            r in AI_ROUTES || r.startsWith("agent_hub:") || r.startsWith("cab:") || r.startsWith("trip:") || r.startsWith("memory:") -> "AI"
            r in YOU_ROUTES -> "YOU"
            r == "home" || r == "notifications" -> "HOME"
            else -> null
        }
    }

    /** The bar index to highlight, or -1 for none. */
    fun index(tab: String, route: String?): Int = of(tab, route)?.let { BAR.indexOf(it) } ?: -1
}
