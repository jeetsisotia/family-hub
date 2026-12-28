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

/** A different account or active family gets a new navigation lifetime, even if record IDs coincide. */
data class NavigationScope(val uid: String, val familyId: String)

/** A queued route can bind once to the first loaded scope; it cannot silently rebind after a switch. */
data class PendingNavigationRequest(
    val route: String,
    val scope: NavigationScope?,
    val requestId: Long
) {
    fun bind(current: NavigationScope): PendingNavigationRequest =
        if (scope == null) copy(scope = current) else this

    fun canOpen(current: NavigationScope): Boolean = scope == current

    companion object {
        /** A producer-scoped intent never falls back to the viewer's account/family.
         * Legacy shortcuts without scope retain their existing behavior; malformed scope is rejected.
         * Scope matching is a navigation guard, not record authorization.
         */
        fun fromExternal(route: String, uid: String?, familyId: String?, hasScope: Boolean,
                         current: NavigationScope?, requestId: Long): PendingNavigationRequest? {
            if (route.isBlank()) return null
            if (!hasScope) return PendingNavigationRequest(route, current, requestId)
            if (uid.isNullOrBlank() || familyId == null) return null
            return PendingNavigationRequest(route, NavigationScope(uid, familyId), requestId)
        }
    }
}

/** One immutable trail for the visible destination and its Back history. */
data class NavigationTrail<T>(
    val home: T,
    val current: Pair<T, String?> = home to null,
    val history: List<Pair<T, String?>> = emptyList()
) {
    val canGoBack: Boolean get() = current != (home to null) || history.isNotEmpty()

    fun open(tab: T, route: String? = null): NavigationTrail<T> {
        val destination = tab to route
        if (current == destination) return this
        val previous = history.indexOf(destination)
        val nextHistory = if (previous >= 0) history.take(previous) else history + current
        return copy(current = destination, history = nextHistory)
    }

    fun select(tab: T): NavigationTrail<T> = copy(current = tab to null, history = emptyList())

    fun back(): NavigationTrail<T> = when {
        history.isNotEmpty() -> copy(current = history.last(), history = history.dropLast(1))
        current.second != null -> copy(current = current.first to null)
        else -> select(home)
    }
}
