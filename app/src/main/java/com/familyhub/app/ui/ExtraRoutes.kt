package com.familyhub.app.ui

import androidx.compose.runtime.Composable
import com.familyhub.app.data.model.FamilyGroup
import com.familyhub.app.data.model.FamilyMember
import com.familyhub.app.data.model.UserProfile
import com.familyhub.app.data.remote.FamilyRepository
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.data.remote.RecordRepository
import com.familyhub.app.ui.ai.AssistantScreen
import com.familyhub.app.ui.health.HealthScreen
import com.familyhub.app.ui.hub.HubScreen
import com.familyhub.app.ui.hub.Hubs
import com.familyhub.app.ui.health.PeriodScreen
import com.familyhub.app.ui.money.AccountDetailScreen
import com.familyhub.app.ui.money.AccountsScreen
import com.familyhub.app.ui.money.CardDetailScreen
import com.familyhub.app.ui.money.CreditCardsScreen
import com.familyhub.app.ui.money.DueCalendarScreen
import com.familyhub.app.ui.money.LoanDetailScreen
import com.familyhub.app.ui.money.LoansScreen
import com.familyhub.app.ui.money.InvestmentsScreen
import com.familyhub.app.ui.money.InvestmentDetailScreen
import com.familyhub.app.ui.money.TransferScreen
import com.familyhub.app.ui.money.ImportScreen
import com.familyhub.app.ui.money.InsightsScreen
import com.familyhub.app.ui.profile.ArrangeScreen
import com.familyhub.app.ui.profile.FamiliesScreen
import com.familyhub.app.ui.profile.ProfileScreen
import kotlinx.coroutines.CoroutineScope

/** Everything the newer screens need from the main screen, in one place. */
data class AppEnv(
    val uid: String,
    val profile: UserProfile,
    val userDoc: Rec,
    val familyId: String,
    val family: FamilyGroup,
    val members: List<FamilyMember>,
    val memberNames: List<String>,
    val isOwner: Boolean,
    /** Super Admin (the family's creator) or a Family Admin: may delete for good, reset, back up and restore. */
    val isAdmin: Boolean = isOwner,
    /** Family plus "Only me" records, keyed by collection (items, events, expenses, tasks, trips). */
    val data: Map<String, List<Rec>>,
    val repo: RecordRepository,
    val familyRepository: FamilyRepository,
    val scope: CoroutineScope,
    val onBack: () -> Unit,
    val navigate: (String) -> Unit
) {
    val familyIds: List<String>
        get() = (profile.familyIds + familyId).filter { it.isNotBlank() }.distinct()
}

fun Rec.stringList(key: String): List<String> = (this[key] as? List<*>)?.mapNotNull { it as? String }.orEmpty()

/** Routes handled here instead of by the generic record screen. */
val ExtraRouteIds: Set<String> = setOf(
    "profile", "families", "arrange", "assistant", "assistant_voice", "health_hub", "periods", "insights", "cards", "import", "sos",
    "home_hub", "life_hub", "reminders_hub", "arrange_home",
    "accounts_home", "loans_home", "investments_home", "money_features", "fx_report", "card_rewards", "money_plans", "merchant_rules", "forecast", "fin_health", "due_calendar", "transfer", "statement_import", "data_tools", "calls", "safety",
    "transactions", "transactions_untagged", "transactions_uncategorised", "transactions_other", "transactions_emi_doubles", "categories", "assistant_family", "ai_settings", "duplicates", "activity", "recurring", "shopping", "budget_planner", "money_intel", "reports", "weekly_brief", "search",
    "browser", "services", "agent", "agent_cab", "agent_jobs", "career_profile", "gym", "tools", "planner", "apps_hub",
    "spaces", "profile_hub", "automations", "privacy", "approvals", "ai_providers", "connectors", "space_sharing", "shared_with_me", "children",
    "you", "notifications", "omni", "agent_tasks", "appearance", "app_design", "app_health", "accuracy", "command_centre", "family_inbox", "decisions", "study", "research", "capture_inbox", "plugins", "ai_memory", "model_lab", "agent_trip", "agent_hub", "ai_home"
)

/** Screens for one account, card, loan or chat: "acct:<id>", "ccard:<id>", "loan:<id>", "chat:<id>". */
private val DetailPrefixes = listOf("transactions_category:", "txn:", "agent_hub:", "acct:", "ccard:", "loan:", "inv:", "chat:", "memory:", "browser:", "tool:", "webagent:", "cab:", "trip:")

fun isExtraRoute(route: String?): Boolean =
    route != null && (route in ExtraRouteIds || DetailPrefixes.any { route.startsWith(it) })

@Composable
fun ExtraRoute(route: String, env: AppEnv) {
    when {
        route.startsWith("transactions_category:") -> {
            val parts = route.removePrefix("transactions_category:").split(':', limit = 3)
            androidx.compose.runtime.key(route) {
                com.familyhub.app.ui.money.TransactionsScreen(
                    env, initialCategory = android.net.Uri.decode(parts.getOrElse(2) { "" }),
                    initialOffset = parts.getOrNull(1)?.toIntOrNull()?.coerceIn(-1200, 1200) ?: 0,
                    dashboardFamily = parts.firstOrNull() == "family"
                )
            }
            return
        }
        route.startsWith("txn:") -> {
            // Debug builds only: counts, to see whether the route is recomposed when the records arrive.
            if (com.familyhub.app.BuildConfig.DEBUG) androidx.compose.runtime.SideEffect {
                android.util.Log.d("TxnOpen", "route: env.expenses=${env.data["expenses"]?.size}")
            }
            androidx.compose.runtime.key(route) { com.familyhub.app.ui.money.TransactionsScreen(env, dashboardFamily = false, openId = route.removePrefix("txn:")) }
            return
        }
        route.startsWith("acct:") -> { AccountDetailScreen(env, route.removePrefix("acct:")); return }
        route.startsWith("ccard:") -> { CardDetailScreen(env, route.removePrefix("ccard:")); return }
        route.startsWith("loan:") -> { LoanDetailScreen(env, route.removePrefix("loan:")); return }
        route.startsWith("inv:") -> { InvestmentDetailScreen(env, route.removePrefix("inv:")); return }
        route.startsWith("chat:") -> { com.familyhub.app.ui.chat.ChatScreen(env, route.removePrefix("chat:"), env.onBack); return }
        route.startsWith("memory:") -> { com.familyhub.app.ui.modules.MemoryDetailScreen(env, route.removePrefix("memory:")); return }
        route.startsWith("browser:") -> { androidx.compose.runtime.key(route) { com.familyhub.app.ui.browser.BrowserScreen(env, route.removePrefix("browser:")) }; return }
        route.startsWith("webagent:") -> { androidx.compose.runtime.key(route) { com.familyhub.app.ui.browser.BrowserScreen(env, initialGoal = route.removePrefix("webagent:")) }; return }
        route.startsWith("cab:") -> { val p = route.removePrefix("cab:").split('|', limit = 2)
            androidx.compose.runtime.key(route) { com.familyhub.app.ui.agent.CabAgentScreen(env, p.getOrElse(0) { "uber" }, p.getOrElse(1) { "" }) }; return }
        route.startsWith("agent_hub:") -> { androidx.compose.runtime.key(route) { com.familyhub.app.ui.agent.AgentHubScreen(env, route.removePrefix("agent_hub:")) }; return }
        route.startsWith("trip:") -> { androidx.compose.runtime.key(route) { com.familyhub.app.ui.agent.TripAgentScreen(env, route.removePrefix("trip:")) }; return }
        route.startsWith("tool:") -> { com.familyhub.app.ui.tools.ToolScreen(env, route.removePrefix("tool:")); return }
    }
    when (route) {
        "profile" -> ProfileScreen(
            uid = env.uid,
            profile = env.profile,
            userDoc = env.userDoc,
            familyIds = env.familyIds,
            repo = env.repo,
            onBack = env.onBack
        )
        "families" -> FamiliesScreen(
            uid = env.uid,
            activeFamilyId = env.familyId,
            familyIds = env.familyIds,
            repo = env.repo,
            scope = env.scope,
            onSwitch = { id -> env.familyRepository.switchActiveFamily(env.uid, id) },
            onCreate = { name ->
                env.familyRepository.createFamilyGroup(env.profile.copy(familyIds = env.familyIds), name)
                    .fold(onSuccess = { null }, onFailure = { it.message ?: "Could not create the family." })
            },
            onJoin = { code ->
                env.familyRepository.joinFamilyByCode(env.profile.copy(familyIds = env.familyIds), code, "Family Member")
                    .fold(onSuccess = { null }, onFailure = { it.message ?: "Could not join with that code." })
            },
            onBack = env.onBack
        )
        "arrange" -> ArrangeScreen(
            order = com.familyhub.app.ui.home.expandExploreOrder(env.userDoc.stringList("moduleOrder")),
            hidden = com.familyhub.app.ui.home.expandExploreHiddenRoutes(env.userDoc.stringList("hiddenModules").toSet()),
            onSave = { order, hidden ->
                env.repo.updateUserDoc(env.uid, mapOf("moduleOrder" to order, "hiddenModules" to hidden))
                env.onBack()
            },
            onBack = env.onBack,
            all = com.familyhub.app.ui.home.ExploreDestinations,
            title = "Customize Explore",
            help = "Use the arrows to arrange Explore. Turn an item off to hide it from the library."
        )
        "arrange_home" -> {
            val ids = com.familyhub.app.ui.home.HomeWidgets.map { it.route }.toSet()
            val savedOrder = env.userDoc.stringList("homeOrder")
            val savedHidden = env.userDoc.stringList("homeHidden")
            ArrangeScreen(
                order = savedOrder,
                hidden = savedHidden.filter { it in ids }.toSet(),
                onSave = { order, hidden ->
                    env.repo.updateUserDoc(env.uid, mapOf(
                        "homeOrder" to order + savedOrder.filterNot { it in ids },
                        "homeHidden" to hidden + savedHidden.filterNot { it in ids }
                    ))
                    env.onBack()
                },
                onBack = env.onBack,
                all = com.familyhub.app.ui.home.HomeWidgets,
                title = "Arrange Home",
                help = "Move widgets up or down. Turn a widget off to hide it from Home."
            )
        }
        // The universal assistant; FamilyHub actions (add expenses, reminders and so on, with confirmation) stay in the
        // family assistant, which page AI buttons open directly.
        "assistant" -> com.familyhub.app.ui.ai.UniversalChatScreen(env)
        "assistant_family" -> AssistantScreen(env)
        "ai_settings" -> com.familyhub.app.ui.ai.AiSettingsScreen(env)
        "assistant_voice" -> AssistantScreen(env, startVoice = true)
        "sos" -> com.familyhub.app.ui.sos.SosScreen(env)
        "safety" -> com.familyhub.app.ui.sos.SafetyScreen(env)
        "transactions" -> com.familyhub.app.ui.money.TransactionsScreen(env)
        // Accuracy check drill-downs (D02/D04): exactly the entries each card counted, over all time.
        "transactions_untagged" -> com.familyhub.app.ui.money.TransactionsScreen(env, preset = "untagged")
        "transactions_uncategorised" -> com.familyhub.app.ui.money.TransactionsScreen(env, preset = "uncategorised")
        "transactions_other" -> com.familyhub.app.ui.money.TransactionsScreen(env, preset = "other")
        "transactions_emi_doubles" -> com.familyhub.app.ui.money.TransactionsScreen(env, preset = "emi_doubles")
        "search" -> com.familyhub.app.ui.search.UniversalSearchScreen(env)
        "categories" -> com.familyhub.app.ui.money.CategoriesScreen(env)
        "duplicates" -> com.familyhub.app.ui.money.DuplicatesScreen(env)
        "activity" -> com.familyhub.app.ui.family.ActivityTimelineScreen(env)
        "recurring" -> com.familyhub.app.ui.family.RecurringScreen(env)
        "shopping" -> com.familyhub.app.ui.family.ShoppingListsScreen(env)
        "budget_planner" -> com.familyhub.app.ui.family.BudgetPlannerScreen(env)
        "money_intel" -> com.familyhub.app.ui.family.MoneyIntelScreen(env)
        "forecast" -> com.familyhub.app.ui.money.ForecastScreen(env)
        "fin_health" -> com.familyhub.app.ui.money.FinHealthScreen(env)
        "reports" -> com.familyhub.app.ui.family.ReportsScreen(env)
        "weekly_brief" -> com.familyhub.app.ui.family.WeeklyBriefScreen(env)
        "calls" -> com.familyhub.app.ui.calls.CallsScreen(env)
        "health_hub" -> HealthScreen(env)
        "periods" -> PeriodScreen(env)
        "insights" -> InsightsScreen(env)
        "cards" -> CreditCardsScreen(env)
        "accounts_home" -> AccountsScreen(env)
        "loans_home" -> LoansScreen(env)
        "card_rewards" -> com.familyhub.app.ui.money.CardRewardsScreen(env)
        "fx_report" -> com.familyhub.app.ui.money.FxReportScreen(env)
        "investments_home" -> InvestmentsScreen(env)
        "money_plans" -> com.familyhub.app.ui.money.MoneyPlansScreen(env)
        "merchant_rules" -> com.familyhub.app.ui.money.MerchantRulesScreen(env)
        "due_calendar" -> DueCalendarScreen(env)
        "transfer" -> TransferScreen(env)
        "statement_import" -> com.familyhub.app.ui.money.StatementImportScreen(env)
        "data_tools" -> com.familyhub.app.ui.settings.DataToolsScreen(env)
        "import" -> ImportScreen(env)
        "browser" -> com.familyhub.app.ui.browser.BrowserScreen(env)
        "services" -> com.familyhub.app.ui.browser.ServicesScreen(env)
        "agent" -> com.familyhub.app.ui.agent.AgentCentreScreen(env)
        "agent_cab" -> com.familyhub.app.ui.agent.CabAgentScreen(env)
        "agent_jobs" -> com.familyhub.app.ui.agent.JobsAgentScreen(env)
        "career_profile" -> com.familyhub.app.ui.agent.CareerProfileScreen(env)
        "gym" -> com.familyhub.app.ui.fitness.GymScreen(env)
        "tools" -> com.familyhub.app.ui.tools.ToolsHubScreen(env)
        "planner" -> com.familyhub.app.ui.tools.PlannerScreen(env)
        "spaces" -> com.familyhub.app.ui.platform.SpacesScreen(env)
        "profile_hub" -> com.familyhub.app.ui.platform.ProfileHubScreen(env)
        "automations" -> com.familyhub.app.ui.platform.AutomationsScreen(env)
        "privacy" -> com.familyhub.app.ui.platform.PrivacyCentreScreen(env)
        "approvals" -> com.familyhub.app.ui.platform.ApprovalsScreen(env)
        "ai_providers" -> com.familyhub.app.ui.platform.AiProvidersScreen(env)
        "connectors" -> com.familyhub.app.ui.platform.ConnectorsScreen(env)
        "space_sharing" -> com.familyhub.app.ui.platform.SharingScreen(env)
        "shared_with_me" -> com.familyhub.app.ui.platform.SharedWithFamilyScreen(env)
        "children" -> com.familyhub.app.ui.platform.ChildrenScreen(env)
        "you" -> com.familyhub.app.ui.home.YouScreen(env)
        // Compatibility aliases render the one canonical Explore library; route IDs and deep links stay valid.
        "apps_hub" -> com.familyhub.app.ui.home.AppHubScreen(env, showBack = true)
        "notifications" -> com.familyhub.app.ui.home.NotificationCentreScreen(env)
        "omni" -> com.familyhub.app.ui.platform.OmniScreen(env)
        "agent_tasks" -> com.familyhub.app.ui.platform.AgentTasksScreen(env)
        "appearance" -> com.familyhub.app.ui.home.AppearanceScreen(env)
        "app_health" -> com.familyhub.app.ui.settings.AppHealthScreen(env)
        "app_design" -> com.familyhub.app.ui.home.AppDesignScreen(env)
        "accuracy" -> com.familyhub.app.ui.money.AccuracyScreen(env)
        "command_centre" -> com.familyhub.app.ui.platform.CommandCentreScreen(env)
        "family_inbox" -> com.familyhub.app.ui.platform.FamilyInboxScreen(env)
        "decisions" -> com.familyhub.app.ui.platform.DecisionsScreen(env)
        "study" -> com.familyhub.app.ui.platform.StudyScreen(env)
        "research" -> com.familyhub.app.ui.platform.ResearchScreen(env)
        "capture_inbox" -> com.familyhub.app.ui.platform.CaptureInboxScreen(env)
        "plugins" -> com.familyhub.app.ui.platform.PluginsScreen(env)
        "ai_memory" -> com.familyhub.app.ui.platform.AiMemoryScreen(env)
        "model_lab" -> com.familyhub.app.ui.platform.ModelLabScreen(env)
        "agent_hub" -> com.familyhub.app.ui.agent.AgentHubScreen(env)
        "ai_home" -> com.familyhub.app.ui.agent.AiHomeScreen(env)
        "agent_trip" -> com.familyhub.app.ui.agent.TripAgentScreen(env)
        "money_features" -> com.familyhub.app.ui.home.AppHubScreen(env, categoryFocus = "Money", showBack = true)
        // Home historically included staff and vehicles, which now belong to other canonical categories.
        "home_hub" -> com.familyhub.app.ui.home.AppHubScreen(env, showBack = true)
        // These historical hubs span several canonical categories, so they open the full filtered library.
        "life_hub", "reminders_hub" -> com.familyhub.app.ui.home.AppHubScreen(env, showBack = true)
        else -> Unit
    }
}
