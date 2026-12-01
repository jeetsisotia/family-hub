package com.familyhub.app.ui.hub

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.sp
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.tileBrush
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.ui.modules.ModuleByRoute
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.recordsFor
import com.familyhub.app.ui.modules.startOfDay
import com.familyhub.app.ui.modules.str

/** One screen reachable from a hub. */
data class HubItem(val route: String, val title: String, val icon: ImageVector)

/** A group of related screens shown together instead of as separate icons on More. */
data class Hub(val route: String, val title: String, val subtitle: String, val icon: ImageVector, val items: List<HubItem>)

object Hubs {
    val health = Hub(
        "health_hub", "Health & Fitness", "Steps, periods, medicines and more", Icons.Outlined.FavoriteBorder,
        listOf(
            HubItem("periods", "Periods", Icons.Outlined.WaterDrop),
            HubItem("medicines", "Medicines", Icons.Outlined.Medication),
            HubItem("food", "Food diary", Icons.Outlined.Restaurant),
            HubItem("vitals", "Vitals", Icons.Outlined.MonitorHeart),
            HubItem("gym", "Gym & workout plans", Icons.Outlined.FitnessCenter),
            HubItem("workouts", "Workouts", Icons.Outlined.DirectionsRun),
            HubItem("habits", "Habits", Icons.Outlined.SelfImprovement),
            HubItem("health", "Doctors & records", Icons.Outlined.MedicalServices),
            HubItem("emergency", "Emergency info", Icons.Outlined.LocalHospital)
        )
    )

    /** Shown at the top of the Finance tab. */
    val money = Hub(
        "finance", "Money", "Spending, cards, bills and savings", Icons.Outlined.AccountBalanceWallet,
        listOf(
            // Where money is, what's due, what it means, and keeping it right. Duplicates are inside Accuracy check.
            HubItem("accounts_home", "Accounts", Icons.Outlined.AccountBalance),
            HubItem("cards", "Credit cards", Icons.Outlined.CreditCard),
            HubItem("loans_home", "Loans & EMIs", Icons.Outlined.RequestQuote),
            HubItem("due_calendar", "Bills due", Icons.Outlined.EventNote),
            HubItem("transfer", "Transfer", Icons.Outlined.SwapHoriz),
            HubItem("settle", "Settle up", Icons.Outlined.Groups),
            HubItem("insights", "Insights", Icons.Outlined.PieChart),
            HubItem("money_intel", "Compare months", Icons.Outlined.Lightbulb),
            HubItem("forecast", "Month-end forecast", Icons.Outlined.ShowChart),
            HubItem("fin_health", "Financial health", Icons.Outlined.MonitorHeart),
            HubItem("budget_planner", "Budgets", Icons.Outlined.AccountBalanceWallet),
            HubItem("reports", "Reports (PDF, CSV)", Icons.Outlined.Description),
            HubItem("subscriptions", "Subscriptions", Icons.Outlined.Subscriptions),
            HubItem("recurring", "Recurring payments", Icons.Outlined.EventRepeat),
            HubItem("goals", "Savings goals", Icons.Outlined.Savings),
            HubItem("challenges", "Savings challenges", Icons.Outlined.EmojiEvents),
            HubItem("policies", "Insurance", Icons.Outlined.Shield),
            HubItem("categories", "Categories", Icons.Outlined.Category),
            HubItem("import", "Import bank alerts", Icons.Outlined.MarkEmailRead),
            HubItem("accuracy", "Accuracy check", Icons.Outlined.FactCheck)
        )
    )

    val home = Hub(
        "home_hub", "Home & Living", "Household, shopping, meals and upkeep", Icons.Outlined.HomeWork,
        listOf(
            HubItem("shopping", "Shopping", Icons.Outlined.ShoppingCart),
            HubItem("household", "Household", Icons.Outlined.HomeWork),
            HubItem("meals", "Meal planner", Icons.Outlined.Restaurant),
            HubItem("chores", "Chores", Icons.Outlined.CleaningServices),
            HubItem("maintenance", "Maintenance", Icons.Outlined.Build),
            HubItem("staff", "Staff", Icons.Outlined.Badge),
            HubItem("home_vault", "Home vault", Icons.Outlined.Inventory2),
            HubItem("vehicles", "Vehicles", Icons.Outlined.DirectionsCar),
            HubItem("property", "Property", Icons.Outlined.Apartment),
            HubItem("pets", "Pets", Icons.Outlined.Pets)
        )
    )

    val life = Hub(
        "life_hub", "Family Life", "Birthdays, school, trips and memories", Icons.Outlined.FamilyRestroom,
        listOf(
            HubItem("birthdays", "Birthdays", Icons.Outlined.Cake),
            HubItem("school", "School", Icons.Outlined.School),
            HubItem("travel", "Travel", Icons.Outlined.FlightTakeoff),
            HubItem("memories", "Memories", Icons.Outlined.PhotoLibrary),
            HubItem("notices", "Notice board", Icons.Outlined.Campaign),
            HubItem("notes", "Family notes", Icons.Outlined.StickyNote2),
            HubItem("command_centre", "Command centre", Icons.Outlined.SpaceDashboard),
            HubItem("family_inbox", "Family inbox", Icons.Outlined.Inbox),
            HubItem("decisions", "Decision board", Icons.Outlined.HowToVote)
        )
    )

    /** The super-app side: browser, services, AI tasks, tools, planner and shopping. */
    val apps = Hub(
        "apps_hub", "App Hub", "Existing tools, thoughtfully grouped by what you want to do", Icons.Outlined.Apps,
        listOf(
            HubItem("connectors", "Connected apps", Icons.Outlined.Link),
            HubItem("browser", "Browser", Icons.Outlined.Language),
            HubItem("services", "Services", Icons.Outlined.GridView),
            HubItem("agent", "AI tasks", Icons.Outlined.AutoAwesome),
            HubItem("agent_cab", "Book a cab", Icons.Outlined.LocalTaxi),
            HubItem("agent_jobs", "Job applications", Icons.Outlined.Work),
            HubItem("planner", "Daily planner", Icons.Outlined.Today),
            HubItem("meeting_notes", "Meeting notes", Icons.Outlined.Groups),
            HubItem("tools", "Utilities", Icons.Outlined.Handyman),
            HubItem("places", "Saved places", Icons.Outlined.Place),
            HubItem("wishlist", "Saved products", Icons.Outlined.FavoriteBorder),
            HubItem("orders", "Orders & returns", Icons.Outlined.LocalShipping),
            HubItem("agent_trip", "Plan a trip", Icons.Outlined.FlightTakeoff),
            HubItem("projects", "Projects", Icons.Outlined.AccountTree),
            HubItem("knowledge", "Knowledge vault", Icons.Outlined.AutoStories),
            HubItem("research", "Research studio", Icons.Outlined.TravelExplore),
            HubItem("flashcards", "Flashcards", Icons.Outlined.Style),
            HubItem("study", "Learning", Icons.Outlined.School),
            HubItem("capture_inbox", "Captured", Icons.Outlined.Inbox),
            HubItem("model_lab", "Model lab", Icons.Outlined.Science),
            HubItem("plugins", "Plugins", Icons.Outlined.Extension)
        )
    )

    /** Everything with a date to remember: bills, renewals, services, documents and birthdays. */
    val reminders = Hub(
        "reminders_hub", "Reminders", "Renewals, services, bills and dates", Icons.Outlined.Alarm,
        listOf(
            HubItem("import", "Find in SMS & Gmail", Icons.Outlined.MarkEmailRead),
            HubItem("reminders", "My reminders", Icons.Outlined.Alarm),
            HubItem("alerts", "Due soon", Icons.Outlined.NotificationsActive),
            HubItem("vehicles", "Vehicle service", Icons.Outlined.DirectionsCar),
            HubItem("maintenance", "Home service", Icons.Outlined.Build),
            HubItem("documents", "Document renewals", Icons.Outlined.FolderShared),
            HubItem("policies", "Insurance policies", Icons.Outlined.Shield),
            HubItem("subscriptions", "Subscriptions", Icons.Outlined.Subscriptions),
            HubItem("cards", "Card bills", Icons.Outlined.CreditCard),
            HubItem("birthdays", "Birthdays", Icons.Outlined.Cake)
        )
    )

    /** Hubs that open their own screen (Health has its own dashboard, Money is the Finance tab). */
    val screens: Map<String, Hub> = listOf(home, life, reminders, apps).associateBy { it.route }

    /** Every route that lives inside a hub, so it is left off the More grid. */
    val grouped: Set<String> = listOf(health, money, home, life, reminders, apps).flatMap { h -> h.items.map { it.route } }.toSet()
}

/** The access section a screen belongs to, so a section set to None disappears from menus. */
fun routeSection(route: String): String? = ModuleByRoute[route]?.let { com.familyhub.app.family.Permissions.sectionOf(it.collection, it.typeValue) }
    ?: when (route) {
        "finance" -> "finance"
        "calendar" -> "calendar"
        "documents" -> "documents"
        "health_hub", "gym" -> "health"
        "chats" -> "chat"
        "trips", "travel" -> "travel"
        else -> null
    }

/** Whether a screen (or a hub with at least one visible screen) is shown to this person. */
fun routeVisible(route: String, a: com.familyhub.app.family.AccessState.Access = com.familyhub.app.family.AccessState.now): Boolean {
    if (!a.restricted) return true
    val hub = listOf(Hubs.health, Hubs.money, Hubs.home, Hubs.life, Hubs.reminders, Hubs.apps).firstOrNull { it.route == route }
    if (hub != null) return hub.items.any { routeVisible(it.route, a) }
    return a.canSee(routeSection(route))
}

/** A top category on the Home screen, with how many entries it holds for the chosen view. */
data class HomeCategory(
    val route: String,
    val title: String,
    val icon: ImageVector,
    val unit: String,
    val count: (Map<String, List<Rec>>, (Rec) -> Boolean) -> Int
)

private val HEALTH_TYPES = setOf("medicine", "vital", "workout", "habit", "health", "period", "emergency", "food")
private val REMINDER_TYPES = setOf("reminder", "maintenance", "vehicle", "document", "subscription", "card", "birthday", "policy")
private val LIFE_TYPES = setOf("birthday", "school", "memory", "notice", "note")

private fun monthStart(): Long = java.util.Calendar.getInstance().apply {
    set(java.util.Calendar.DAY_OF_MONTH, 1)
    set(java.util.Calendar.HOUR_OF_DAY, 0)
    set(java.util.Calendar.MINUTE, 0)
    set(java.util.Calendar.SECOND, 0)
    set(java.util.Calendar.MILLISECOND, 0)
}.timeInMillis

val HomeCategories: List<HomeCategory> = listOf(
    HomeCategory("finance", "Finance", Icons.Outlined.AccountBalanceWallet, "this month") { d, f ->
        val m = monthStart()
        d["expenses"].orEmpty().count { f(it) && !it.bool("isDeleted") && (it.lng("dateMillis") ?: 0L) >= m }
    },
    HomeCategory("health_hub", "Health", Icons.Outlined.FavoriteBorder, "entries") { d, f ->
        d["items"].orEmpty().count { f(it) && it.str("type") in HEALTH_TYPES }
    },
    HomeCategory("reminders_hub", "Reminders", Icons.Outlined.Alarm, "set") { d, f ->
        d["items"].orEmpty().count { f(it) && it.str("type") in REMINDER_TYPES }
    },
    HomeCategory("calendar", "Calendar", Icons.Outlined.CalendarMonth, "upcoming") { d, f ->
        val today = startOfDay(System.currentTimeMillis())
        d["events"].orEmpty().count { f(it) && !it.bool("isDeleted") && (it.lng("startTimeMillis") ?: 0L) >= today }
    },
    HomeCategory("home_hub", "Home", Icons.Outlined.HomeWork, "to do") { d, f ->
        d["tasks"].orEmpty().count { f(it) && !it.bool("isCompleted") } +
            d["items"].orEmpty().count { f(it) && it.str("type") == "chore" && !it.bool("done") }
    },
    HomeCategory("life_hub", "Family Life", Icons.Outlined.FamilyRestroom, "saved") { d, f ->
        d["items"].orEmpty().count { f(it) && it.str("type") in LIFE_TYPES } + d["trips"].orEmpty().count { f(it) }
    },
    HomeCategory("documents", "Documents", Icons.Outlined.FolderShared, "saved") { d, f ->
        d["items"].orEmpty().count { f(it) && it.str("type") == "document" }
    },
    HomeCategory("assistant", "Ask AI", Icons.Outlined.AutoAwesome, "") { _, _ -> 0 }
)

/** Home categories in the person's order, without the hidden ones. */
fun arrangedHomeCategories(order: List<String>, hidden: Set<String>): List<HomeCategory> {
    val pos = order.withIndex().associate { it.value to it.index }
    return HomeCategories.withIndex()
        .sortedBy { (i, c) -> pos[c.route] ?: (order.size + i) }
        .map { it.value }
        .filter { it.route !in hidden && routeVisible(it.route) }
}

/** Which records a Home view counts: the family's shared ones, or the person's own. */
fun homeViewFilter(familyView: Boolean, uid: String, name: String): (Rec) -> Boolean {
    if (familyView) return { r -> r[PRIVATE_FLAG] != true }
    val first = name.substringBefore(' ').lowercase()
    return { r ->
        r[PRIVATE_FLAG] == true || r.str("createdByUid") == uid || r.str("memberUid") == uid ||
            listOf("memberName", "assignedToName", "assignedTo", "createdByName").any { k ->
                val v = r.str(k).lowercase()
                v.isNotBlank() && first.isNotBlank() && (v == name.lowercase() || v.substringBefore(' ') == first)
            }
    }
}

/** How many records a hub item holds, or null for screens that are not plain lists. */
fun hubCount(env: AppEnv, route: String): Int? {
    val def = ModuleByRoute[route] ?: return null
    return recordsFor(def, env.data[def.collection].orEmpty()).size.takeIf { it > 0 }
}

/**
 * A label that steps its size down instead of splitting a word across lines
 * ("Maintenance" rather than "Maintenan / ce").
 */
@Composable
fun FitLabel(
    text: String,
    style: TextStyle,
    modifier: Modifier = Modifier,
    maxLines: Int = 2,
    textAlign: TextAlign = TextAlign.Center,
    color: Color = Color.Unspecified
) {
    var size by remember(text) { mutableStateOf(style.fontSize) }
    Text(
        text,
        style = style.copy(fontSize = size),
        color = color,
        textAlign = textAlign,
        maxLines = maxLines,
        overflow = TextOverflow.Ellipsis,
        modifier = modifier,
        onTextLayout = { r ->
            var broken = r.hasVisualOverflow
            for (i in 0 until r.lineCount - 1) {
                val end = r.getLineEnd(i, visibleEnd = true)
                if (end in 1 until text.length && text[end - 1].isLetterOrDigit() && text[end].isLetterOrDigit()) broken = true
            }
            if (broken && size.isSp && size.value > 9f) size = (size.value - 1f).sp
        }
    )
}

/** A hub's screens as one grouped list (icon, name, count), like the iPhone Settings app. */
@Composable
fun HubTiles(all: List<HubItem>, onOpen: (String) -> Unit, counts: (String) -> Int? = { null }) {
    val access by com.familyhub.app.family.AccessState.flow.collectAsState()
    val items = all.filter { routeVisible(it.route, access) }
    com.familyhub.app.core.theme.GroupedSection {
        items.forEachIndexed { i, item ->
            com.familyhub.app.core.theme.GroupedRow(
                item.title, icon = item.icon, tile = i,
                value = counts(item.route)?.let { if (it > 99) "99+" else it.toString() },
                divider = i < items.lastIndex
            ) { onOpen(item.route) }
        }
    }
}

private val AppHubSections = listOf(
    "SARAH AI & agents" to listOf(
        HubItem("assistant", "Ask SARAH AI", Icons.Outlined.AutoAwesome),
        HubItem("agent", "AI tasks", Icons.Outlined.Assistant),
        HubItem("agent_tasks", "Agent task history", Icons.Outlined.TaskAlt),
        HubItem("omni", "AI command center", Icons.Outlined.DashboardCustomize),
        HubItem("ai_memory", "AI memory", Icons.Outlined.Psychology),
        HubItem("model_lab", "Model lab", Icons.Outlined.Science),
        HubItem("ai_providers", "AI providers", Icons.Outlined.Tune),
        HubItem("automations", "Automations", Icons.Outlined.AutoMode)
    ),
    "Chats & family" to listOf(
        HubItem("chats", "Messages", Icons.Outlined.ChatBubbleOutline),
        HubItem("calls", "Calls", Icons.Outlined.Call),
        HubItem("family", "Family", Icons.Outlined.Groups),
        HubItem("family_inbox", "Family inbox", Icons.Outlined.Inbox),
        HubItem("decisions", "Family decisions", Icons.Outlined.HowToVote),
        HubItem("safety", "Family safety", Icons.Outlined.Shield)
    ),
    "Plans, work & documents" to listOf(
        HubItem("planner", "Daily planner", Icons.Outlined.Today),
        HubItem("calendar", "Calendar", Icons.Outlined.CalendarMonth),
        HubItem("reminders_hub", "Reminders", Icons.Outlined.Alarm),
        HubItem("notes", "Family notes", Icons.Outlined.StickyNote2),
        HubItem("documents", "Documents", Icons.Outlined.Description),
        HubItem("meeting_notes", "Meeting notes", Icons.Outlined.Groups),
        HubItem("projects", "Projects", Icons.Outlined.AccountTree),
        HubItem("capture_inbox", "Captured items", Icons.Outlined.Inbox)
    ),
    "Learn, code & research" to listOf(
        HubItem("study", "Learning", Icons.Outlined.School),
        HubItem("flashcards", "Flashcards", Icons.Outlined.Style),
        HubItem("research", "Research studio", Icons.Outlined.TravelExplore),
        HubItem("knowledge", "Knowledge vault", Icons.Outlined.AutoStories),
        HubItem("agent_jobs", "Job applications", Icons.Outlined.Work),
        HubItem("career_profile", "Career profile", Icons.Outlined.Badge)
    ),
    "Money & business" to listOf(
        HubItem("finance", "Money dashboard", Icons.Outlined.AccountBalanceWallet),
        HubItem("accounts_home", "Accounts", Icons.Outlined.AccountBalance),
        HubItem("loans_home", "Loans & EMIs", Icons.Outlined.RequestQuote),
        HubItem("due_calendar", "Bills due", Icons.Outlined.EventNote),
        HubItem("reports", "Finance reports", Icons.Outlined.Description),
        HubItem("budget_planner", "Budgets", Icons.Outlined.Savings),
        HubItem("money_intel", "Money insights", Icons.Outlined.PieChart)
    ),
    "Health & wellbeing" to listOf(
        HubItem("health_hub", "Health & fitness", Icons.Outlined.FavoriteBorder),
        HubItem("gym", "Gym & fitness coach", Icons.Outlined.FitnessCenter),
        HubItem("medicines", "Medicines", Icons.Outlined.Medication),
        HubItem("vitals", "Vitals", Icons.Outlined.MonitorHeart)
    ),
    "Travel & places" to listOf(
        HubItem("travel", "Trips", Icons.Outlined.FlightTakeoff),
        HubItem("agent_trip", "Plan a trip", Icons.Outlined.FlightTakeoff),
        HubItem("agent_cab", "Book a cab", Icons.Outlined.LocalTaxi),
        HubItem("places", "Saved places", Icons.Outlined.Place)
    ),
    "Home, shopping & memories" to listOf(
        HubItem("home_hub", "Home & living", Icons.Outlined.HomeWork),
        HubItem("shopping", "Shopping lists", Icons.Outlined.ShoppingCart),
        HubItem("wishlist", "Saved products", Icons.Outlined.FavoriteBorder),
        HubItem("orders", "Orders & returns", Icons.Outlined.LocalShipping),
        HubItem("life_hub", "Family life", Icons.Outlined.FamilyRestroom),
        HubItem("memories", "Photo memories", Icons.Outlined.PhotoLibrary)
    ),
    "Apps, services & privacy" to listOf(
        HubItem("browser", "Browser", Icons.Outlined.Language),
        HubItem("services", "Services", Icons.Outlined.GridView),
        HubItem("tools", "Utilities", Icons.Outlined.Handyman),
        HubItem("connectors", "Connected apps", Icons.Outlined.Link),
        HubItem("plugins", "Plugins", Icons.Outlined.Extension),
        HubItem("themes", "Themes", Icons.Outlined.Palette),
        HubItem("app_design", "App design", Icons.Outlined.Dashboard),
        HubItem("privacy", "Privacy center", Icons.Outlined.Lock),
        HubItem("approvals", "Approvals", Icons.Outlined.VerifiedUser)
    )
)

/** A hub's own screen: a short intro and a grouped list of its screens. */
@Composable
fun HubScreen(hub: Hub, env: AppEnv) {
    val access by com.familyhub.app.family.AccessState.flow.collectAsState()
    val isAppHub = hub == Hubs.apps
    var query by rememberSaveable(hub.route) { mutableStateOf("") }
    val words = query.trim().split(Regex("\\s+")).filter(String::isNotBlank)
    val sections = (if (isAppHub) AppHubSections else listOf(null to hub.items)).mapNotNull { (title, items) ->
        val visible = items.filter { item ->
            routeVisible(item.route, access) && words.all { word ->
                item.title.contains(word, ignoreCase = true) || title?.contains(word, ignoreCase = true) == true
            }
        }
        if (visible.isEmpty()) null else title to visible
    }
    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = hub.title, onBack = env.onBack)
        androidx.compose.foundation.lazy.LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Text(
                    hub.subtitle,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f),
                    modifier = Modifier.padding(start = 4.dp)
                )
            }
            if (isAppHub) item {
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    label = { Text("Search all existing apps and tools") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) }
                )
            }
            if (sections.isEmpty() && isAppHub) item {
                Text(if (words.isEmpty()) "No apps available." else "No apps or tools match your search.")
            }
            sections.forEach { (title, visible) ->
                item(key = title ?: hub.route) {
                    com.familyhub.app.core.theme.GroupedSection(title = title) {
                        visible.forEachIndexed { i, item ->
                            val count = hubCount(env, item.route)
                            com.familyhub.app.core.theme.GroupedRow(
                                item.title, icon = item.icon, tile = i,
                                value = count?.let { "$it" },
                                divider = i < visible.lastIndex
                            ) { env.navigate(item.route) }
                        }
                    }
                }
            }
        }
    }
}
