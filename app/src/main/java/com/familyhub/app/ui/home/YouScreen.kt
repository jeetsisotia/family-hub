package com.familyhub.app.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.brand.Brand
import com.familyhub.app.core.platform.EmergencyStop
import com.familyhub.app.core.theme.BrandColors
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.hub.routeVisible
import com.familyhub.app.ui.navigation.SecondaryDestination
import com.familyhub.app.ui.stringList

data class LibItem(val route: String, val label: String, val icon: ImageVector)
data class LibCategory(val title: String, val color: Color, val items: List<LibItem>)

/** The app library: every area exactly once, grouped. It is App Hub; You keeps profile, family and account. */
val LIBRARY: List<LibCategory> = listOf(
    LibCategory("Money", Color(0xFF1F7A5A), listOf(
        // Common daily jobs first, then planning, analysis and maintenance. Every destination is direct.
        LibItem("finance", "Finance", Icons.Outlined.AccountBalanceWallet),
        LibItem("transactions", "Transactions", Icons.Outlined.ReceiptLong),
        LibItem("accounts_home", "Accounts", Icons.Outlined.AccountBalance),
        LibItem("cards", "Credit cards", Icons.Outlined.CreditCard),
        LibItem("loans_home", "Loans & EMIs", Icons.Outlined.RequestQuote),
        LibItem("due_calendar", "Bills due", Icons.Outlined.EventNote),
        LibItem("transfer", "Transfer", Icons.Outlined.SwapHoriz),
        LibItem("settle", "Settle up", Icons.Outlined.Handshake),
        LibItem("budget_planner", "Budgets", Icons.Outlined.PieChart),
        LibItem("investments_home", "Investments", Icons.Outlined.ShowChart),
        LibItem("goals", "Savings goals", Icons.Outlined.Savings),
        LibItem("challenges", "Savings challenges", Icons.Outlined.EmojiEvents),
        LibItem("subscriptions", "Subscriptions", Icons.Outlined.Subscriptions),
        LibItem("recurring", "Recurring payments", Icons.Outlined.EventRepeat),
        LibItem("policies", "Insurance policies", Icons.Outlined.Shield),
        LibItem("card_rewards", "Card rewards", Icons.Outlined.CreditCard),
        LibItem("insurance_claims", "Insurance claims", Icons.Outlined.Shield),
        LibItem("tax_records", "Tax records", Icons.Outlined.ReceiptLong),
        LibItem("money_plans", "Plans & reviews", Icons.Outlined.EventNote),
        LibItem("insights", "Insights", Icons.Outlined.Insights),
        LibItem("money_intel", "Money insights", Icons.Outlined.Lightbulb),
        LibItem("forecast", "Month-end forecast", Icons.Outlined.ShowChart),
        LibItem("fin_health", "Financial health", Icons.Outlined.MonitorHeart),
        LibItem("reports", "Reports", Icons.Outlined.Description),
        LibItem("fx_report", "Foreign currency", Icons.Outlined.SwapHoriz),
        LibItem("finance_all", "All ledger entries", Icons.Outlined.ReceiptLong),
        LibItem("categories", "Categories", Icons.Outlined.Category),
        LibItem("merchant_rules", "Category rules", Icons.Outlined.Rule),
        LibItem("import", "Import bank alerts", Icons.Outlined.MarkEmailRead),
        LibItem("statement_import", "Import statement", Icons.Outlined.Description),
        LibItem("accuracy", "Check for mistakes", Icons.Outlined.FactCheck)
    )),
    LibCategory("Health", Color(0xFFB23A4E), listOf(
        LibItem("health_hub", "Health overview", Icons.Outlined.FavoriteBorder), LibItem("gym", "Gym", Icons.Outlined.FitnessCenter),
        LibItem("medicines", "Medicines", Icons.Outlined.Medication), LibItem("periods", "Periods", Icons.Outlined.WaterDrop),
        LibItem("food", "Food diary", Icons.Outlined.Restaurant), LibItem("vitals", "Health readings", Icons.Outlined.MonitorHeart),
        LibItem("workouts", "Workouts", Icons.Outlined.DirectionsRun), LibItem("health", "Doctors & records", Icons.Outlined.MedicalServices)
    )),
    LibCategory("Life", Color(0xFFB8893B), listOf(
        LibItem("calendar", "Calendar", Icons.Outlined.CalendarMonth), LibItem("planner", "Daily planner", Icons.Outlined.Today),
        LibItem("reminders", "Reminders", Icons.Outlined.Alarm), LibItem("alerts", "Due soon", Icons.Outlined.NotificationsActive),
        LibItem("habits", "Habits", Icons.Outlined.SelfImprovement), LibItem("notes", "Family notes", Icons.Outlined.StickyNote2),
        LibItem("capture_inbox", "Captured", Icons.Outlined.Inbox), LibItem("weekly_brief", "Weekly brief", Icons.Outlined.Summarize)
    )),
    LibCategory("Family", Color(0xFFA4673F), listOf(
        LibItem("family", "Members", Icons.Outlined.Groups), LibItem("command_centre", "Command centre", Icons.Outlined.SpaceDashboard),
        LibItem("family_inbox", "Family inbox", Icons.Outlined.MoveToInbox), LibItem("decisions", "Decisions", Icons.Outlined.HowToVote),
        LibItem("safety", "Safety & SOS", Icons.Outlined.Shield), LibItem("birthdays", "Birthdays", Icons.Outlined.Cake),
        LibItem("school", "School", Icons.Outlined.Backpack), LibItem("notices", "Notice board", Icons.Outlined.Campaign),
        LibItem("staff", "Staff", Icons.Outlined.Badge), LibItem("emergency", "Emergency info", Icons.Outlined.LocalHospital),
        LibItem("shared_with_me", "Shared with you", Icons.Outlined.Share), LibItem("activity", "Activity", Icons.Outlined.History),
        LibItem("chats", "Chat", Icons.Outlined.ChatBubbleOutline), LibItem("calls", "Calls", Icons.Outlined.Call)
    )),
    LibCategory("Home & Living", Color(0xFF3E7D74), listOf(
        LibItem("shopping", "Shopping list", Icons.Outlined.ShoppingCart), LibItem("household", "Household", Icons.Outlined.HomeWork),
        LibItem("meals", "Meal planner", Icons.Outlined.RamenDining), LibItem("maintenance", "Maintenance", Icons.Outlined.Build),
        LibItem("property", "Property", Icons.Outlined.Apartment), LibItem("pets", "Pets", Icons.Outlined.Pets),
        LibItem("orders", "Orders & returns", Icons.Outlined.LocalShipping), LibItem("wishlist", "Saved products", Icons.Outlined.BookmarkBorder),
        LibItem("chores", "Chores", Icons.Outlined.CleaningServices), LibItem("home_vault", "Home vault", Icons.Outlined.Inventory2)
    )),
    LibCategory("Travel & Vehicles", Color(0xFF4B3A78), listOf(
        LibItem("travel", "Travel", Icons.Outlined.FlightTakeoff), LibItem("vehicles", "Vehicles", Icons.Outlined.DirectionsCar),
        LibItem("places", "Saved places", Icons.Outlined.Place), LibItem("agent_trip", "Plan a trip", Icons.Outlined.Luggage),
        LibItem("agent_cab", "Book a cab", Icons.Outlined.LocalTaxi)
    )),
    LibCategory("Work & Learning", Color(0xFF34508C), listOf(
        LibItem("documents", "Documents", Icons.Outlined.FolderShared), LibItem("knowledge", "Knowledge vault", Icons.Outlined.AutoStories),
        LibItem("research", "Research studio", Icons.Outlined.TravelExplore), LibItem("flashcards", "Flashcards", Icons.Outlined.Style),
        LibItem("study", "Learning", Icons.Outlined.School), LibItem("agent_jobs", "Job applications", Icons.Outlined.Work),
        LibItem("meeting_notes", "Meeting notes", Icons.Outlined.Groups), LibItem("projects", "Projects", Icons.Outlined.AccountTree),
        LibItem("automations", "Automations", Icons.Outlined.Bolt),
        LibItem("career_profile", "Career profile", Icons.Outlined.Badge)
    )),
    LibCategory("Studio & Tools", Color(0xFF5B5D66), listOf(
        LibItem("services", "Services", Icons.Outlined.Apps),
        LibItem("tools", "Utilities", Icons.Outlined.Handyman),
        LibItem("browser", "Browser", Icons.Outlined.Language),
        LibItem("memories", "Memories", Icons.Outlined.PhotoLibrary), LibItem("agent_tasks", "Tasks for me", Icons.Outlined.SmartToy),
        LibItem("agent", "AI tasks", Icons.Outlined.Hub),
        LibItem("model_lab", "Model lab", Icons.Outlined.Science),
        LibItem("assistant", "SARAH", Icons.Outlined.AutoAwesome), LibItem("omni", "AI command center", Icons.Outlined.SpaceDashboard),
        LibItem("approvals", "Approvals", Icons.Outlined.Shield)
    )),
)

/** Direct destinations used by Customize Explore. Legacy saved aliases are expanded below until the person saves again. */
val ExploreDestinations: List<SecondaryDestination> = LIBRARY.flatMap { category ->
    category.items.map { item -> SecondaryDestination(item.route, item.label, item.icon, category.title) }
}

private fun legacyCatalogueRoutes(savedRoute: String): Set<String> = when (savedRoute) {
    "money_features" -> LIBRARY.firstOrNull { it.title == "Money" }?.items.orEmpty().mapTo(linkedSetOf()) { it.route }
    "home_hub" -> com.familyhub.app.ui.hub.Hubs.home.items.mapTo(linkedSetOf()) { it.route }
    "life_hub" -> com.familyhub.app.ui.hub.Hubs.life.items.mapTo(linkedSetOf()) { it.route }
    "reminders_hub" -> com.familyhub.app.ui.hub.Hubs.reminders.items.mapTo(linkedSetOf()) { it.route }
    "apps_hub" -> com.familyhub.app.ui.hub.Hubs.apps.items.mapTo(linkedSetOf()) { it.route }
    // "more" named the container itself, not every item in it. It has no direct Explore destination.
    "more" -> setOf("more")
    else -> setOf(savedRoute)
}

/**
 * A hidden old hub tile named only that container, never the features inside it: hiding "Reminders" long ago must not hide
 * Credit cards or Documents now. So the containers hide nothing; items hidden by their own name stay hidden.
 */
private val legacyContainers = setOf("money_features", "home_hub", "life_hub", "reminders_hub", "apps_hub", "more")

fun expandExploreHiddenRoutes(saved: Set<String>): Set<String> = saved - legacyContainers

private fun savedRouteRanks(saved: List<String>): Map<String, Int> {
    val ranks = linkedMapOf<String, Int>()
    saved.forEachIndexed { index, route ->
        legacyCatalogueRoutes(route).forEach { expanded -> ranks.putIfAbsent(expanded, index) }
    }
    return ranks
}

fun expandExploreOrder(saved: List<String>): List<String> {
    val ranks = savedRouteRanks(saved)
    return ExploreDestinations.withIndex()
        .sortedWith(compareBy<IndexedValue<SecondaryDestination>> { ranks[it.value.route] ?: Int.MAX_VALUE }.thenBy { it.index })
        .map { it.value.route }
}

/**
 * App Hub: every tool in one place, searchable, grouped, with the Personal | Family filter.
 * (Owner recording, 4 Dec 2026: You and App Hub both listed tools; now App Hub is the one library.)
 */
@Composable
fun AppHubScreen(env: AppEnv, categoryFocus: String? = null, showBack: Boolean = false) {
    var q by remember(env.uid, env.familyId, categoryFocus) { mutableStateOf("") }
    val ctxY = androidx.compose.ui.platform.LocalContext.current
    remember { Space.load(ctxY); 0 }
    val fam = Space.family.value
    val access by com.familyhub.app.family.AccessState.flow.collectAsState()
    val words = remember(q) { com.familyhub.app.ui.navigation.ExploreSearch.words(q) }
    val savedOrder = env.userDoc.stringList("moduleOrder")
    val savedHidden = env.userDoc.stringList("hiddenModules").toSet()
    val hiddenRoutes = remember(savedHidden) { expandExploreHiddenRoutes(savedHidden) }
    val routeRanks = remember(savedOrder) { savedRouteRanks(savedOrder) }
    // The one check for both spaces: not hidden, allowed for this person, and matching every typed word.
    fun offered(item: LibItem, category: LibCategory): Boolean =
        item.route !in hiddenRoutes && routeVisible(item.route, access) &&
            com.familyhub.app.ui.navigation.ExploreSearch.matches(
                item.route, item.label, category.title, words,
                com.familyhub.app.core.theme.Lang.w(item.label), com.familyhub.app.core.theme.Lang.w(category.title)
            )
    val cats = LIBRARY.withIndex().asSequence()
        .filter { (_, category) -> categoryFocus == null || category.title == categoryFocus }
        .mapNotNull { (categoryIndex, category) ->
            val items = category.items.filter { item ->
                offered(item, category) && com.familyhub.app.ui.navigation.RouteScopeRegistry.visibleIn(item.route, fam)
            }.withIndex().sortedWith(
                compareBy<IndexedValue<LibItem>> { routeRanks[it.value.route] ?: Int.MAX_VALUE }
                    .thenBy { it.index }
            ).map { it.value }
            category.copy(items = items).takeIf { items.isNotEmpty() }?.let {
                Triple(categoryIndex, items.minOf { item -> routeRanks[item.route] ?: Int.MAX_VALUE }, it)
            }
        }
        .sortedWith(compareBy<Triple<Int, Int, LibCategory>> { it.second }.thenBy { it.first })
        .map { it.third }
        .toList()
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            if (showBack) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = env.onBack) {
                        Icon(Icons.Outlined.ArrowBack, contentDescription = "Back")
                    }
                    Text(categoryFocus ?: "Explore", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                }
            }
            OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth(), singleLine = true, label = { Text("Search workspaces") },
                leadingIcon = { Icon(Icons.Outlined.Search, null) },
                trailingIcon = if (q.isNotEmpty()) {
                    { IconButton(onClick = { q = "" }, modifier = Modifier.size(48.dp)) {
                        Icon(Icons.Outlined.Close, contentDescription = "Clear workspace search")
                    } }
                } else null,
                shape = RoundedCornerShape(14.dp))
            Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(!fam, { Space.set(ctxY, false) }, label = { Text("Personal") }, leadingIcon = { Icon(Icons.Outlined.Person, null, Modifier.size(16.dp)) })
                FilterChip(fam, { Space.set(ctxY, true) }, label = { Text(env.family.name.ifBlank { "Family" }) }, leadingIcon = { Icon(Icons.Outlined.Groups, null, Modifier.size(16.dp)) })
            }
        }
        // Something that lives in the other space is never reported as missing: say where it is, with the switch beside it.
        val elsewhere = if (words.isEmpty()) emptyList() else LIBRARY
            .filter { categoryFocus == null || it.title == categoryFocus }
            .flatMap { category -> category.items.filter { item ->
                offered(item, category) && !com.familyhub.app.ui.navigation.RouteScopeRegistry.visibleIn(item.route, fam) &&
                    com.familyhub.app.ui.navigation.RouteScopeRegistry.visibleIn(item.route, !fam)
            } }
        if (cats.isEmpty() && elsewhere.isEmpty()) item { Text(if (words.isEmpty()) "Everything here is hidden. Show items again in Customize." else "Nothing matches \"$q\".", Modifier.padding(8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant) }
        items(cats, key = { it.title }) { c -> LibraryCategory(c, env, searching = q.isNotBlank(), familySpace = fam) }
        if (elsewhere.isNotEmpty()) item(key = "other-space") {
            val space = if (fam) "Personal" else env.family.name.ifBlank { "Family" }
            Column(Modifier.fillMaxWidth().padding(8.dp)) {
                Text("In $space: " + elsewhere.take(4).joinToString(", ") { it.label } + (if (elsewhere.size > 4) " and ${elsewhere.size - 4} more" else ""),
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                TextButton(onClick = { Space.set(ctxY, !fam) }) { Text("Show in $space") }
            }
        }
    }
}

@Composable
private fun LibraryCategory(c: LibCategory, env: AppEnv, searching: Boolean, familySpace: Boolean) {
    // Keep expansion local to this account, category and active space. Search always shows all matches.
    var expanded by remember(env.uid, env.familyId, familySpace, c.title) { mutableStateOf(false) }
    val fontScale = androidx.compose.ui.platform.LocalDensity.current.fontScale
    Column {
        Text(com.familyhub.app.core.theme.Lang.w(c.title), style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(bottom = 6.dp))
        GlassCard {
            BoxWithConstraints(Modifier.fillMaxWidth().padding(6.dp)) {
                val columns = (maxWidth.value / (86f * fontScale)).toInt().coerceIn(2, 6)
                val shown = if (searching || expanded) c.items else c.items.take(columns)
                Column {
                    for (row in shown.chunked(columns)) {
                        Row(Modifier.fillMaxWidth()) {
                            for (item in row) {
                                Column(
                                    Modifier.weight(1f).clip(RoundedCornerShape(10.dp))
                                        .clickable { env.navigate(item.route) }.padding(horizontal = 4.dp, vertical = 8.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    val dark = com.familyhub.app.core.theme.LocalGlassDark.current
                                    val tone = androidx.compose.ui.graphics.lerp(c.color, if (dark) Color.White else Color.Black, if (dark) 0.45f else 0.18f)
                                    Box(Modifier.size(40.dp).clip(RoundedCornerShape(10.dp))
                                        .background(MaterialTheme.colorScheme.surfaceVariant), contentAlignment = Alignment.Center) {
                                        Icon(item.icon, null, tint = tone, modifier = Modifier.size(23.dp))
                                    }
                                    Text(item.label, style = MaterialTheme.typography.labelMedium,
                                        textAlign = androidx.compose.ui.text.style.TextAlign.Center, modifier = Modifier.padding(top = 4.dp))
                                }
                            }
                            repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
                        }
                    }
                    if (!searching && c.items.size > columns) {
                        TextButton(onClick = { expanded = !expanded }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                            Text(if (expanded) "Show less" else "Show ${c.items.size - columns} more")
                        }
                    }
                }
            }
        }
    }
}

/** One titled group of rows on the You page. */
@Composable
private fun YouGroup(title: String, rows: List<Triple<String, String, ImageVector>>, onOpen: (String) -> Unit, extra: (@Composable () -> Unit)? = null) {
    if (rows.isEmpty() && extra == null) return
    Column {
        Text(
            title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(start = 4.dp, bottom = 6.dp)
        )
        com.familyhub.app.core.theme.GroupedSection {
            rows.forEachIndexed { index, (route, label, icon) ->
                com.familyhub.app.core.theme.GroupedRow(
                    com.familyhub.app.core.theme.Lang.w(label), icon = icon,
                    tile = route.hashCode().ushr(1) % 9, divider = index < rows.lastIndex || extra != null
                ) { onOpen(route) }
            }
            extra?.invoke()
        }
    }
}

/**
 * You (UAT of build 244): profile and the active space, then Family Centre, Privacy & Security,
 * Personalization, Settings and Help & About. Each destination appears once; App Hub is the header shortcut, so the
 * large "Open App Hub" button is gone. Family budget lives in Money Insights and the invite code in Members and
 * invites, so neither is repeated here.
 */
@Composable
fun YouScreen(env: AppEnv) {
    val stop by EmergencyStop.on.collectAsState()
    val ctxY = androidx.compose.ui.platform.LocalContext.current
    remember { Space.load(ctxY); 0 }
    val fam = Space.family.value
    var language by remember { mutableStateOf(false) }
    val hi by com.familyhub.app.core.theme.Lang.hindi
    if (language) com.familyhub.app.core.theme.GlassDialog(
        onDismissRequest = { language = false },
        title = { Text("Language · भाषा") },
        text = {
            Column {
                listOf(false to "English", true to "हिन्दी (Hindi)").forEach { (isHindi, label) ->
                    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable { com.familyhub.app.core.theme.Lang.set(ctxY, isHindi); language = false },
                        verticalAlignment = Alignment.CenterVertically) {
                        RadioButton(selected = hi == isHindi, onClick = { com.familyhub.app.core.theme.Lang.set(ctxY, isHindi); language = false })
                        Text(label)
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = { language = false }) { Text("Done") } }
    )
    val familyRows = listOf(
        Triple("family", "Members and invitations", Icons.Outlined.Groups),
        Triple("families", "Families", Icons.Outlined.Diversity3),
        Triple("children", "Children & guardians", Icons.Outlined.ChildCare)
    ).filter { routeVisible(it.first) }
    val privacyRows = listOf(
        Triple("space_sharing", "Personal sharing", Icons.Outlined.Share),
        Triple("privacy", "Privacy & security", Icons.Outlined.Security)
    ).filter { routeVisible(it.first) }
    val personalRows = listOf(
        Triple("arrange_home", "Customize Home", Icons.Outlined.Dashboard),
        Triple("arrange", "Customize All modules", Icons.Outlined.Apps)
    )
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            GlassCard(onClick = { env.navigate("profile") }) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(52.dp).clip(CircleShape).background(BrandColors.gradient), contentAlignment = Alignment.Center) {
                        Text(env.profile.name.take(1).uppercase().ifBlank { "A" }, color = Color.White, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleLarge)
                    }
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(env.profile.name.ifBlank { "You" }, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Text(env.profile.email, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(env.family.name + if (env.isOwner) " · Owner" else if (env.isAdmin) " · Manager" else "", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                    }
                    Icon(Icons.Outlined.ChevronRight, null)
                }
            }
        }
        if (stop) item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer), onClick = { env.navigate("privacy") }) {
                Text("Emergency stop is on: agents, automations and outside actions are paused.", Modifier.padding(14.dp))
            }
        }
        item {
            Text("Showing", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 4.dp, bottom = 6.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(!fam, { Space.set(ctxY, false) }, label = { Text("Personal") }, leadingIcon = { Icon(Icons.Outlined.Person, null, Modifier.size(16.dp)) })
                FilterChip(fam, { Space.set(ctxY, true) }, label = { Text(env.family.name.ifBlank { "Family" }) }, leadingIcon = { Icon(Icons.Outlined.Groups, null, Modifier.size(16.dp)) })
            }
            Text(if (fam) "Home and App Hub show what your family shares." else "Home and App Hub show your own things (Only me).",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 4.dp, top = 4.dp))
        }
        item { YouGroup("Family Centre", familyRows, env.navigate) }
        item { YouGroup("Privacy & Security", privacyRows, env.navigate) }
        item {
            YouGroup("Personalization", personalRows, env.navigate) {
                ListItem(headlineContent = { Text("Language · भाषा") }, supportingContent = { Text(if (hi) "हिन्दी" else "English") },
                    leadingContent = { Icon(Icons.Outlined.Translate, null) }, trailingContent = { Icon(Icons.Outlined.ChevronRight, null) },
                    colors = ListItemDefaults.colors(containerColor = Color.Transparent), modifier = Modifier.clickable { language = true })
            }
        }
        item {
            YouGroup("Preferences", listOf(Triple("settings", "Settings", Icons.Outlined.Settings)), env.navigate)
        }
        item {
            Text("Help & About", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 4.dp, bottom = 8.dp))
            com.familyhub.app.update.UpdateSection()
        }
        item {
            // What's new in plain words, and the app tour again.
            com.familyhub.app.core.theme.GlassCard { Column(Modifier.padding(16.dp)) { com.familyhub.app.onboarding.VersionWhatsNew() } }
        }
        item {
            Text("${Brand.NAME} · ${Brand.TAGLINE}\n${Brand.FAMILY}", style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp, start = 4.dp))
        }
    }
}
