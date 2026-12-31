package com.familyhub.app.ui.home

import android.content.Context
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.ai.GeminiClient
import com.familyhub.app.core.theme.BrandColors
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.glass
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.FinanceMonth
import com.familyhub.app.money.Ledger
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.stringList
import com.familyhub.app.ui.hub.homeSpaceFilter
import com.familyhub.app.ui.hub.homeSpaceRecords
import com.familyhub.app.ui.hub.spaceFilter
import com.familyhub.app.ui.hub.spaceRecords
import com.familyhub.app.ui.modules.AlertItem
import com.familyhub.app.ui.modules.DAY_MS
import com.familyhub.app.ui.modules.allAlerts
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.memberAlerts
import com.familyhub.app.ui.modules.profileAlerts
import com.familyhub.app.ui.modules.startOfDay
import com.familyhub.app.ui.modules.str
import com.familyhub.app.ui.money.inr
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.launch

/** A shortcut the person can put on Home. */
/**
 * The space you are in, shared by Home and You: Personal shows everything for you; Family shows only what the family
 * shares (shared money, bills, shopping, calendar, chores, trips, safety). Saved on this phone.
 */
object Space {
    val family = mutableStateOf(true)
    private var loaded = false
    fun load(ctx: Context) { if (!loaded) { family.value = prefs(ctx).getBoolean("family", true); loaded = true } }
    fun set(ctx: Context, fam: Boolean) { family.value = fam; prefs(ctx).edit().putBoolean("family", fam).apply() }

    /** Quick actions that make sense when sharing with the family. */
    val FAMILY_QUICK = setOf("expense", "ask", "shopping", "pay", "sos", "trip", "reminder", "calendar", "chores")
    /** Direct Explore routes visible in Family. Centralized without granting new access. */
    val FAMILY_LIBRARY: Set<String> = com.familyhub.app.ui.navigation.RouteScopeRegistry.familyVisible
    /** Direct Explore routes hidden in Personal. */
    val FAMILY_ONLY_LIBRARY: Set<String> = com.familyhub.app.ui.navigation.RouteScopeRegistry.familyOnly
}

data class QuickAction(val id: String, val label: String, val icon: ImageVector, val route: String, val familyOnly: Boolean = false)

val QUICK_ACTIONS: List<QuickAction> = listOf(
    QuickAction("expense", "Expense", Icons.Outlined.Add, "transactions"),
    QuickAction("ask", "Ask AI", Icons.Outlined.AutoAwesome, "ai_tab"),
    QuickAction("search", "Google", Icons.Outlined.Search, "browse_tab"),
    QuickAction("reminder", "Reminder", Icons.Outlined.Alarm, "reminders"),
    QuickAction("scan", "Scan", Icons.Outlined.DocumentScanner, "tool:scanner"),
    QuickAction("cab", "Cab", Icons.Outlined.LocalTaxi, "agent_cab"),
    QuickAction("tasks", "Do it", Icons.Outlined.SmartToy, "agent_tasks"),
    QuickAction("pay", "Due bills", Icons.Outlined.ReceiptLong, "due_calendar"),
    QuickAction("health", "Health", Icons.Outlined.FavoriteBorder, "health_hub"),
    QuickAction("planner", "My day", Icons.Outlined.Today, "planner"),
    QuickAction("trip", "Trip", Icons.Outlined.FlightTakeoff, "agent_trip"),
    QuickAction("sos", "SOS", Icons.Outlined.Warning, "sos", familyOnly = true),
    QuickAction("shopping", "Shopping", Icons.Outlined.ShoppingCart, "shopping", familyOnly = true),
    QuickAction("calendar", "Calendar", Icons.Outlined.CalendarMonth, "calendar"),
    QuickAction("chores", "Chores", Icons.Outlined.CleaningServices, "chores", familyOnly = true),
    QuickAction("calc", "Calculator", Icons.Outlined.Calculate, "tool:calculator"),
    QuickAction("qr", "QR", Icons.Outlined.QrCodeScanner, "tool:qr")
)

// Ask AI and Google are already tabs at the bottom, so they aren't quick actions by default (you can still add them).
private val DEFAULT_PERSONAL = listOf("expense", "tasks", "reminder", "pay", "scan", "cab", "planner")
private val DEFAULT_FAMILY = listOf("expense", "shopping", "pay", "sos", "trip", "chores")

private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences("fh_home", Context.MODE_PRIVATE)

/**
 * ALZÉRA Home: one calm page. A Personal | Family switch at the top (like Uber's profile switch) changes everything
 * below: what is shown, the accent colour and the AI's context. At most five blocks, each feature appears once:
 * Today, Quick actions, AI, Money and (in Family) the family glance. Everything else lives in the You library.
 */
internal val HomeWidgets = listOf(
    com.familyhub.app.ui.navigation.SecondaryDestination("calendar", "Today", Icons.Outlined.Today),
    com.familyhub.app.ui.navigation.SecondaryDestination("home_hub", "Quick access", Icons.Outlined.Apps),
    com.familyhub.app.ui.navigation.SecondaryDestination("smart_dock", "Smart Dock", Icons.Outlined.AutoAwesome),
    com.familyhub.app.ui.navigation.SecondaryDestination("finance", "Money", Icons.Outlined.AccountBalanceWallet),
    com.familyhub.app.ui.navigation.SecondaryDestination("assistant", "SARAH", Icons.Outlined.AutoAwesome)
)

@Composable
fun HomeScreen(env: AppEnv, chatBadge: Int = 0) {
    val ctx = LocalContext.current
    remember { Space.load(ctx); 0 }
    var family by Space.family
    var editing by remember(env.uid, env.familyId) { mutableStateOf(false) }
    val layout = remember(env.userDoc) {
        val precedence = env.userDoc.stringList("homeOrder").distinct().withIndex().associate { it.value to it.index }
        val hidden = env.userDoc.stringList("homeHidden").toSet()
        HomeWidgets.map { it.route }.filterNot { it in hidden }.sortedBy { precedence[it] ?: Int.MAX_VALUE }
    }
    val personalAlerts = remember(env.data, env.userDoc, env.uid, env.members) {
        (allAlerts(env.spaceRecords(false)) + profileAlerts(env.userDoc)).sortedBy { it.dateMillis }
    }
    val familyAlerts = remember(env.data, env.members, env.uid) {
        (allAlerts(homeSpaceRecords(env.data, familyView = true)) + memberAlerts(env.members, env.uid)).sortedBy { it.dateMillis }
    }
    // Personal follows the chosen theme (gold in dark, graphite in light); Family is warm bronze.
    val accent by animateColorAsState(if (family) com.familyhub.app.core.theme.Palettes.themed(BrandColors.Family, 0.35f) else MaterialTheme.colorScheme.primary, tween(400), label = "accent")
    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        Header(env, family, accent, (if (family) familyAlerts else personalAlerts).count { it.overdue }) { v -> Space.set(ctx, v); com.familyhub.app.core.theme.Haptics.tick(ctx) }
        AnimatedContent(targetState = family, transitionSpec = { fadeIn(tween(260)) togetherWith fadeOut(tween(180)) }, label = "space") { fam ->
            val mine = remember(fam, env.uid, env.profile.name, env.members) { env.spaceFilter(fam) }
            val alerts = if (fam) familyAlerts else personalAlerts
            LazyColumn(contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 120.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                items(layout, key = { it }) { widget ->
                    when (widget) {
                        "calendar" -> TodayBlock(env, fam, mine, alerts, accent)
                        "home_hub" -> QuickBlock(env, fam, accent) { editing = true }
                        "smart_dock" -> {
                            val now = System.currentTimeMillis()
                            SmartDockWidget(
                                env, fam, alerts.any { it.route == "reminders" && it.dateMillis in (now - 30 * DAY_MS)..(now + DAY_MS) },
                                !fam && SmartDock.hasDueGoal(env.data["items"].orEmpty(), now)
                            )
                        }
                        "finance" -> MoneyBlock(env, mine, fam, alerts)
                        "assistant" -> AiBlock(env, fam, mine, alerts)
                        else -> Unit
                    }
                }
                item { WeatherCard(env) }
                item { com.familyhub.app.ui.platform.SuggestedTasksCard(env, familyView = fam) }
                item { HeadlinesCard(env) }
                if (fam) item { FamilyBlock(env, chatBadge) }
            }
        }
    }
    if (editing) EditQuick(family, onDone = { editing = false })
}

@Composable
private fun Header(env: AppEnv, family: Boolean, accent: Color, alertCount: Int, onSwitch: (Boolean) -> Unit) {
    val hour = remember { Calendar.getInstance().get(Calendar.HOUR_OF_DAY) }
    val hello = when (hour) { in 5..11 -> com.familyhub.app.core.theme.Lang.t("Good morning", "सुप्रभात"); in 12..16 -> com.familyhub.app.core.theme.Lang.t("Good afternoon", "नमस्ते"); in 17..21 -> com.familyhub.app.core.theme.Lang.t("Good evening", "शुभ संध्या"); else -> com.familyhub.app.core.theme.Lang.t("Hello", "नमस्ते") }
    Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                // Luxury touch: a champagne-gold eyebrow line over a large name.
                Text(hello.uppercase(), style = MaterialTheme.typography.labelMedium, letterSpacing = androidx.compose.ui.unit.TextUnit(1.6f, androidx.compose.ui.unit.TextUnitType.Sp),
                    color = MaterialTheme.colorScheme.primary)
                Text(env.profile.name.substringBefore(' ').ifBlank { "there" }, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                Box(Modifier.padding(top = 6.dp).width(28.dp).height(2.dp).clip(RoundedCornerShape(1.dp))
                    .background(androidx.compose.ui.graphics.Brush.horizontalGradient(listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.primary.copy(alpha = 0f)))))
            }
            // UAT build 244: SOS is always on Home, above the fold, in both spaces. It is part of the header, so arranging
            // Home or quick actions can never hide it. It opens the existing SOS screen with its own safeguards
            // (hold or count down, cancel, test mode) and works without AI or internet.
            Row(
                Modifier.heightIn(min = 40.dp).clip(RoundedCornerShape(20.dp)).background(Color(0xFFD32F2F))
                    .clickable(onClickLabel = "Open SOS", role = androidx.compose.ui.semantics.Role.Button) { env.navigate("sos") }
                    .semantics { contentDescription = "SOS emergency" }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Outlined.Warning, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(4.dp))
                Text("SOS", color = Color.White, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge)
            }
            IconButton(onClick = { env.navigate("notifications") }) {
                BadgedBox(badge = { if (alertCount > 0) Badge { Text("$alertCount") } }) { Icon(Icons.Outlined.NotificationsNone, "Notifications") }
            }
            Spacer(Modifier.width(4.dp))
            Box(Modifier.size(42.dp).clip(CircleShape).background(accent.copy(alpha = 0.18f)).clickable { env.navigate("you") }
                .semantics { contentDescription = "You" }, contentAlignment = Alignment.Center) {
                Text(env.profile.name.take(1).uppercase().ifBlank { "A" }, fontWeight = FontWeight.Bold, color = accent)
            }
        }
        Spacer(Modifier.height(12.dp))
        // One search and command bar for the whole app.
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.onBackground.copy(alpha = 0.07f))
            .clickable { env.navigate("omni") }.padding(horizontal = 14.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.Search, null, tint = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.5f))
            Spacer(Modifier.width(8.dp))
            Text(com.familyhub.app.core.theme.Lang.t("Search or ask…", "खोजें, पूछें या काम दें…"), color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.5f), modifier = Modifier.weight(1f))
            Icon(Icons.Outlined.Mic, "Talk to SARAH", tint = accent, modifier = Modifier.clip(CircleShape).clickable { env.navigate("assistant_voice") }.padding(6.dp))
            Spacer(Modifier.width(4.dp))
            Icon(Icons.Outlined.AutoAwesome, "Ask AI", tint = accent, modifier = Modifier.clip(CircleShape).clickable { env.navigate("ai_tab") }.padding(6.dp))
        }
        Spacer(Modifier.height(12.dp))
        SpaceSwitch(family, accent, env.family.name.ifBlank { "Family" }, onSwitch) { env.navigate("families") }
    }
}

/** The big Personal | Family pill. The highlight slides with a spring. */
private fun onAccent(c: Color): Color = if (c.luminance() > 0.45f) Color(0xFF16130C) else Color.White

/** One tap opens the space menu: Personal, your family, switch family, create or join one. */
@Composable
private fun SpaceSwitch(family: Boolean, accent: Color, familyName: String, onSwitch: (Boolean) -> Unit, onManage: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    val label = if (family) familyName else "Personal"
    Box {
        Row(Modifier.fillMaxWidth().height(48.dp).clip(RoundedCornerShape(24.dp)).background(accent)
            .clickable { open = true }.semantics { contentDescription = "$label space, selected. Change space" }
            .padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(if (family) Icons.Outlined.Groups else Icons.Outlined.Person, null, Modifier.size(20.dp), tint = onAccent(accent))
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(label, fontWeight = FontWeight.SemiBold, color = onAccent(accent), maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(if (family) "Shared with your family" else "Only you", style = MaterialTheme.typography.labelSmall, color = onAccent(accent).copy(alpha = 0.75f))
            }
            Icon(Icons.Outlined.UnfoldMore, null, tint = onAccent(accent))
        }
        DropdownMenu(open, { open = false }) {
            DropdownMenuItem(text = { Column { Text("Personal", fontWeight = FontWeight.SemiBold); Text("Only you: your money, health, work and tools", style = MaterialTheme.typography.labelSmall) } },
                leadingIcon = { Icon(Icons.Outlined.Person, null) }, trailingIcon = { if (!family) Icon(Icons.Outlined.Check, null) },
                modifier = Modifier.semantics { contentDescription = "Personal space" }, onClick = { open = false; onSwitch(false) })
            DropdownMenuItem(text = { Column { Text(familyName, fontWeight = FontWeight.SemiBold); Text("Shared: bills, shopping, calendar, chores, trips, safety", style = MaterialTheme.typography.labelSmall) } },
                leadingIcon = { Icon(Icons.Outlined.Groups, null) }, trailingIcon = { if (family) Icon(Icons.Outlined.Check, null) },
                modifier = Modifier.semantics { contentDescription = "$familyName space" }, onClick = { open = false; onSwitch(true) })
            HorizontalDivider()
            DropdownMenuItem(text = { Text("Switch, create or join a family") }, leadingIcon = { Icon(Icons.Outlined.GroupAdd, null) },
                onClick = { open = false; onManage() })
        }
    }
}

@Composable
private fun BlockTitle(title: String, action: String? = null, onAction: () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(com.familyhub.app.core.theme.Lang.w(title), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
        if (action != null) {
            val target = com.familyhub.app.core.theme.physicalMinTouchTarget()
            Text(
                com.familyhub.app.core.theme.Lang.w(action),
                color = MaterialTheme.colorScheme.primary,
                style = MaterialTheme.typography.labelLarge,
                modifier = Modifier.clickable(onClick = onAction)
                    .sizeIn(minWidth = target, minHeight = target)
                    .wrapContentSize(Alignment.CenterEnd)
            )
        }
    }
}

private data class Moment(val at: Long, val title: String, val sub: String, val icon: ImageVector, val route: String, val urgent: Boolean = false)

/** Today and tomorrow in one timeline: events, reminders and (in Family) bills and renewals due. */
@Composable
private fun TodayBlock(env: AppEnv, family: Boolean, mine: (Rec) -> Boolean, alerts: List<AlertItem>, accent: Color) {
    val now = System.currentTimeMillis()
    val today = startOfDay(now)
    val tf = remember { SimpleDateFormat("h:mm a", Locale.getDefault()) }
    val moments = remember(env.data, family, alerts) {
        val out = ArrayList<Moment>()
        env.data["events"].orEmpty().filter { mine(it) && !it.bool("isDeleted") }.forEach { e ->
            val s = e.lng("startTimeMillis") ?: return@forEach
            if (s in today until today + 2 * DAY_MS) out.add(Moment(s, e.str("title"), (if (s >= today + DAY_MS) "Tomorrow " else "") + tf.format(Date(s)), Icons.Outlined.Event, "calendar"))
        }
        env.data["items"].orEmpty().filter { mine(it) && it.str("type") == "reminder" && !it.bool("isDeleted") && !it.bool("done") && !com.familyhub.app.ui.modules.reminderEnded(it, now) }.forEach { saved ->
            // A repeating one appears on each of its days, not only on the first.
            val r = com.familyhub.app.ui.modules.reminderNow(saved, now)
            val d = com.familyhub.app.ui.modules.nextOccurrenceOf(saved, saved.lng("dateMillis") ?: return@forEach, saved.str("repeat"), now)
            if (d in today - DAY_MS until today + 2 * DAY_MS) out.add(Moment(d, r.str("title"), (if (d >= today + DAY_MS) "Tomorrow " else if (d < today) "Overdue " else "") + r.str("time"), Icons.Outlined.Alarm, "reminders", d < today))
        }
        env.data["tasks"].orEmpty().filter { mine(it) && it.str("type") == "TASK" && !it.bool("isCompleted") && !it.bool("isDeleted") }.forEach { t ->
            val d = t.lng("dueDateMillis") ?: return@forEach
            if (d < today + DAY_MS) out.add(Moment(d, t.str("title"), if (d < today) "Overdue task" else "Task today", Icons.Outlined.CheckCircleOutline, "planner", d < today))
        }
        if (family) alerts.filter { it.dateMillis < today + 3 * DAY_MS }.forEach { a ->
            out.add(Moment(a.dateMillis, a.title, a.label, Icons.Outlined.ReceiptLong, a.route, a.overdue))
        }
        out.sortedWith(compareBy<Moment>({ !it.urgent }, { it.at })).take(6)
    }
    GlassCard {
        Column(Modifier.padding(16.dp)) {
            BlockTitle("Today", "Calendar") { env.navigate("calendar") }
            if (moments.isEmpty()) Text("Nothing planned. Enjoy your day.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            moments.forEach { m ->
                Row(Modifier.fillMaxWidth().clickable { env.navigate(m.route) }.padding(vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(32.dp).clip(CircleShape).background((if (m.urgent) Color(0xFFFF453A) else accent).copy(alpha = 0.15f)), contentAlignment = Alignment.Center) {
                        Icon(m.icon, null, Modifier.size(18.dp), tint = if (m.urgent) Color(0xFFFF453A) else accent)
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(m.title, maxLines = 1, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.Medium)
                        Text(m.sub, style = MaterialTheme.typography.bodySmall, color = if (m.urgent) Color(0xFFFF453A) else MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}

@Composable
private fun QuickBlock(env: AppEnv, family: Boolean, accent: Color, onEdit: () -> Unit) {
    val ctx = LocalContext.current
    val ids = quickIds(ctx, family)
    val list = ids.mapNotNull { id -> QUICK_ACTIONS.firstOrNull { it.id == id } }
    val haptic = androidx.compose.ui.platform.LocalHapticFeedback.current
    Column {
        BlockTitle("Quick actions", "Edit", onEdit)
        // A grid of four per row: every action is visible (the scrolling row cut the last one off at the edge)
        // with readable two-line labels (owner recording, 4 Dec 2026).
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            list.chunked(4).forEach { row ->
                Row(Modifier.fillMaxWidth()) {
                    row.forEach { a ->
                        val label = com.familyhub.app.core.theme.Lang.w(a.label)
                        Column(
                            Modifier.weight(1f).clip(RoundedCornerShape(14.dp))
                                .clickable(onClickLabel = label, role = androidx.compose.ui.semantics.Role.Button) {
                                    haptic.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.TextHandleMove); env.navigate(a.route)
                                }
                                .padding(vertical = 4.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Box(Modifier.size(52.dp).glass(CircleShape, strong = true), contentAlignment = Alignment.Center) {
                                Icon(a.icon, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(24.dp))
                            }
                            Text(label, style = MaterialTheme.typography.labelMedium, maxLines = 2, minLines = 1,
                                textAlign = androidx.compose.ui.text.style.TextAlign.Center, overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.padding(top = 6.dp, start = 2.dp, end = 2.dp))
                        }
                    }
                    repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

@Composable
private fun SmartDockWidget(env: AppEnv, family: Boolean, hasDue: Boolean, hasGoalDue: Boolean) {
    if (env.uid.isBlank()) return
    val local = prefs(LocalContext.current)
    val key = if (family) "dock:${env.uid}:family:${env.familyId}" else "dock:${env.uid}:personal"
    val date = java.time.LocalDate.now().toString()
    var expanded by remember(key) { mutableStateOf(local.getBoolean("$key:expanded", true)) }
    var pinned by remember(key) { mutableStateOf(local.getString("$key:pin", null)) }
    var dismissed by remember(key, date) {
        mutableStateOf(local.getStringSet("$key:dismissed", emptySet()).orEmpty()
            .filter { it.startsWith("$date:") }.map { it.substringAfter(':') }.toSet())
    }
    val cards = SmartDock.cards(Calendar.getInstance().get(Calendar.HOUR_OF_DAY), hasDue, family, pinned, dismissed, hasGoalDue)
    GlassCard {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Smart Dock", Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                TextButton(onClick = {
                    expanded = !expanded
                    local.edit().putBoolean("$key:expanded", expanded).apply()
                }) { Text(if (expanded) "Collapse" else "Expand") }
            }
            if (expanded && cards.isNotEmpty()) androidx.compose.runtime.key(key, cards.map { it.id }) {
                val pager = rememberPagerState { cards.size }
                HorizontalPager(state = pager, modifier = Modifier.fillMaxWidth()) { index ->
                    val card = cards[index]
                    Column(Modifier.fillMaxWidth()) {
                        Text(card.reason, style = MaterialTheme.typography.labelMedium)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            TextButton(onClick = { env.navigate(card.route) }) { Text(card.title) }
                            TextButton(onClick = {
                                pinned = if (pinned == card.id) null else card.id
                                local.edit().putString("$key:pin", pinned).apply()
                            }) { Text(if (pinned == card.id) "Unpin" else "Pin") }
                            TextButton(onClick = {
                                dismissed += card.id
                                local.edit().putStringSet("$key:dismissed", dismissed.map { "$date:$it" }.toSet()).apply()
                            }) { Text("Dismiss") }
                        }
                    }
                }
                if (cards.size > 1) {
                    val scope = rememberCoroutineScope()
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        TextButton(enabled = pager.currentPage > 0, onClick = {
                            scope.launch { pager.animateScrollToPage(pager.currentPage - 1) }
                        }) { Text("Previous") }
                        TextButton(enabled = pager.currentPage < cards.lastIndex, onClick = {
                            scope.launch { pager.animateScrollToPage(pager.currentPage + 1) }
                        }) { Text("Next") }
                    }
                }
            }
            if (expanded && dismissed.isNotEmpty()) TextButton(onClick = {
                dismissed = emptySet()
                local.edit().remove("$key:dismissed").apply()
            }) { Text("Restore dismissed") }
        }
    }
}

private fun quickIds(ctx: Context, family: Boolean): List<String> =
    (prefs(ctx).getString(if (family) "quick_f" else "quick_p", null)?.split(',')?.filter { it.isNotBlank() } ?: if (family) DEFAULT_FAMILY else DEFAULT_PERSONAL)
        .filter { !family || it in Space.FAMILY_QUICK }

@Composable
private fun EditQuick(family: Boolean, onDone: () -> Unit) {
    val ctx = LocalContext.current
    val chosen = remember { mutableStateListOf<String>().also { it.addAll(quickIds(ctx, family)) } }
    AlertDialog(onDismissRequest = onDone, title = { Text("Quick actions") },
        text = {
            LazyColumn(Modifier.heightIn(max = 420.dp)) {
                QUICK_ACTIONS.filter { if (family) it.id in Space.FAMILY_QUICK else !it.familyOnly }.forEach { a ->
                    item(key = a.id) {
                        Row(Modifier.fillMaxWidth().clickable { if (a.id in chosen) chosen.remove(a.id) else if (chosen.size < 8) chosen.add(a.id) }.padding(vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(a.id in chosen, null); Icon(a.icon, null); Spacer(Modifier.width(8.dp)); Text(a.label)
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = { prefs(ctx).edit().putString(if (family) "quick_f" else "quick_p", chosen.joinToString(",")).apply(); onDone() }) { Text("Done") } },
        dismissButton = { TextButton(onClick = onDone) { Text("Cancel") } })
}

@Composable
private fun AiBlock(env: AppEnv, family: Boolean, mine: (Rec) -> Boolean, alerts: List<AlertItem>) {
    if (env.uid.isNotBlank() && env.data.values.any { it.isNotEmpty() }) { BriefCard(env, mine, alerts); return }
    if (com.familyhub.app.core.ai.AiRouter.anyConnected(LocalContext.current)) return
    GlassCard(onClick = { env.navigate("ai_providers") }) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.AutoAwesome, null, tint = MaterialTheme.colorScheme.onPrimary) }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("Turn on your free AI", fontWeight = FontWeight.SemiBold)
                Text("Add a free key once (Gemini, OpenRouter or Groq, no card) to get a daily brief and agents that work across the app.", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

@Composable
private fun MoneyBlock(env: AppEnv, mine: (Rec) -> Boolean, family: Boolean, alerts: List<AlertItem>) {
    val expenses = env.data["expenses"].orEmpty()
    val monthStart = FinanceMonth.month(System.currentTimeMillis()).from
    val view = remember(expenses, family, monthStart) { FinanceMonth.view(expenses, monthStart, mine) }
    val months = remember(expenses, family, monthStart) {
        (5 downTo 1).map { offset ->
            val range = FinanceMonth.month(monthStart, -offset)
            Ledger.totals(expenses, range.from, range.to, mine).spent
        } + view.spent
    }
    val next = if (family) alerts.firstOrNull { !it.overdue } else null
    GlassCard(onClick = { env.navigate("finance") }) {
        Column(Modifier.padding(16.dp)) {
            BlockTitle("Money", "Finance") { env.navigate("finance") }
            Row(verticalAlignment = Alignment.Bottom) {
                Column(Modifier.weight(1f)) {
                    Text("Spent this month", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(inr(view.spent / 100.0), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                    view.spentChangePct?.let { p -> Text((if (p > 0) "▲ $p%" else "▼ ${-p}%") + " vs last month", style = MaterialTheme.typography.bodySmall,
                        color = if (p > 0) Color(0xFFFF453A) else Color(0xFF30D158)) }
                }
                Sparkline(months, Modifier.width(110.dp).height(40.dp))
            }
            if (next != null) {
                HorizontalDivider(Modifier.padding(vertical = 10.dp))
                Text("Next due: " + next.title + " · " + next.label, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
private fun Sparkline(values: List<Long>, modifier: Modifier) {
    val c = MaterialTheme.colorScheme.primary
    Canvas(modifier) {
        if (values.size < 2) return@Canvas
        val max = (values.maxOrNull() ?: 0L).coerceAtLeast(1L).toFloat()
        val step = size.width / (values.size - 1)
        for (i in 0 until values.size - 1) {
            drawLine(c, Offset(i * step, size.height * (1 - values[i] / max)), Offset((i + 1) * step, size.height * (1 - values[i + 1] / max)),
                strokeWidth = 3.dp.toPx(), cap = StrokeCap.Round)
        }
    }
}

@Composable
private fun FamilyBlock(env: AppEnv, chatBadge: Int) {
    val active = env.members.filter { it.status == "ACTIVE" }
    val waiting = env.members.count { it.status == "PENDING_APPROVAL" }
    GlassCard(onClick = { env.navigate("command_centre") }) {
        Column(Modifier.padding(16.dp)) {
            BlockTitle(env.family.name.ifBlank { "Family" }, "Open") { env.navigate("command_centre") }
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                active.take(6).forEach { m ->
                    Box(Modifier.size(34.dp).clip(CircleShape).background(com.familyhub.app.core.theme.Palettes.themed(BrandColors.Family, 0.35f).copy(alpha = 0.25f)), contentAlignment = Alignment.Center) {
                        Text(m.name.take(1).uppercase(), fontWeight = FontWeight.Bold)
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AssistChip(onClick = { env.navigate("chats") }, label = { Text(if (chatBadge > 0) "$chatBadge unread" else "Chats") }, leadingIcon = { Icon(Icons.Outlined.ChatBubbleOutline, null) })
                AssistChip(onClick = { env.navigate("safety") }, label = { Text("Safety") }, leadingIcon = { Icon(Icons.Outlined.Shield, null) })
                if (waiting > 0) AssistChip(onClick = { env.navigate("family") }, label = { Text("$waiting to approve") })
            }
        }
    }
}


/** Today's brief: plain facts from the same sources as the Money card and the reminders, never written by a model. */
@Composable
private fun BriefCard(env: AppEnv, mine: (Rec) -> Boolean, alerts: List<AlertItem>) {
    val expenses = env.data["expenses"].orEmpty()
    val now = System.currentTimeMillis()
    val monthStart = FinanceMonth.month(now).from
    val view = remember(expenses, monthStart, mine) { FinanceMonth.view(expenses, monthStart, mine) }
    val lines = remember(alerts, view.spent, view.spentChangePct) { HomeBrief.lines(alerts, view.spent, view.spentChangePct, now) }
    GlassCard(onClick = { env.navigate("assistant") }) {
        Column(Modifier.padding(16.dp)) {
            Text("Today's brief", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(6.dp))
            lines.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 1.dp)) }
            Text("Ask or add →", color = com.familyhub.app.ui.ai.AiAccent, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp))
        }
    }
}
