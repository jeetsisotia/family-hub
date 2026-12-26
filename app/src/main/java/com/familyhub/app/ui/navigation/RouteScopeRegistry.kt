package com.familyhub.app.ui.navigation

/**
 * One conservative discovery-scope classification for every direct Explore destination.
 *
 * This is intentionally behavior-preserving: it centralizes the former Home Space whitelists
 * without granting any new Family access. Runtime deep-link/notification enforcement is a
 * separate reviewed slice because dynamic records must also verify owner/family/scope.
 */
enum class RouteSpace { PERSONAL_ONLY, FAMILY_ONLY, BOTH }

object RouteScopeRegistry {
    val familyOnly: Set<String> = setOf(
        "family",
        "command_centre",
        "family_inbox",
        "decisions",
        "school",
        "notices",
        "staff",
        "activity"
    )

    val both: Set<String> = setOf(
        "chats",
        "calls",
        "finance",
        "transactions",
        "accounts_home",
        "cards",
        "loans_home",
        "accuracy",
        "due_calendar",
        "budget_planner",
        "subscriptions",
        "goals",
        "settle",
        "calendar",
        "reminders",
        "alerts",
        "projects",
        "shopping",
        "household",
        "meals",
        "maintenance",
        "chores",
        "home_vault",
        "vehicles",
        "property",
        "pets",
        "travel",
        "memories",
        "places",
        "documents",
        "notes",
        "agent_trip",
        "safety",
        "birthdays",
        "emergency",
        "shared_with_me"
    )

    val personalOnly: Set<String> = setOf(
        "transfer",
        "investments_home",
        "challenges",
        "recurring",
        "policies",
        "tax_records",
        "card_rewards",
        "reward_rules",
        "insurance_claims",
        "money_plans",
        "insights",
        "money_intel",
        "forecast",
        "fin_health",
        "reports",
        "fx_report",
        "finance_all",
        "categories",
        "merchant_rules",
        "import",
        "statement_import",
        "health_hub",
        "gym",
        "medicines",
        "periods",
        "food",
        "vitals",
        "workouts",
        "health",
        "planner",
        "habits",
        "capture_inbox",
        "weekly_brief",
        "orders",
        "wishlist",
        "agent_cab",
        "knowledge",
        "research",
        "flashcards",
        "study",
        "agent_jobs",
        "meeting_notes",
        "automations",
        "career_profile",
        "services",
        "tools",
        "browser",
        "agent_tasks",
        "agent",
        "model_lab",
        "assistant",
        "omni",
        "approvals"
    )

    val directRoutes: Set<String> = familyOnly + both + personalOnly
    val familyVisible: Set<String> = familyOnly + both

    init {
        check(directRoutes.size == 93) { "Every direct Explore destination must be classified exactly once." }
        check(familyOnly.intersect(both).isEmpty())
        check(familyOnly.intersect(personalOnly).isEmpty())
        check(both.intersect(personalOnly).isEmpty())
    }

    fun space(route: String): RouteSpace? = when (route) {
        in familyOnly -> RouteSpace.FAMILY_ONLY
        in both -> RouteSpace.BOTH
        in personalOnly -> RouteSpace.PERSONAL_ONLY
        else -> null
    }

    /** Discovery visibility only. This is not record-level authorization. */
    fun visibleIn(route: String, familySpace: Boolean): Boolean = when (space(route)) {
        RouteSpace.FAMILY_ONLY -> familySpace
        RouteSpace.BOTH -> true
        RouteSpace.PERSONAL_ONLY -> !familySpace
        null -> false
    }
}
