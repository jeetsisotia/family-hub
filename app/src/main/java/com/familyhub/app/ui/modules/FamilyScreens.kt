package com.familyhub.app.ui.modules

import com.familyhub.app.core.theme.onEnterKey
import com.familyhub.app.core.theme.GlassDialog
import android.content.Intent
import com.familyhub.app.core.theme.GroupedRow
import com.familyhub.app.core.theme.GroupedSection
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.foundation.clickable
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.familyhub.app.notify.NotificationDiagnostics
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.ui.common.ScreenTopBar
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyhub.app.data.model.FamilyGroup
import com.familyhub.app.data.model.FamilyMember
import com.familyhub.app.data.model.FamilyRole
import com.familyhub.app.data.model.UserProfile
import com.familyhub.app.ui.common.PersonAvatar
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// ---------- reminders ----------

@Composable
private fun AlertRow(alert: AlertItem, onClick: () -> Unit) {
    val fmt = remember { SimpleDateFormat("dd MMM", Locale.getDefault()) }
    val days = daysUntil(alert.dateMillis)
    val whenText = when {
        days == -1 -> "overdue by 1 day"
        days < 0 -> "overdue by ${-days} days"
        days == 0 -> "today"
        days == 1 -> "tomorrow"
        else -> "in $days days"
    }
    com.familyhub.app.core.theme.GlassNotificationCard(
        title = alert.title.ifBlank { "(untitled)" },
        subtitle = "${alert.label} • ${fmt.format(Date(alert.dateMillis))}",
        icon = if (alert.overdue) Icons.Outlined.WarningAmber else Icons.Outlined.Notifications,
        accent = if (alert.overdue) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
        trailing = whenText,
        urgent = alert.overdue,
        onClick = onClick
    )
}

@Composable
fun AlertsStrip(alerts: List<AlertItem>, onSeeAll: () -> Unit, onOpen: (String) -> Unit) {
    if (alerts.isEmpty()) return
    GlassCard(
        shape = RoundedCornerShape(20.dp),
        modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp)
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Due soon (${alerts.size})", fontWeight = FontWeight.Bold)
                TextButton(onClick = onSeeAll) { Text("See all") }
            }
            alerts.take(3).forEach { a -> AlertRow(a) { onOpen(a.route) } }
        }
    }
}

@Composable
fun AlertsScreen(alerts: List<AlertItem>, onBack: () -> Unit, onOpen: (String) -> Unit) {
    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Due soon", onBack = onBack)
        if (alerts.isEmpty()) {
            Text(
                "All clear. Nothing is due or expiring in the next 30 days.",
                modifier = Modifier.padding(24.dp),
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
            )
        } else {
            // Notification centre: overdue first, then soonest; filter by priority or by section.
            val sectionOf: (AlertItem) -> String = { a -> AllModules.firstOrNull { it.route == a.route }?.title ?: a.label }
            val overdueN = alerts.count { it.overdue }
            val sections = alerts.map(sectionOf).distinct().sorted()
            val options = listOf("All (${alerts.size})") + (if (overdueN > 0) listOf("Overdue ($overdueN)") else emptyList()) + sections
            var filter by remember { mutableStateOf(options.first()) }
            val shown = alerts.filter { a ->
                when {
                    filter.startsWith("All") -> true
                    filter.startsWith("Overdue") -> a.overdue
                    else -> sectionOf(a) == filter
                }
            }.sortedWith(compareBy<AlertItem>({ !it.overdue }, { it.dateMillis }))
            com.familyhub.app.ui.common.ChoiceChips(
                options, filter, { if (it.isNotBlank()) filter = it },
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp), scroll = true
            )
            LazyColumn(
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(shown) { a -> AlertRow(a) { onOpen(a.route) } }
            }
        }
    }
}

// ---------- family ----------

@Composable
private fun Avatar(name: String) {
    Box(
        modifier = Modifier.size(44.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = name.trim().take(1).uppercase().ifBlank { "?" },
            color = MaterialTheme.colorScheme.onPrimary,
            fontWeight = FontWeight.Bold
        )
    }
}

/** Asks before the family is handed over: what changes, and a typed word, because only the new owner could undo it. */
@Composable
private fun HandOverDialog(name: String, family: String, onDismiss: () -> Unit, onConfirm: () -> Unit) {
    var typed by remember { mutableStateOf("") }
    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text("Make $name the family owner?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("$name will own $family: see every section, choose managers, and be the only one who can hand it over again.")
                Text("You stay in the family as a manager. Your Only me entries stay yours. You cannot undo this yourself.")
                OutlinedTextField(typed, { typed = it.take(20) }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                    label = { Text("Type ${com.familyhub.app.family.Handover.WORD}") })
            }
        },
        confirmButton = {
            TextButton(enabled = com.familyhub.app.family.Handover.confirmed(typed), onClick = onConfirm) { Text("Make owner", fontWeight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
fun FamilyScreen(
    family: FamilyGroup,
    members: List<FamilyMember>,
    currentUid: String,
    isOwner: Boolean,
    onApprove: (String) -> Unit,
    onRemove: (String) -> Unit,
    /** Super Admin or Family Admin: approves and removes members. */
    isAdmin: Boolean = isOwner,
    /** Only the Super Admin (the family's creator) makes or unmakes Family Admins. */
    onSetAdmin: (String, Boolean) -> Unit = { _, _ -> },
    /** Family Admins choose None / View only / Full for each section, per member. */
    onSetAccess: (String, Map<String, String>) -> Unit = { _, _ -> },
    /** The owner gives the family to another member and becomes a family manager. */
    onHandOver: (String) -> Unit = {}
) {
    val context = LocalContext.current
    var handingTo by remember { mutableStateOf<FamilyMember?>(null) }
    handingTo?.let { who -> HandOverDialog(who.name, family.name, onDismiss = { handingTo = null }) { handingTo = null; onHandOver(who.uid) } }
    var accessFor by remember { mutableStateOf<FamilyMember?>(null) }
    accessFor?.let { who -> MemberAccessSheet(who, onDismiss = { accessFor = null }) { perms -> accessFor = null; onSetAccess(who.uid, perms) } }
    fun isSuper(m: FamilyMember) = m.uid == family.ownerUid || m.role == FamilyRole.OWNER
    fun roleLabel(m: FamilyMember) = when {
        isSuper(m) -> "Family owner"
        m.isAdmin -> "Family manager"
        else -> "Member"
    }
    var confirmAdmin by remember { mutableStateOf<FamilyMember?>(null) }
    confirmAdmin?.let { who ->
        GlassDialog(
            onDismissRequest = { confirmAdmin = null },
            title = { Text(if (who.isAdmin) "Remove ${who.name} as family manager?" else "Make ${who.name} a family manager?") },
            text = {
                Text(
                    if (who.isAdmin) "${who.name} will be a member again: they can add and edit entries, but not approve members, delete for good, reset or restore data."
                    else "Family managers can approve and remove members, restore or permanently delete entries, back up, restore and reset family data. Only you can make or remove managers."
                )
            },
            confirmButton = {
                TextButton(onClick = { confirmAdmin = null; onSetAdmin(who.uid, !who.isAdmin) }) { Text(if (who.isAdmin) "Remove manager" else "Make manager", fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { confirmAdmin = null }) { Text("Cancel") } }
        )
    }
    val clipboard = LocalClipboardManager.current
    val active = members.filter { it.status == "ACTIVE" }
    val pending = members.filter { it.status != "ACTIVE" }
    // Removing or declining someone asks first, so a stray tap cannot drop a family member.
    var confirmRemove by remember { mutableStateOf<FamilyMember?>(null) }
    confirmRemove?.let { who ->
        val isPending = who.status != "ACTIVE"
        GlassDialog(
            onDismissRequest = { confirmRemove = null },
            title = { Text(if (isPending) "Decline ${who.name}?" else "Remove ${who.name}?") },
            text = {
                Text(
                    if (isPending) "They won't join ${family.name}. They can ask again with the invite code."
                    else "${who.name} will lose access to ${family.name}'s shared calendar, money and lists. You can invite them again later."
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmRemove = null
                    onRemove(who.uid)
                }) { Text(if (isPending) "Decline" else "Remove", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { confirmRemove = null }) { Text("Cancel") } }
        )
    }

    var showQr by remember { mutableStateOf(false) }
    if (showQr && family.inviteCode.isNotBlank()) {
        com.familyhub.app.ui.common.InviteQrDialog(family.name, family.inviteCode) { showQr = false }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text(
                text = family.name,
                style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold)
            )
        }
        item {
            GlassCard(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        "Invite code",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                    )
                    Text(
                        family.inviteCode,
                        style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold, letterSpacing = 2.sp),
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        "Family members install the app, sign in with Google, choose Join Existing Family and enter this code or scan the QR. You approve them below.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f)
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                        TextButton(contentPadding = PaddingValues(horizontal = 8.dp), onClick = {
                            clipboard.setText(AnnotatedString(family.inviteCode))
                            Toast.makeText(context, "Invite code copied", Toast.LENGTH_SHORT).show()
                        }) {
                            Icon(Icons.Outlined.ContentCopy, contentDescription = null)
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Copy", maxLines = 1, softWrap = false)
                        }
                        TextButton(contentPadding = PaddingValues(horizontal = 8.dp), onClick = {
                            val send = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(
                                    Intent.EXTRA_TEXT,
                                    "Join our family on SARAH AI. Install the app, sign in, choose Join Existing Family and enter code ${family.inviteCode}"
                                )
                            }
                            context.startActivity(Intent.createChooser(send, "Invite to SARAH AI"))
                        }) {
                            Icon(Icons.Outlined.Share, contentDescription = null)
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Share", maxLines = 1, softWrap = false)
                        }
                        TextButton(contentPadding = PaddingValues(horizontal = 8.dp), onClick = { showQr = true }) {
                            Icon(Icons.Outlined.QrCode2, contentDescription = null)
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("QR", maxLines = 1, softWrap = false)
                        }
                    }
                }
            }
        }

        if (isAdmin && pending.isNotEmpty()) {
            item { Text("Waiting for your approval", fontWeight = FontWeight.Bold) }
            items(pending, key = { "p_" + it.uid }) { m ->
                GlassCard(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Avatar(m.name)
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(m.name, fontWeight = FontWeight.SemiBold)
                            Text(
                                m.email,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f)
                            )
                        }
                        TextButton(onClick = { confirmRemove = m }) { Text("Decline") }
                        Button(onClick = { onApprove(m.uid) }) { Text("Approve") }
                    }
                }
            }
        }

        item { Text("Members (${active.size})", fontWeight = FontWeight.Bold) }
        items(active, key = { "a_" + it.uid }) { m ->
            GlassCard(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    PersonAvatar(name = m.name, photoData = m.photoData, photoUrl = m.photoUrl, size = 44.dp)
                    Spacer(modifier = Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(m.name + if (m.uid == currentUid) " (you)" else "", fontWeight = FontWeight.SemiBold)
                        Text(
                            listOf(roleLabel(m), m.relation.takeIf { it != "Member" }.orEmpty(), m.email)
                                .filter { it.isNotBlank() }.joinToString(" • "),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f),
                            maxLines = 1
                        )
                        if (m.perms.isNotEmpty() && !m.isAdmin && !isSuper(m)) {
                            Text(
                                "Access: " + com.familyhub.app.family.Permissions.summary(m.perms),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.tertiary,
                                maxLines = 2
                            )
                        }
                        // Details the member chose to share from their profile.
                        val extra = listOfNotNull(
                            m.bloodGroup.takeIf { it.isNotBlank() }?.let { "Blood $it" },
                            m.dobMillis?.let { "Born " + SimpleDateFormat("dd MMM", Locale.getDefault()).format(Date(it)) },
                            if (m.emergencyName.isNotBlank()) "Emergency: ${m.emergencyName} ${m.emergencyPhone}" else null
                        )
                        if (extra.isNotEmpty()) {
                            Text(
                                extra.joinToString(" • "),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.primary,
                                maxLines = 2
                            )
                        }
                    }
                    if (m.phone.isNotBlank()) {
                        IconButton(onClick = {
                            try {
                                context.startActivity(Intent(Intent.ACTION_DIAL, android.net.Uri.parse("tel:" + m.phone)))
                            } catch (e: Exception) {
                                Toast.makeText(context, "Could not open the phone app.", Toast.LENGTH_SHORT).show()
                            }
                        }) { Icon(Icons.Outlined.Call, contentDescription = "Call ${m.name}") }
                    }
                    // A Family Admin may remove members, but not other admins.
                    val canRemove = isOwner || (isAdmin && !m.isAdmin)
                    if (m.uid != currentUid && !isSuper(m) && (isOwner || canRemove)) {
                        var menu by remember { mutableStateOf(false) }
                        Box {
                            IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreVert, contentDescription = "Options for ${m.name}") }
                            com.familyhub.app.core.theme.GlassDropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                                if (isOwner) DropdownMenuItem(
                                    text = { Text(if (m.isAdmin) "Remove as family manager" else "Make family manager") },
                                    onClick = { menu = false; confirmAdmin = m }
                                )
                                if (isAdmin && !m.isAdmin) DropdownMenuItem(
                                    text = { Text("Access…") },
                                    onClick = { menu = false; accessFor = m }
                                )
                                if (family.ownerUid == currentUid && com.familyhub.app.family.Handover.mayReceive(m.status, m.role.name, m.child)) DropdownMenuItem(
                                    text = { Text("Make family owner…") },
                                    onClick = { menu = false; handingTo = m }
                                )
                                if (canRemove) DropdownMenuItem(
                                    text = { Text("Remove from family", color = MaterialTheme.colorScheme.error) },
                                    onClick = { menu = false; confirmRemove = m }
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun PendingApprovalScreen(familyName: String, status: String, onLeave: () -> Unit, onSignOut: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(
            Icons.Outlined.HourglassTop,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(48.dp)
        )
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = if (status == "NONE") "You are no longer part of $familyName"
            else "Waiting for approval",
            style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
            textAlign = TextAlign.Center
        )
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = if (status == "NONE") "The family owner removed you, or the request was declined."
            else "The owner of $familyName must approve your request in the Family tab. Open the app again after they approve you.",
            textAlign = TextAlign.Center,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
        )
        Spacer(modifier = Modifier.height(24.dp))
        Button(onClick = onLeave, modifier = Modifier.fillMaxWidth()) { Text("Set up or join a different family") }
        TextButton(onClick = onSignOut) { Text("Sign out / switch Google account") }
    }
}

// ---------- settings ----------

@Composable
fun SettingsScreen(
    family: FamilyGroup,
    user: UserProfile,
    isOwner: Boolean,
    onBack: () -> Unit,
    onSignOut: () -> Unit,
    onOpen: ((String) -> Unit)? = null,
    initialQuery: String = ""
) {
    var confirmSignOut by remember { mutableStateOf(false) }
    if (confirmSignOut) {
        GlassDialog(
            onDismissRequest = { confirmSignOut = false },
            title = { Text("Sign out?") },
            text = { Text("You can sign back in with the same Google account. Data saved only on this phone (steps, water, app lock) stays here.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmSignOut = false
                    onSignOut()
                }) { Text("Sign out", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { confirmSignOut = false }) { Text("Cancel") } }
        )
    }
    var help by rememberSaveable { mutableStateOf(false) }
    if (help) GlassDialog(
        onDismissRequest = { help = false },
        title = { Text("Troubleshooting") },
        text = { Text("Missing records? Check the signed-in account and active family, then reconnect and wait for sync. Keep app data intact.\n\nMissed a reminder? Check Notifications & Sounds, send a test alert and review Background & Battery.") },
        confirmButton = { TextButton(onClick = { help = false }) { Text("Close") } }
    )
    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Settings", onBack = onBack)
        val ctx = LocalContext.current
        fun openSystem(action: String) {
            runCatching { ctx.startActivity(Intent(action)) }
                .onFailure { Toast.makeText(ctx, "Open Android Settings on this phone.", Toast.LENGTH_LONG).show() }
        }
        var query by rememberSaveable(initialQuery) { mutableStateOf(initialQuery) }
        val results = remember(query, onOpen != null) {
            settingsResults(query, onOpen != null, NotificationDiagnostics.channelLabels)
        }
        val listState = androidx.compose.foundation.lazy.rememberLazyListState()
        val focus = androidx.compose.ui.platform.LocalFocusManager.current
        androidx.compose.runtime.LaunchedEffect(query) {
            if (listState.firstVisibleItemIndex != 0) listState.scrollToItem(0)
        }
        val worker = com.familyhub.app.work.MorningBriefWorker
        var brief by remember { mutableStateOf(worker.enabled(ctx)) }
        var briefTime by remember { mutableIntStateOf(worker.time(ctx)) }
        val displayedTime = android.text.format.DateFormat.getTimeFormat(ctx).format(
            java.util.Calendar.getInstance().apply {
                set(java.util.Calendar.HOUR_OF_DAY, briefTime / 60)
                set(java.util.Calendar.MINUTE, briefTime % 60)
            }.time
        )
        var privateWidgets by remember { mutableStateOf(com.familyhub.app.widget.HomeWidgets.isPrivate(ctx)) }
        com.familyhub.app.core.theme.GlassInputField(
            value = query, onValueChange = { query = it }, singleLine = true,
            label = { Text("Search settings") },
            placeholder = { Text("Try sound, memory or backup") },
            leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
            trailingIcon = {
                if (query.isNotEmpty()) IconButton(onClick = { query = "" }, modifier = Modifier.size(48.dp)) {
                    Icon(Icons.Outlined.Close, contentDescription = "Clear search")
                }
            },
            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(imeAction = androidx.compose.ui.text.input.ImeAction.Search),
            keyboardActions = androidx.compose.foundation.text.KeyboardActions(onSearch = { focus.clearFocus() }),
            shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).onEnterKey { focus.clearFocus() }
        )
        if (query.isNotBlank()) {
            val message = when (results.size) {
                0 -> "No matching settings. Try a different word."
                1 -> "1 matching section"
                else -> "${results.size} matching sections"
            }
            Text(message, style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp).semantics { liveRegion = LiveRegionMode.Polite })
        }
        LazyColumn(
            state = listState, modifier = Modifier.weight(1f).imePadding(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            if (SettingsSection.ACCOUNT in results) item(key = "ACCOUNT") {
                GroupedSection(title = SettingsSection.ACCOUNT.heading) {
                    if (onOpen != null) GroupedRow("My profile", note = user.name, icon = Icons.Outlined.Person) { onOpen("profile") }
                    GroupedRow("Sign out / switch Google account", note = user.email, icon = Icons.Outlined.Logout,
                        tile = 3, divider = false) { confirmSignOut = true }
                }
            }
            if (onOpen != null && SettingsSection.FAMILY in results) item(key = "FAMILY") {
                GroupedSection(title = SettingsSection.FAMILY.heading) {
                    GroupedRow("My families", note = family.name, icon = Icons.Outlined.Group, divider = false) { onOpen("families") }
                }
            }
            if (SettingsSection.NOTIFICATIONS in results) item(key = "NOTIFICATIONS") {
                var diag by remember(ctx) { mutableStateOf(NotificationDiagnostics.read(ctx)) }
                val owner = LocalLifecycleOwner.current
                DisposableEffect(owner, ctx) {
                    val observer = LifecycleEventObserver { _, event ->
                        if (event == Lifecycle.Event.ON_RESUME) diag = NotificationDiagnostics.read(ctx)
                    }
                    owner.lifecycle.addObserver(observer)
                    onDispose { owner.lifecycle.removeObserver(observer) }
                }
                fun openSettings(intent: Intent) {
                    val opened = runCatching { ctx.startActivity(intent) }.isSuccess
                    if (!opened) runCatching { ctx.startActivity(NotificationDiagnostics.detailsIntent(ctx)) }
                        .onFailure { Toast.makeText(ctx, "Open App info in Android Settings.", Toast.LENGTH_LONG).show() }
                }
                GroupedSection(
                    title = SettingsSection.NOTIFICATIONS.heading,
                    footer = "Tap a category to review it in Android Settings. Your phone controls sound, vibration and Do Not Disturb."
                ) {
                    com.familyhub.app.core.theme.GroupedSwitchRow(
                        title = "Morning brief",
                        checked = brief,
                        onChange = { brief = it; worker.setEnabled(ctx, it) },
                        divider = true
                    )
                    GroupedRow(
                        "Morning brief time", icon = Icons.Outlined.Schedule, tile = 3, value = displayedTime
                    ) {
                        android.app.TimePickerDialog(ctx, { _, hour, minute ->
                            briefTime = hour * 60 + minute
                            worker.setTime(ctx, briefTime)
                        }, briefTime / 60, briefTime % 60, android.text.format.DateFormat.is24HourFormat(ctx)).show()
                    }
                    if (onOpen != null) GroupedRow("Notification inbox", icon = Icons.Outlined.Notifications) { onOpen("notifications") }
                    diag.notices.forEach { notice ->
                        GroupedRow(notice.text, icon = Icons.Outlined.WarningAmber, tile = 1) {
                            openSettings(notice.intent)
                        }
                    }
                    var expanded by rememberSaveable { mutableStateOf(false) }
                    if (query.isBlank()) GroupedRow("Alert categories",
                        note = if (expanded) "Hide category settings" else "Review sound, vibration and permissions",
                        icon = Icons.Outlined.Notifications, tile = 3) { expanded = !expanded }
                    if (expanded || query.isNotBlank()) {
                        diag.rows.forEach { r ->
                            GroupedRow(
                                r.label,
                                note = (listOf(r.summary) + r.reasons.take(2)).joinToString(". "),
                                icon = Icons.Outlined.Notifications, tile = 3
                            ) {
                                openSettings(if (r.exists) NotificationDiagnostics.channelSettingsIntent(ctx, r.channelId)
                                    else NotificationDiagnostics.appSettingsIntent(ctx))
                            }
                        }
                    }
                    GroupedRow("Send a test alert", note = "Posts a harmless test on the medicine category", icon = Icons.Outlined.Notifications, tile = 4) {
                        val submitted = NotificationDiagnostics.sendTest(ctx)
                        Toast.makeText(ctx, if (submitted) "Test sent. Sound depends on your phone settings."
                            else "Test not sent. Check notification permission and the medicine category.", Toast.LENGTH_LONG).show()
                        diag = NotificationDiagnostics.read(ctx)
                    }
                    GroupedRow("Refresh", icon = Icons.Outlined.Schedule, tile = 3, divider = false) {
                        diag = NotificationDiagnostics.read(ctx)
                    }
                }
            }
            if (onOpen != null && SettingsSection.DISPLAY in results) item(key = "DISPLAY") {
                GroupedSection(title = SettingsSection.DISPLAY.heading) {
                    GroupedRow(
                        "Appearance", note = "System, Light or Dark", icon = Icons.Outlined.Palette, tile = 5
                    ) { onOpen("appearance") }
                    GroupedRow(
                        "Accessibility", note = "Text size and feedback", icon = Icons.Outlined.Accessibility, tile = 4, divider = false
                    ) { onOpen("app_design") }
                }
            }
            if (SettingsSection.HOME in results) item(key = "HOME") {
                GroupedSection(title = SettingsSection.HOME.heading,
                    footer = "Widgets use the active family's shared items. Private widgets show counts without names.") {
                    if (onOpen != null) {
                        GroupedRow("Arrange home widgets", icon = Icons.Outlined.Home) { onOpen("arrange_home") }
                        GroupedRow("Optional features", note = "Turn extra features on or off", icon = Icons.Outlined.Extension) { onOpen("plugins") }
                    }
                    com.familyhub.app.core.theme.GroupedSwitchRow(
                        title = "Private widgets",
                        checked = privateWidgets,
                        onChange = { privateWidgets = it; com.familyhub.app.widget.HomeWidgets.setPrivate(ctx, it) },
                        divider = false
                    )
                }
            }
            if (onOpen != null) {
                if (SettingsSection.PRIVACY in results) item(key = "PRIVACY") {
                    GroupedSection(title = SettingsSection.PRIVACY.heading,
                        footer = "Chats are encrypted in transit and at rest. They do not use end-to-end encryption.") {
                        GroupedRow("Privacy centre", icon = Icons.Outlined.Lock) { onOpen("privacy") }
                        GroupedRow("Connected apps", note = "Accounts SARAH AI may read with your permission", icon = Icons.Outlined.Link, tile = 5, divider = false) { onOpen("connectors") }
                    }
                }
                if (SettingsSection.AI in results) item(key = "AI") {
                    GroupedSection(title = SettingsSection.AI.heading) {
                        GroupedRow("AI services", note = "Free Gemini, OpenRouter and Groq keys", icon = Icons.Outlined.AutoAwesome, tile = 8) { onOpen("ai_providers") }
                        GroupedRow("AI settings", note = "How the assistant answers and what it may use", icon = Icons.Outlined.Tune, tile = 4) { onOpen("ai_settings") }
                        GroupedRow("What SARAH remembers", note = "See, change or delete it", icon = Icons.Outlined.Psychology, tile = 2, divider = false) { onOpen("ai_memory") }
                    }
                }
            }
            if (SettingsSection.LOCALE in results) item(key = "LOCALE") {
                GroupedSection(title = SettingsSection.LOCALE.heading, footer = "These settings apply to your whole phone.") {
                    GroupedRow("Device language", note = ctx.resources.configuration.locales[0].displayName,
                        icon = Icons.Outlined.Language) { openSystem(android.provider.Settings.ACTION_LOCALE_SETTINGS) }
                    GroupedRow("Date & time", note = java.util.TimeZone.getDefault().displayName,
                        icon = Icons.Outlined.Schedule, divider = false) { openSystem(android.provider.Settings.ACTION_DATE_SETTINGS) }
                }
            }
            if (onOpen != null) {
                if (SettingsSection.DATA in results) item(key = "DATA") {
                    GroupedSection(title = SettingsSection.DATA.heading) {
                        GroupedRow("Data & backup", note = "Back up, restore, recently deleted and reset", icon = Icons.Outlined.Backup, tile = 6, divider = false) { onOpen("data_tools") }
                    }
                }
            }
            if (SettingsSection.BATTERY in results) item(key = "BATTERY") {
                GroupedSection(title = SettingsSection.BATTERY.heading) {
                    GroupedRow("Battery limits", note = "Review background activity in Android App info",
                        icon = Icons.Outlined.BatteryFull, divider = false) {
                        runCatching { ctx.startActivity(NotificationDiagnostics.detailsIntent(ctx)) }
                            .onFailure { Toast.makeText(ctx, "Open App info in Android Settings.", Toast.LENGTH_LONG).show() }
                    }
                }
            }
            if (SettingsSection.HELP in results) item(key = "HELP") {
                GroupedSection(title = SettingsSection.HELP.heading) {
                    if (onOpen != null) GroupedRow("App status", note = "Sync, storage, alerts and last crash", icon = Icons.Outlined.Info, tile = 5) { onOpen("app_health") }
                    GroupedRow("Troubleshooting", note = "Sync and reminders", icon = Icons.Outlined.HelpOutline, divider = false) { help = true }
                }
            }
            if (SettingsSection.ABOUT in results) item(key = "ABOUT") {
                GroupedSection(
                    title = SettingsSection.ABOUT.heading,
                    footer = "Open it in Chrome or Edge on Windows, Linux or a Chromebook and sign in with the same Google account. Use the install icon in the address bar to keep it as an app."
                ) {
                    GroupedRow("App version", note = com.familyhub.app.BuildConfig.VERSION_NAME + " (" + com.familyhub.app.BuildConfig.VERSION_CODE + ")")
                    GroupedRow("SARAH AI on the web", note = WEB_APP_URL.removePrefix("https://"), icon = Icons.Outlined.Computer, tile = 4, divider = true) {
                        try { ctx.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(WEB_APP_URL))) } catch (_: Exception) { Toast.makeText(ctx, "No compatible app available.", Toast.LENGTH_SHORT).show() }
                    }
                    GroupedRow("Send the link to myself", note = "Share it to email, WhatsApp or your computer", icon = Icons.Outlined.Share, tile = 5, divider = false) {
                        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, "SARAH AI on the web: $WEB_APP_URL")
                        try { ctx.startActivity(Intent.createChooser(send, "Send the link")) } catch (_: Exception) { Toast.makeText(ctx, "No compatible app available.", Toast.LENGTH_SHORT).show() }
                    }
                }
            }
        }
    }
}



/** Per-section access for one member: None hides the section, View only allows reading, Full allows changes. */
@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
fun MemberAccessSheet(member: FamilyMember, onDismiss: () -> Unit, onSave: (Map<String, String>) -> Unit) {
    val P = com.familyhub.app.family.Permissions
    val labels = mapOf(P.NONE to "None", P.VIEW to "View only", P.EDIT to "Full")
    val choice = remember(member.uid) {
        androidx.compose.runtime.mutableStateMapOf<String, String>().apply {
            P.SECTIONS.forEach { put(it.key, member.perms[it.key] ?: P.EDIT) }
        }
    }
    com.familyhub.app.core.theme.GlassBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp)
                .verticalScroll(androidx.compose.foundation.rememberScrollState())
        ) {
            Text("Access for ${member.name}", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
            Text(
                "None hides a section from ${member.name}. View only lets them read it without changing anything. " +
                    "The family's security rules enforce this, not just the app. Family managers always have full access.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
            )
            Spacer(modifier = Modifier.height(12.dp))
            P.SECTIONS.forEach { sec ->
                Text(sec.label, fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 10.dp, bottom = 4.dp))
                com.familyhub.app.core.theme.SegmentedControl(
                    options = P.LEVELS.map { labels.getValue(it) },
                    selected = labels.getValue(choice[sec.key] ?: P.EDIT),
                    onSelect = { picked -> choice[sec.key] = labels.entries.first { it.value == picked }.key }
                )
            }
            Spacer(modifier = Modifier.height(16.dp))
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                androidx.compose.material3.TextButton(onClick = { P.SECTIONS.forEach { choice[it.key] = P.EDIT } }) { Text("Full access everywhere") }
                Spacer(modifier = Modifier.width(8.dp))
                androidx.compose.material3.Button(onClick = { onSave(choice.filterValues { it != P.EDIT }) }) { Text("Save access") }
            }
            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}

/** The web version (GitHub Pages), same account and data. */
const val WEB_APP_URL = "https://jeetsisotia.github.io/family-hub/"
