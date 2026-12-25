package com.familyhub.app.ui.navigation

/** Resolves the active primary destination for the current route. */
object ActiveTab {
    val BAR = listOf("HOME", "EXPLORE", "AI", "YOU")

    private val AI_ROUTES = setOf(
        "ai_tab", "ai_home", "assistant", "assistant_voice", "assistant_family", "ai_settings", "ai_memory", "ai_providers",
        "agent", "agent_hub", "agent_tasks", "agent_jobs", "agent_cab", "agent_trip", "automations", "model_lab", "research", "omni", "career_profile"
    )
    private val YOU_ROUTES = setOf(
        "you", "profile", "profile_hub", "profile_tab", "settings", "families", "family", "privacy", "approvals", "spaces", "space_sharing",
        "shared_with_me", "children", "arrange", "arrange_home", "customize_layout", "data_tools", "appearance", "themes", "app_design", "activity",
        "command_centre", "app_health", "safety", "sos", "connectors", "plugins", "about"
    )

    fun of(tab: String, route: String?): String? {
        val t = tab.uppercase()
        if (route == null) return when (t) {
            in BAR -> t
            "BROWSE", "FINANCE", "HEALTH", "FAMILY", "MORE" -> "EXPLORE"
            else -> null
        }
        val r = route.lowercase()
        return when {
            r.startsWith("chat:") || r == "chats" || r == "calls" -> null
            r in setOf("apps_hub", "apps_tab", "browser", "browse_tab", "services", "more") ||
                r.startsWith("browser:") || r.startsWith("webagent:") -> "EXPLORE"
            r in AI_ROUTES || r.startsWith("agent_hub:") || r.startsWith("cab:") || r.startsWith("trip:") || r.startsWith("memory:") -> "AI"
            r in YOU_ROUTES -> "YOU"
            r == "home" || r == "notifications" -> "HOME"
            else -> "EXPLORE"
        }
    }

    /** The bar index to highlight, or -1 for none. */
    fun index(tab: String, route: String?): Int = of(tab, route)?.let { BAR.indexOf(it) } ?: -1
}
