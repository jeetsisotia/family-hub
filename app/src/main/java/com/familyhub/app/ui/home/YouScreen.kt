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
import androidx.compose.ui.unit.sp
import com.familyhub.app.core.brand.Brand
import com.familyhub.app.core.platform.EmergencyStop
import com.familyhub.app.core.theme.BrandColors
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.hub.routeVisible

data class LibItem(val route: String, val label: String, val icon: ImageVector)
data class LibCategory(val title: String, val color: Color, val items: List<LibItem>)

/** The app library: every area exactly once, grouped. It is App Hub; You keeps profile, family and account. */
val LIBRARY: List<LibCategory> = listOf(
    LibCategory("Money", Color(0xFF1F7A5A), listOf(
        LibItem("finance", "Finance", Icons.Outlined.AccountBalanceWallet), LibItem("accounts_home", "Accounts", Icons.Outlined.AccountBalance),
        LibItem("cards", "Credit cards", Icons.Outlined.CreditCard), LibItem("loans_home", "Loans & EMIs", Icons.Outlined.RequestQuote),
        LibItem("due_calendar", "Bills due", Icons.Outlined.EventNote), LibItem("budget_planner", "Budgets", Icons.Outlined.PieChart),
        LibItem("insights", "Insights", Icons.Outlined.Insights), LibItem("reports", "Reports", Icons.Outlined.Description),
        LibItem("subscriptions", "Subscriptions", Icons.Outlined.Subscriptions), LibItem("goals", "Savings goals", Icons.Outlined.Savings),
        LibItem("accuracy", "Accuracy check", Icons.Outlined.FactCheck), LibItem("settle", "Settle up", Icons.Outlined.Handshake), LibItem("import", "Import bank alerts", Icons.Outlined.MarkEmailRead))),
    LibCategory("Health", Color(0xFFB23A4E), listOf(
        LibItem("health_hub", "Health", Icons.Outlined.FavoriteBorder), LibItem("gym", "Gym", Icons.Outlined.FitnessCenter),
        LibItem("medicines", "Medicines", Icons.Outlined.Medication), LibItem("periods", "Periods", Icons.Outlined.WaterDrop),
        LibItem("food", "Food diary", Icons.Outlined.Restaurant), LibItem("vitals", "Vitals", Icons.Outlined.MonitorHeart))),
    LibCategory("Plan", Color(0xFFB8893B), listOf(
        LibItem("calendar", "Calendar", Icons.Outlined.CalendarMonth), LibItem("planner", "My day", Icons.Outlined.Today),
        LibItem("reminders", "Reminders", Icons.Outlined.Alarm), LibItem("reminders_hub", "Renewals", Icons.Outlined.EventRepeat),
        LibItem("projects", "Projects", Icons.Outlined.AccountTree), LibItem("meeting_notes", "Meetings", Icons.Outlined.Groups),
        LibItem("habits", "Habits", Icons.Outlined.SelfImprovement))),
    LibCategory("Home & life", Color(0xFF3E7D74), listOf(
        LibItem("shopping", "Shopping list", Icons.Outlined.ShoppingCart), LibItem("household", "Household", Icons.Outlined.HomeWork),
        LibItem("meals", "Meals", Icons.Outlined.RamenDining), LibItem("maintenance", "Maintenance", Icons.Outlined.Build),
        LibItem("vehicles", "Vehicles", Icons.Outlined.DirectionsCar), LibItem("property", "Property", Icons.Outlined.Apartment),
        LibItem("pets", "Pets", Icons.Outlined.Pets), LibItem("travel", "Travel", Icons.Outlined.FlightTakeoff),
        LibItem("memories", "Memories", Icons.Outlined.PhotoLibrary), LibItem("orders", "Orders", Icons.Outlined.LocalShipping),
        LibItem("wishlist", "Saved products", Icons.Outlined.BookmarkBorder), LibItem("places", "Places", Icons.Outlined.Place))),
    LibCategory("Docs & knowledge", Color(0xFF34508C), listOf(
        LibItem("documents", "Documents", Icons.Outlined.FolderShared), LibItem("knowledge", "Knowledge", Icons.Outlined.AutoStories),
        LibItem("notes", "Notes", Icons.Outlined.StickyNote2), LibItem("research", "Research", Icons.Outlined.TravelExplore),
        LibItem("capture_inbox", "Captured", Icons.Outlined.Inbox), LibItem("flashcards", "Flashcards", Icons.Outlined.Style),
        LibItem("study", "Learning", Icons.Outlined.School), LibItem("agent_jobs", "Career", Icons.Outlined.Work))),
    LibCategory("Family", Color(0xFFA4673F), listOf(
        LibItem("family", "Members", Icons.Outlined.Groups), LibItem("command_centre", "Family centre", Icons.Outlined.SpaceDashboard),
        LibItem("family_inbox", "Inbox", Icons.Outlined.MoveToInbox), LibItem("decisions", "Decisions", Icons.Outlined.HowToVote),
        LibItem("safety", "Safety & SOS", Icons.Outlined.Shield), LibItem("birthdays", "Birthdays", Icons.Outlined.Cake),
        LibItem("school", "School", Icons.Outlined.Backpack), LibItem("notices", "Notices", Icons.Outlined.Campaign),
        LibItem("staff", "Staff", Icons.Outlined.Badge), LibItem("emergency", "Emergency info", Icons.Outlined.LocalHospital),
        LibItem("shared_with_me", "Shared with you", Icons.Outlined.Share), LibItem("activity", "Activity", Icons.Outlined.History))),
    LibCategory("AI & automation", Color(0xFF4B3A78), listOf(
        LibItem("agent_tasks", "Tasks for me", Icons.Outlined.SmartToy), LibItem("agent", "Agents", Icons.Outlined.Hub), LibItem("automations", "Automations", Icons.Outlined.Bolt),
        LibItem("agent_trip", "Plan a trip", Icons.Outlined.Luggage), LibItem("agent_cab", "Book a cab", Icons.Outlined.LocalTaxi),
        LibItem("ai_memory", "AI memory", Icons.Outlined.Psychology), LibItem("model_lab", "Model lab", Icons.Outlined.Science))),
    LibCategory("Apps & tools", Color(0xFF5B5D66), listOf(
        LibItem("connectors", "Connected apps", Icons.Outlined.Link), LibItem("services", "Services", Icons.Outlined.Apps),
        LibItem("plugins", "Plugins", Icons.Outlined.Extension), LibItem("tools", "Utilities", Icons.Outlined.Handyman),
        LibItem("browser", "Browser", Icons.Outlined.Language),
        LibItem("more", "Everything A–Z", Icons.Outlined.GridView)))
)

/**
 * App Hub: every tool in one place, searchable, grouped, with the Personal | Family filter.
 * (Owner recording, 4 Dec 2026: You and App Hub both listed tools; now App Hub is the one library.)
 */
@Composable
fun AppHubScreen(env: AppEnv) {
    var q by remember(env.uid, env.family.name) { mutableStateOf("") }
    val ctxY = androidx.compose.ui.platform.LocalContext.current
    remember { Space.load(ctxY); 0 }
    val fam = Space.family.value
    // Personal shows your things; Family shows only what the family shares. Searching shows everything.
    val cats = LIBRARY.mapNotNull { c ->
        c.copy(items = c.items.filter { routeVisible(it.route) && (q.isBlank() || it.label.contains(q, true) || c.title.contains(q, true)) &&
            (q.isNotBlank() || (if (fam) it.route in Space.FAMILY_LIBRARY else it.route !in Space.FAMILY_ONLY_LIBRARY)) }).takeIf { it.items.isNotEmpty() }
    }
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Text("App Hub", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            Text("Every tool in ${Brand.NAME}, grouped by area.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        item {
            OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth(), singleLine = true, placeholder = { Text("Find anything in ${Brand.NAME}") },
                leadingIcon = { Icon(Icons.Outlined.Search, null) }, shape = RoundedCornerShape(14.dp))
            Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(!fam, { Space.set(ctxY, false) }, label = { Text("Personal") }, leadingIcon = { Icon(Icons.Outlined.Person, null, Modifier.size(16.dp)) })
                FilterChip(fam, { Space.set(ctxY, true) }, label = { Text(env.family.name.ifBlank { "Family" }) }, leadingIcon = { Icon(Icons.Outlined.Groups, null, Modifier.size(16.dp)) })
            }
        }
        if (cats.isEmpty()) item { Text("Nothing matches \"$q\".", Modifier.padding(8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant) }
        items(cats, key = { it.title }) { c -> LibraryCategory(c, env, searching = q.isNotBlank(), familySpace = fam) }
    }
}

@Composable
private fun LibraryCategory(c: LibCategory, env: AppEnv, searching: Boolean, familySpace: Boolean) {
    // Keep expansion local to this account, category and active space. Search always shows all matches.
    var expanded by remember(env.uid, env.family.name, familySpace, c.title) { mutableStateOf(false) }
    val shown = if (searching || expanded) c.items else c.items.take(4)
    Column {
        Text(com.familyhub.app.core.theme.Lang.w(c.title).uppercase(), style = MaterialTheme.typography.labelMedium, letterSpacing = 1.2.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 6.dp, bottom = 8.dp))
        GlassCard {
            Column(Modifier.padding(vertical = 8.dp)) {
                shown.chunked(4).forEach { row ->
                    Row(Modifier.fillMaxWidth().padding(horizontal = 6.dp)) {
                        row.forEach { it2 ->
                            Column(Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).clickable { env.navigate(it2.route) }.padding(vertical = 8.dp),
                                horizontalAlignment = Alignment.CenterHorizontally) {
                                // Flat, colorful icons on neutral surfaces in both system themes.
                                val dark = com.familyhub.app.core.theme.LocalGlassDark.current
                                val tone = androidx.compose.ui.graphics.lerp(c.color, if (dark) Color.White else Color.Black, if (dark) 0.32f else 0.18f)
                                Box(Modifier.size(48.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(if (dark) Color(0xFF242424) else Color(0xFFF3F3F3)),
                                    contentAlignment = Alignment.Center) {
                                    Icon(it2.icon, null, tint = tone, modifier = Modifier.size(26.dp))
                                }
                                // A long single word ("Subscriptions") gets slightly smaller type instead of breaking mid-word.
                                Text(it2.label, style = MaterialTheme.typography.labelSmall, maxLines = 2, minLines = 2, overflow = TextOverflow.Ellipsis,
                                    fontSize = if (it2.label.split(' ').any { w -> w.length >= 11 }) 9.5.sp else androidx.compose.ui.unit.TextUnit.Unspecified,
                                    textAlign = androidx.compose.ui.text.style.TextAlign.Center, lineHeight = 13.sp, modifier = Modifier.padding(top = 4.dp, start = 2.dp, end = 2.dp))
                            }
                        }
                        repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
                if (!searching && c.items.size > 4) {
                    TextButton(onClick = { expanded = !expanded }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                        Text(if (expanded) "Show less" else "Show ${c.items.size - 4} more")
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
    Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 4.dp, bottom = 8.dp))
    GlassCard {
        Column {
            rows.forEachIndexed { i, (r, t, ic) ->
                ListItem(headlineContent = { Text(com.familyhub.app.core.theme.Lang.w(t)) }, leadingContent = { Icon(ic, null) },
                    trailingContent = { Icon(Icons.Outlined.ChevronRight, null) },
                    colors = ListItemDefaults.colors(containerColor = Color.Transparent), modifier = Modifier.clickable { onOpen(r) })
                if (i < rows.size - 1 || extra != null) HorizontalDivider(Modifier.padding(start = 56.dp))
            }
            extra?.invoke()
        }
    }
}

/**
 * You (UAT of build 244): profile and the active space, then Family Centre, Privacy & Security, Activity & Approvals,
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
        Triple("children", "Children & guardians", Icons.Outlined.ChildCare),
        Triple("command_centre", "Family management", Icons.Outlined.SpaceDashboard),
        Triple("safety", "Safety & SOS", Icons.Outlined.Shield)
    ).filter { routeVisible(it.first) }
    val privacyRows = listOf(
        Triple("space_sharing", "Personal sharing", Icons.Outlined.Share),
        Triple("privacy", "Privacy & security", Icons.Outlined.Security)
    ).filter { routeVisible(it.first) }
    val activityRows = listOf(
        Triple("activity", "Family activity", Icons.Outlined.History),
        Triple("approvals", "Pending approvals", Icons.Outlined.PanTool)
    ).filter { routeVisible(it.first) }
    val personalRows = listOf(
        Triple("arrange_home", "Customize Home", Icons.Outlined.Dashboard),
        Triple("arrange", "Customize All modules", Icons.Outlined.Apps),
        Triple("app_design", "Accessibility", Icons.Outlined.Accessibility)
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
                        Text(env.family.name + if (env.isAdmin) " · Admin" else "", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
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
        item { YouGroup("Activity & Approvals", activityRows, env.navigate) }
        item {
            YouGroup("Personalization", personalRows, env.navigate) {
                ListItem(headlineContent = { Text("Language · भाषा") }, supportingContent = { Text(if (hi) "हिन्दी" else "English") },
                    leadingContent = { Icon(Icons.Outlined.Translate, null) }, trailingContent = { Icon(Icons.Outlined.ChevronRight, null) },
                    colors = ListItemDefaults.colors(containerColor = Color.Transparent), modifier = Modifier.clickable { language = true })
            }
        }
        item {
            YouGroup("Settings", listOf(Triple("settings", "Settings", Icons.Outlined.Settings)), env.navigate)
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
