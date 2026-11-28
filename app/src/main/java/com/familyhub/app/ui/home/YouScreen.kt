package com.familyhub.app.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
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

data class LibItem(val route: String, val label: String, val icon: ImageVector)
data class LibCategory(val title: String, val color: Color, val items: List<LibItem>)

/** The app library: every area exactly once, grouped. Home shows only a summary; this is where things live. */
val LIBRARY: List<LibCategory> = listOf(
    LibCategory("Money", Color(0xFF30B0C7), listOf(
        LibItem("finance", "Finance", Icons.Rounded.AccountBalanceWallet), LibItem("accounts_home", "Accounts", Icons.Rounded.AccountBalance),
        LibItem("cards", "Cards", Icons.Rounded.CreditCard), LibItem("loans_home", "Loans & EMIs", Icons.Rounded.RequestQuote),
        LibItem("due_calendar", "Bills due", Icons.Rounded.EventNote), LibItem("budget_planner", "Budgets", Icons.Rounded.PieChart),
        LibItem("insights", "Insights", Icons.Rounded.Insights), LibItem("reports", "Reports", Icons.Rounded.Description),
        LibItem("subscriptions", "Subscriptions", Icons.Rounded.Subscriptions), LibItem("goals", "Savings goals", Icons.Rounded.Savings),
        LibItem("settle", "Settle up", Icons.Rounded.Handshake), LibItem("import", "Import bank SMS", Icons.Rounded.MarkEmailRead))),
    LibCategory("Health", Color(0xFFFF375F), listOf(
        LibItem("health_hub", "Health", Icons.Rounded.FavoriteBorder), LibItem("gym", "Gym", Icons.Rounded.FitnessCenter),
        LibItem("medicines", "Medicines", Icons.Rounded.Medication), LibItem("periods", "Periods", Icons.Rounded.WaterDrop),
        LibItem("food", "Food diary", Icons.Rounded.Restaurant), LibItem("vitals", "Vitals", Icons.Rounded.MonitorHeart))),
    LibCategory("Plan", Color(0xFFFF9F0A), listOf(
        LibItem("calendar", "Calendar", Icons.Rounded.CalendarMonth), LibItem("planner", "My day", Icons.Rounded.Today),
        LibItem("reminders", "Reminders", Icons.Rounded.Alarm), LibItem("reminders_hub", "Renewals", Icons.Rounded.EventRepeat),
        LibItem("projects", "Projects", Icons.Rounded.AccountTree), LibItem("meeting_notes", "Meetings", Icons.Rounded.Groups),
        LibItem("habits", "Habits", Icons.Rounded.SelfImprovement))),
    LibCategory("Home & life", Color(0xFF34C759), listOf(
        LibItem("shopping", "Shopping list", Icons.Rounded.ShoppingCart), LibItem("household", "Household", Icons.Rounded.HomeWork),
        LibItem("meals", "Meals", Icons.Rounded.RamenDining), LibItem("maintenance", "Maintenance", Icons.Rounded.Build),
        LibItem("vehicles", "Vehicles", Icons.Rounded.DirectionsCar), LibItem("property", "Property", Icons.Rounded.Apartment),
        LibItem("pets", "Pets", Icons.Rounded.Pets), LibItem("travel", "Travel", Icons.Rounded.FlightTakeoff),
        LibItem("memories", "Memories", Icons.Rounded.PhotoLibrary), LibItem("orders", "Orders", Icons.Rounded.LocalShipping),
        LibItem("wishlist", "Saved products", Icons.Rounded.BookmarkBorder), LibItem("places", "Places", Icons.Rounded.Place))),
    LibCategory("Docs & knowledge", Color(0xFF5E5CE6), listOf(
        LibItem("documents", "Documents", Icons.Rounded.FolderShared), LibItem("knowledge", "Knowledge", Icons.Rounded.AutoStories),
        LibItem("notes", "Notes", Icons.Rounded.StickyNote2), LibItem("research", "Research", Icons.Rounded.TravelExplore),
        LibItem("capture_inbox", "Captured", Icons.Rounded.Inbox), LibItem("flashcards", "Flashcards", Icons.Rounded.Style),
        LibItem("study", "Learning", Icons.Rounded.School), LibItem("agent_jobs", "Career", Icons.Rounded.Work))),
    LibCategory("Family", BrandColors.Family, listOf(
        LibItem("family", "Members", Icons.Rounded.Groups), LibItem("command_centre", "Family centre", Icons.Rounded.SpaceDashboard),
        LibItem("family_inbox", "Inbox", Icons.Rounded.MoveToInbox), LibItem("decisions", "Decisions", Icons.Rounded.HowToVote),
        LibItem("safety", "Safety & SOS", Icons.Rounded.Shield), LibItem("birthdays", "Birthdays", Icons.Rounded.Cake),
        LibItem("school", "School", Icons.Rounded.Backpack), LibItem("notices", "Notices", Icons.Rounded.Campaign),
        LibItem("staff", "Staff", Icons.Rounded.Badge), LibItem("emergency", "Emergency info", Icons.Rounded.LocalHospital),
        LibItem("shared_with_me", "Shared with you", Icons.Rounded.Share), LibItem("activity", "Activity", Icons.Rounded.History))),
    LibCategory("AI & automation", BrandColors.Violet, listOf(
        LibItem("agent_tasks", "Tasks for me", Icons.Rounded.SmartToy), LibItem("agent", "Agents", Icons.Rounded.Hub), LibItem("automations", "Automations", Icons.Rounded.Bolt),
        LibItem("agent_trip", "Plan a trip", Icons.Rounded.Luggage), LibItem("agent_cab", "Book a cab", Icons.Rounded.LocalTaxi),
        LibItem("ai_memory", "AI memory", Icons.Rounded.Psychology), LibItem("model_lab", "Model lab", Icons.Rounded.Science))),
    LibCategory("Apps & tools", Color(0xFF8E8E93), listOf(
        LibItem("connectors", "Connected apps", Icons.Rounded.Link), LibItem("services", "Services", Icons.Rounded.Apps),
        LibItem("plugins", "Plugins", Icons.Rounded.Extension), LibItem("tools", "Utilities", Icons.Rounded.Handyman),
        LibItem("more", "Everything A–Z", Icons.Rounded.GridView)))
)

private val ACCOUNT_ROWS = listOf(
    Triple("profile", "Profile", Icons.Rounded.Person), Triple("families", "Families", Icons.Rounded.Groups),
    Triple("approvals", "Approvals", Icons.Rounded.PanTool), Triple("space_sharing", "Personal sharing", Icons.Rounded.Share),
    Triple("children", "Children & guardians", Icons.Rounded.ChildCare), Triple("privacy", "Privacy centre", Icons.Rounded.Security),
    Triple("ai_settings", "AI (free Gemini key)", Icons.Rounded.AutoAwesome), Triple("ai_providers", "More AI providers (optional)", Icons.Rounded.Hub),
    Triple("data_tools", "Data & backup", Icons.Rounded.Backup), Triple("settings", "Settings", Icons.Rounded.Settings)
)

@Composable
fun YouScreen(env: AppEnv) {
    var q by remember { mutableStateOf("") }
    val stop by EmergencyStop.on.collectAsState()
    val cats = LIBRARY.mapNotNull { c ->
        c.copy(items = c.items.filter { routeVisible(it.route) && (q.isBlank() || it.label.contains(q, true) || c.title.contains(q, true)) }).takeIf { it.items.isNotEmpty() }
    }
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
                        Text(env.family.name + if (env.isAdmin) " · Admin" else "", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                    }
                    Icon(Icons.Rounded.ChevronRight, null)
                }
            }
        }
        if (stop) item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer), onClick = { env.navigate("privacy") }) {
                Text("Emergency stop is on: agents, automations and outside actions are paused.", Modifier.padding(14.dp))
            }
        }
        item {
            OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth(), singleLine = true, placeholder = { Text("Find anything in ${Brand.NAME}") },
                leadingIcon = { Icon(Icons.Rounded.Search, null) }, shape = RoundedCornerShape(14.dp))
        }
        items(cats, key = { it.title }) { c ->
            Column {
                Text(c.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 4.dp, bottom = 8.dp))
                GlassCard {
                    Column(Modifier.padding(vertical = 8.dp)) {
                        c.items.chunked(4).forEach { row ->
                            Row(Modifier.fillMaxWidth().padding(horizontal = 6.dp)) {
                                row.forEach { it2 ->
                                    Column(Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).clickable { env.navigate(it2.route) }.padding(vertical = 8.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally) {
                                        Box(Modifier.size(44.dp).clip(RoundedCornerShape(13.dp)).background(c.color.copy(alpha = 0.16f)), contentAlignment = Alignment.Center) {
                                            Icon(it2.icon, null, tint = c.color)
                                        }
                                        Text(it2.label, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp, start = 2.dp, end = 2.dp))
                                    }
                                }
                                repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
                            }
                        }
                    }
                }
            }
        }
        if (q.isBlank()) item {
            Text("Account & privacy", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 4.dp, bottom = 8.dp))
            GlassCard {
                Column {
                    ACCOUNT_ROWS.forEachIndexed { i, (r, t, ic) ->
                        ListItem(headlineContent = { Text(com.familyhub.app.core.theme.Lang.w(t)) }, leadingContent = { Icon(ic, null) }, trailingContent = { Icon(Icons.Rounded.ChevronRight, null) },
                            colors = ListItemDefaults.colors(containerColor = Color.Transparent), modifier = Modifier.clickable { env.navigate(r) })
                        if (i < ACCOUNT_ROWS.size - 1) HorizontalDivider(Modifier.padding(start = 56.dp))
                    }
                    HorizontalDivider(Modifier.padding(start = 56.dp))
                    val ctxL = androidx.compose.ui.platform.LocalContext.current
                    val hi by com.familyhub.app.core.theme.Lang.hindi
                    ListItem(headlineContent = { Text("Language · भाषा") }, supportingContent = { Text(if (hi) "हिन्दी" else "English") },
                        leadingContent = { Icon(Icons.Rounded.Translate, null) },
                        trailingContent = { Switch(hi, { com.familyhub.app.core.theme.Lang.set(ctxL, it) }) },
                        colors = ListItemDefaults.colors(containerColor = Color.Transparent))
                }
            }
        }
        item {
            Text("${Brand.NAME} · ${Brand.TAGLINE}\n${Brand.FAMILY}", style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp, start = 4.dp))
        }
    }
}
