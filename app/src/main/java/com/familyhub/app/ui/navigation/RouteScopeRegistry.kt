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
        check(directRoutes.size == 96) { "Every direct Explore destination must be classified exactly once." }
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


/** Search names for canonical Explore routes; discovery permissions remain the caller's responsibility. */
object ExploreSearch {
    // Alternatives refer only to existing destinations, never to a new action or a different permission scope.
    internal val aliases: Map<String, List<String>> = mapOf(
        "finance" to listOf("money dashboard", "spending overview"),
        "transactions" to listOf("expense", "income", "payment", "purchase", "upi payment"),
        "finance_all" to listOf("all transactions", "ledger", "expense history"),
        "accounts_home" to listOf("bank account", "bank balance"),
        "cards" to listOf("credit card", "card statement"),
        "loans_home" to listOf("instalment", "installment", "emi"),
        "due_calendar" to listOf("bill reminder", "due date"),
        "settle" to listOf("split expense", "settlement"),
        "import" to listOf("sms import", "bank message", "bank alert"),
        "statement_import" to listOf("bank statement", "statement upload"),
        "accuracy" to listOf("accuracy check", "review transactions", "duplicate"),
        "health_hub" to listOf("steps", "water goal", "body mass index", "bmi"),
        "medicines" to listOf("medication", "medicine reminder", "prescription"),
        "vitals" to listOf("vitals", "blood pressure", "bp", "heart rate"),
        "gym" to listOf("exercise", "fitness"),
        "workouts" to listOf("exercise", "training"),
        "planner" to listOf("my day", "daily tasks", "to do"),
        "chats" to listOf("messenger", "messages", "conversation"),
        "safety" to listOf("sos", "check in", "live location"),
        "vehicles" to listOf("car", "vehicle", "fuel"),
        "agent_cab" to listOf("taxi", "ride"),
        "documents" to listOf("files", "records"),
        "agent_jobs" to listOf("jobs", "career", "job search"),
        "assistant" to listOf("ai assistant", "ask sarah", "ai chat")
    )

    private val separator = Regex("[^\\p{L}\\p{M}\\p{N}]+")
    private fun normalize(text: String): String =
        separator.replace(java.text.Normalizer.normalize(text, java.text.Normalizer.Form.NFKC)
            .lowercase(java.util.Locale.ROOT), " ").trim()

    fun words(query: String): List<String> =
        normalize(query).split(' ').filter(String::isNotBlank).distinct()

    /** Every typed word must match; punctuation and casing do not make a real destination disappear. */
    fun matches(route: String, label: String, category: String, tokens: List<String>,
                localizedLabel: String = label, localizedCategory: String = category): Boolean {
        if (tokens.isEmpty()) return true
        val searchable = (listOf(route, label, category, localizedLabel, localizedCategory) + aliases[route].orEmpty())
            .map(::normalize)
        return tokens.all { token -> searchable.any { it.contains(token) } }
    }
}
