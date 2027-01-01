@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.familyhub.app

import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.fragment.app.FragmentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.familyhub.app.core.CrashLog
import com.familyhub.app.core.security.AppLock
import com.familyhub.app.calling.CallSessions
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.ExtraRoute
import com.familyhub.app.ui.isExtraRoute
import com.familyhub.app.ui.LockScreen
import com.familyhub.app.ui.stringList
import com.familyhub.app.core.theme.EntryIntro
import com.familyhub.app.core.theme.FamilyHubTheme
import com.familyhub.app.core.theme.GlassTab
import com.familyhub.app.core.theme.GlassTabBar
import com.familyhub.app.data.model.*
import com.familyhub.app.data.remote.AuthRepository
import com.familyhub.app.data.remote.FamilyRepository
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.data.remote.RecordRepository
import com.familyhub.app.ui.auth.LoginScreen
import com.familyhub.app.ui.modules.*
import com.familyhub.app.ui.navigation.PrimaryTab
import com.familyhub.app.ui.screens.FinanceReportExporter
import com.familyhub.app.ui.screens.HomeDashboardScreen
import com.familyhub.app.work.ReminderWorker
import com.familyhub.app.work.AlarmScheduler
import com.familyhub.app.health.StepService
import com.familyhub.app.health.StepTracker
import com.familyhub.app.core.ai.GeminiClient
import com.familyhub.app.data.model.FamilyGroup
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit
import javax.inject.Inject

@AndroidEntryPoint
class MainActivity : FragmentActivity() {
    /**
     * Registered with the activity itself, so it exists every time the activity is created (also after it is
     * recreated). A launcher made inside the screen could be gone by the time it was used.
     */
    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    /** Asks once for notification permission on Android 13 and later, only while this screen is showing. */
    fun askNotificationPermission() {
        if (Build.VERSION.SDK_INT < 33) return
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED) return
        if (isFinishing || isDestroyed || !lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)) return
        try {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        } catch (e: IllegalStateException) {
            android.util.Log.w("MainActivity", "Notification permission not asked", e)
        }
    }

    companion object {
        /** Screen to open, set by notifications (for example "health_hub" or "import"). */
        const val EXTRA_ROUTE = "open_route"
        const val EXTRA_ROUTE_UID = "open_route_uid"
        const val EXTRA_ROUTE_FAMILY = "open_route_family"
        val pendingRoute = androidx.compose.runtime.mutableStateOf<com.familyhub.app.ui.navigation.PendingNavigationRequest?>(null)
    }

    private var activeNavigationScope: com.familyhub.app.ui.navigation.NavigationScope? = null

    private fun enqueueRoute(route: String) {
        pendingRoute.value = com.familyhub.app.ui.navigation.PendingNavigationRequest(
            route, activeNavigationScope, System.nanoTime()
        )
    }

    private fun enqueueExternalRoute(source: Intent?) {
        val intent = source ?: return
        val route = intent.getStringExtra(EXTRA_ROUTE) ?: return
        val request = com.familyhub.app.ui.navigation.PendingNavigationRequest.fromExternal(
            route, intent.getStringExtra(EXTRA_ROUTE_UID), intent.getStringExtra(EXTRA_ROUTE_FAMILY),
            intent.hasExtra(EXTRA_ROUTE_UID) || intent.hasExtra(EXTRA_ROUTE_FAMILY),
            activeNavigationScope, System.nanoTime()
        ) ?: return
        pendingRoute.value = request
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        enqueueExternalRoute(intent)
        takeSharedText(intent)
    }

    /** Bank SMS shared from another app (Share → Family Hub) open the import screen with that text. */
    private fun takeSharedText(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND || intent.type?.startsWith("text/") != true) return
        val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.take(com.familyhub.app.money.SmsText.MAX_CHARS) ?: return
        if (text.isBlank()) return
        com.familyhub.app.ui.money.SharedText.pending.value = text
        enqueueRoute("import")
    }

    @Inject lateinit var authRepository: AuthRepository
    @Inject lateinit var familyRepository: FamilyRepository
    @Inject lateinit var recordRepository: RecordRepository

    /** Leaving the app during a video call keeps the call in a small floating window. */
    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        val call = com.familyhub.app.calling.CallManager.ui.value
        if (call.video && call.phase == com.familyhub.app.calling.CallPhase.ACTIVE && android.os.Build.VERSION.SDK_INT >= 26) {
            try {
                enterPictureInPictureMode(
                    android.app.PictureInPictureParams.Builder().setAspectRatio(android.util.Rational(9, 16)).build()
                )
            } catch (_: Exception) { }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        com.familyhub.app.core.theme.Lang.init(this)
        if (savedInstanceState == null) com.familyhub.app.core.theme.Haptics.tick(this)
        enableEdgeToEdge()
        if (savedInstanceState == null) {
            enqueueExternalRoute(intent)
            takeSharedText(intent)
        }
        com.familyhub.app.ui.home.Space.load(this)
        setContent {
            FamilyHubTheme {
                val context = LocalContext.current
                val scope = rememberCoroutineScope()
                var lastCrash by remember { mutableStateOf(CrashLog.read(context)) }
                var showIntro by rememberSaveable { mutableStateOf(true) }
                // Authentication is process-local; never restore an unlocked state from saved instance state.
                var unlocked by remember { mutableStateOf(!AppLock.isEnabled(context)) }
                // Lock again when the app comes back after more than a minute in the background.
                val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
                DisposableEffect(lifecycleOwner) {
                    var stoppedAt = 0L
                    val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
                        if (event == androidx.lifecycle.Lifecycle.Event.ON_STOP) stoppedAt = android.os.SystemClock.elapsedRealtime()
                        if (event == androidx.lifecycle.Lifecycle.Event.ON_START && stoppedAt > 0L &&
                            AppLock.isEnabled(context) && android.os.SystemClock.elapsedRealtime() - stoppedAt > 60_000L
                        ) {
                            unlocked = false
                        }
                    }
                    lifecycleOwner.lifecycle.addObserver(observer)
                    onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
                }
                val authState by authRepository.authStateFlow.collectAsState(initial = null)
                val firebaseUser = authState?.user
                var isLoading by remember { mutableStateOf(false) }
                var errorMessage by remember { mutableStateOf<String?>(null) }
                val fbUser = firebaseUser
                if (fbUser == null) {
                    SideEffect {
                        activeNavigationScope = null
                        com.familyhub.app.core.theme.PageStyles.active.value =
                            com.familyhub.app.core.theme.PageStyles.routeFor(PrimaryTab.HOME.name, null)
                    }
                    LaunchedEffect(Unit) { com.familyhub.app.widget.HomeWidgets.setScope(context, null, null) }
                    LoginScreen(
                        enterDelayMillis = if (showIntro) 1100 else 0,
                        isLoading = isLoading,
                        errorMessage = errorMessage,
                        onGoogleSignInClick = {
                            isLoading = true
                            errorMessage = null
                            scope.launch {
                                val res = authRepository.signInWithGoogle(context)
                                isLoading = false
                                res.onFailure { errorMessage = it.message ?: "Sign-in failed" }
                            }
                        },
                        onOpenLegalDoc = { doc ->
                            errorMessage = if (doc == "privacy") {
                                "SARAH AI keeps family data isolated per group and never exposes private vault items publicly."
                            } else {
                                "SARAH AI Terms: Use with authorised family members under shared group permissions."
                            }
                        }
                    )
                } else androidx.compose.runtime.key(fbUser.uid) {
                    val uid = fbUser.uid

                    LaunchedEffect(uid) {
                        // This person's own AI key, decrypted on this phone (nobody else's).
                        com.familyhub.app.core.ai.AiSession.start(context, uid)
                        launch { com.familyhub.app.health.MedicineDoses.resume() }      // a dose tap cut off when the app was killed
                        com.familyhub.app.safety.SafetyNotify.cancel(context, com.familyhub.app.money.SmsInbox.NOTIFICATION_ID); com.familyhub.app.money.SmsAuto.clearIfOtherAccount(context, uid)
                        // Ask for notifications first, before any network call: asking after a slow call could
                        // reach a screen that was already closed, which crashed the app on Android 16.
                        askNotificationPermission()
                        // The profile document may be missing (e.g. the app was closed right after the first sign-in).
                        familyRepository.ensureUserProfile(fbUser)
                        // Daily reminder check for bills, renewals, expiries and events.
                        try {
                            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                                "daily_reminders",
                                ExistingPeriodicWorkPolicy.KEEP,
                                PeriodicWorkRequestBuilder<ReminderWorker>(1, TimeUnit.DAYS).build()
                            )
                        } catch (e: Exception) {
                            android.util.Log.w("MainActivity", "Could not schedule reminders", e)
                        }
                        // Best-effort chat notifications (about every 15 minutes; see ChatWorker).
                        try { com.familyhub.app.work.ChatWorker.schedule(context) } catch (e: Exception) { }
                        // Instant notifications when SARAH is closed (works once the push relay is set up).
                        com.familyhub.app.push.Push.register(context)
                    }

                    val callAccount = authState?.callAccount
                    val callLease by CallSessions.leases.collectAsState()
                    val profileFlow = remember(uid) { authRepository.observeUserProfile(uid) }
                    val storedProfile by profileFlow.collectAsState(initial = null)
                    val profile = storedProfile ?: UserProfile(
                        uid = uid,
                        name = fbUser.displayName ?: "Member",
                        email = fbUser.email.orEmpty(),
                        photoUrl = fbUser.photoUrl?.toString().orEmpty()
                    )

                    val activeFamilyId = profile.activeFamilyId
                    // Until the saved profile arrives, activeFamilyId is still blank. Starting the record listeners then makes
                    // every one of them start twice (blank family, then the real one). Wait for the profile, but never longer
                    // than 2 s, so an offline start with no saved profile still shows this person's own records.
                    var profileWaiting by remember(uid) { mutableStateOf(true) }
                    LaunchedEffect(uid) { kotlinx.coroutines.delay(2000); profileWaiting = false }
                    val profileResolved = storedProfile != null
                    val recordsReady = profileResolved || !profileWaiting
                    // Current route and Back history must share the same account/family lifetime. In particular,
                    // never reopen an old edit/chat route against a different family's identically named record.
                    val navScope = com.familyhub.app.ui.navigation.NavigationScope(uid, activeFamilyId)
                    var navigation by remember(navScope) {
                        mutableStateOf(com.familyhub.app.ui.navigation.NavigationTrail(PrimaryTab.HOME))
                    }
                    val selectedTab = navigation.current.first
                    val subRoute = navigation.current.second
                    val pageRoute = com.familyhub.app.core.theme.PageStyles.routeFor(selectedTab.name, subRoute)
                    SideEffect {
                        activeNavigationScope = navScope.takeIf { profileResolved }
                        com.familyhub.app.core.theme.PageStyles.active.value = pageRoute
                    }
                    fun openDestination(tab: PrimaryTab, route: String? = null) {
                        navigation = navigation.open(tab, route)
                    }
                    fun selectPrimary(tab: PrimaryTab) {
                        navigation = navigation.select(tab)
                    }
                    val goBack: () -> Unit = { navigation = navigation.back() }

                    val familyFlow = remember(activeFamilyId) { familyRepository.observeFamily(activeFamilyId) }
                    val membersFlow = remember(activeFamilyId) { familyRepository.observeMembers(activeFamilyId) }
                    val family by key(activeFamilyId) { familyFlow.collectAsState(initial = null) }
                    val members by key(activeFamilyId) { membersFlow.collectAsState(initial = emptyList()) }

                    // Raw records power the reminders and the Documents summary on the dashboard.
                    // Family records plus my own "Only me" records.
                    val itemsRaw = remember(activeFamilyId, uid, recordsReady) { if (recordsReady) recordRepository.observeMerged(activeFamilyId, uid, "items") else kotlinx.coroutines.flow.flowOf(emptyList()) }
                    val eventsRaw = remember(activeFamilyId, uid, recordsReady) { if (recordsReady) recordRepository.observeMerged(activeFamilyId, uid, "events") else kotlinx.coroutines.flow.flowOf(emptyList()) }
                    val expensesRaw = remember(activeFamilyId, uid, recordsReady) { if (recordsReady) recordRepository.observeMerged(activeFamilyId, uid, "expenses") else kotlinx.coroutines.flow.flowOf(emptyList()) }
                    val tasksRaw = remember(activeFamilyId, uid, recordsReady) { if (recordsReady) recordRepository.observeMerged(activeFamilyId, uid, "tasks") else kotlinx.coroutines.flow.flowOf(emptyList()) }
                    val tripsRaw = remember(activeFamilyId, uid, recordsReady) { if (recordsReady) recordRepository.observeMerged(activeFamilyId, uid, "trips") else kotlinx.coroutines.flow.flowOf(emptyList()) }
                    val userDocFlow = remember(uid) { recordRepository.observeUserDoc(uid) }
                    val userDoc by key(uid) { userDocFlow.collectAsState(initial = emptyMap<String, Any?>()) }
                    val itemRecsLoaded by key(activeFamilyId, recordsReady) { itemsRaw.collectAsState(initial = null as List<Rec>?) }
                    val itemRecs = itemRecsLoaded ?: emptyList()
                    val eventRecsLoaded by key(activeFamilyId, recordsReady) { eventsRaw.collectAsState(initial = null as List<Rec>?) }
                    val eventRecs = eventRecsLoaded ?: emptyList()
                    val expenseRecsLoaded by key(activeFamilyId, recordsReady) { expensesRaw.collectAsState(initial = null as List<Rec>?) }
                    val expenseRecs = expenseRecsLoaded ?: emptyList()
                    val taskRecsLoaded by key(activeFamilyId, recordsReady) { tasksRaw.collectAsState(initial = null as List<Rec>?) }
                    val taskRecs = taskRecsLoaded ?: emptyList()
                    val tripRecsLoaded by key(activeFamilyId, recordsReady) { tripsRaw.collectAsState(initial = null as List<Rec>?) }
                    val tripRecs = tripRecsLoaded ?: emptyList()

                    val statusFlow = remember(activeFamilyId, uid) { recordRepository.observeMyStatus(activeFamilyId, uid) }
                    val myStatus by key(activeFamilyId) { statusFlow.collectAsState(initial = "LOADING") }

                    // Deleted records stay out of every screen (Recently deleted reads them on its own).
                    // Finance entries are kept whole: skipped dues are deleted entries the due calendar still needs.
                    val recordData = remember(itemRecs, eventRecs, expenseRecs, taskRecs, tripRecs) {
                        fun live(l: List<Rec>) = l.filter { it["isDeleted"] != true }
                        mapOf(
                            "items" to live(itemRecs),
                            "events" to live(eventRecs),
                            "expenses" to expenseRecs,
                            "tasks" to live(taskRecs),
                            "trips" to live(tripRecs)
                        )
                    }
                    // Debug builds only: where the on-screen record count stops following the database (counts only).
                    if (com.familyhub.app.BuildConfig.DEBUG) LaunchedEffect(expenseRecs.size, recordData["expenses"]?.size, uid, activeFamilyId) {
                        android.util.Log.d("TxnOpen", "main: expenseRecs=${expenseRecs.size} recordData=${recordData["expenses"]?.size} uidSet=${uid.isNotBlank()} family=${activeFamilyId.isNotBlank()}")
                    }
                    val alerts = remember(recordData, userDoc, members) {
                        (allAlerts(recordData) + profileAlerts(userDoc) + memberAlerts(members, uid)).sortedBy { it.dateMillis }
                    }
                    // New bank entries (SMS, email, statements) are linked to their card or account by themselves.
                    // Only safe links are made (a saved card/account number, or your only account at that bank), each
                    // entry is tried once per app run, and nothing set by hand is changed.
                    val autoLinked = remember(activeFamilyId) { HashSet<String>() }
                    LaunchedEffect(expenseRecs, itemRecs, activeFamilyId) {
                        kotlinx.coroutines.delay(3_000)
                        val fixes = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
                            runCatching { com.familyhub.app.money.Accuracy.autoLinkFixes(itemRecs, expenseRecs) }.getOrDefault(emptyList())
                        }.filter { autoLinked.add(com.familyhub.app.ui.money.recKey(it.rec)) }
                        if (fixes.isEmpty()) return@LaunchedEffect
                        val (mine, shared) = fixes.partition { it.rec[com.familyhub.app.data.remote.PRIVATE_FLAG] == true }
                        for (part in listOf(mine, shared)) if (part.isNotEmpty()) runCatching {
                            recordRepository.setFieldsMany(activeFamilyId, uid, "expenses", part.map { it.rec to it.fields })
                        }
                    }
                    // SMS edition (like Axio): new bank SMS since the last look are offered with one notification.
                    // Nothing is added by itself; tapping opens Import bank alerts with them ready to tick.
                    LaunchedEffect(uid) {
                        if (!com.familyhub.app.BuildConfig.SMS_READER) return@LaunchedEffect
                        if (com.familyhub.app.money.SmsInbox.access(context, uid) != null && com.familyhub.app.money.SmsAuto.autoAdd(context, uid)) {
                            // Background tracking is on: the worker adds and announces new bank SMS, so no "ready" nudge.
                            com.familyhub.app.money.SmsAuto.schedule(context)
                            com.familyhub.app.money.SmsAuto.runSoon(context)
                            return@LaunchedEffect
                        }
                        kotlinx.coroutines.delay(4_000)
                        runCatching {
                            val reader = com.familyhub.app.money.SmsInbox
                            val grant = reader.access(context, uid) ?: return@runCatching
                            val since = maxOf(reader.lastRead(context, grant), reader.lastNotified(context, grant),
                                System.currentTimeMillis() - 3L * 86_400_000L)
                            val keys = expenseRecs.mapNotNull { it["sourceKey"] as? String }.toSet()
                            val latest = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                                val inbox = reader.read(context, grant, since + 1, 300)
                                val fresh = com.familyhub.app.money.SmsText.parseInbox(inbox).txns.any { it.key !in keys }
                                if (fresh) inbox.maxOf { it.dateMillis } else null
                            }
                            if (latest != null && reader.isCurrent(context, grant)) {
                                reader.markNotified(context, grant, latest)
                                com.familyhub.app.safety.SafetyNotify.show(context, reader.NOTIFICATION_ID, "Bank alerts ready",
                                    "Open Money to review on this phone.", "import")
                            }
                        }
                    }
                    // Invalidate the launcher summary before another account or family becomes visible.
                    val widgetScope = CallSessions.widgetScopes.collectAsState().value
                    val widgetReady = widgetScope?.uid == uid && widgetScope?.familyId == activeFamilyId &&
                        com.familyhub.app.widget.WidgetPrivacy.summaryReady(
                        profileResolved, myStatus == "ACTIVE", activeFamilyId,
                        listOf(itemRecsLoaded != null, eventRecsLoaded != null, expenseRecsLoaded != null,
                            taskRecsLoaded != null, tripRecsLoaded != null)
                    )
                    // Initial merged emissions are not proof of server completeness; headings qualify available data.
                    LaunchedEffect(uid, activeFamilyId, myStatus, profileResolved) {
                        com.familyhub.app.widget.HomeWidgets.setScope(context, uid, activeFamilyId.takeIf { profileResolved && myStatus == "ACTIVE" })
                    }
                    LaunchedEffect(uid, activeFamilyId, widgetScope, widgetReady, recordData) {
                        if (!widgetReady) return@LaunchedEffect
                        kotlinx.coroutines.delay(1_500)
                        runCatching { com.familyhub.app.widget.HomeWidgets.publish(context, uid, activeFamilyId, recordData, widgetScope) }
                    }

                    // Exact-time alarms for medicines and reminders follow the records.
                    LaunchedEffect(itemRecs, eventRecs, activeFamilyId, profile.name) {
                        AlarmScheduler.scheduleAll(
                            context, itemRecs.filter { it["isDeleted"] != true }, activeFamilyId, uid,
                            events = eventRecs.filter { it["isDeleted"] != true && it[com.familyhub.app.data.remote.PRIVATE_FLAG] != true },
                            myName = profile.name
                        )
                    }
                    LaunchedEffect(uid, activeFamilyId, myStatus) {
                        StepTracker.setFamilies(context, uid, listOf(activeFamilyId).filter { myStatus == "ACTIVE" })
                        if (StepTracker.isEnabled(context)) StepService.start(context)
                    }
                    LaunchedEffect(uid) {
                        var day = "" to ""
                        while (true) {
                            val current = com.familyhub.app.ui.common.dayKey() to java.time.ZoneId.systemDefault().id
                            if (current != day) {
                                day = current
                                StepTracker.refresh(context)
                            }
                            kotlinx.coroutines.delay(15_000)
                        }
                    }
                    // Choices for money fields: cards, accounts, categories and each category's subcategories.
                    val moneyOptions = remember(itemRecs) { com.familyhub.app.ui.money.moneyFieldOptions(itemRecs) }

                    val lockerDocs = remember(itemRecs) {
                        itemRecs.filter { it.str("type") == "document" && it["isDeleted"] != true }.map {
                            FamilyDocument(
                                id = it.str("id"),
                                familyId = activeFamilyId,
                                title = it.str("title"),
                                category = it.str("category"),
                                expiryDateMillis = it.lng("expiryDateMillis"),
                                isPrivate = false
                            )
                        }
                    }

                    // Safety: low-battery checks, live sharing that Android paused, and a running arrival timer.
                    LaunchedEffect(uid, profile.name, activeFamilyId, myStatus) {
                        if (myStatus == "ACTIVE" && activeFamilyId.isNotBlank()) {
                            com.familyhub.app.safety.SafetyStartup.onAppOpen(context, uid, profile.name, activeFamilyId)
                        }
                    }

                    val currentMember = members.firstOrNull { it.uid == uid }
                        ?: FamilyMember(uid = uid, name = profile.name, role = FamilyRole.ADULT)
                    // The family's creator is its Super Admin; they can make others Family Admins.
                    val isOwner = family?.ownerUid == uid || currentMember.role == FamilyRole.OWNER
                    val isAdmin = isOwner || currentMember.isAdmin
                    // Looks for a newer release at most every 12 hours; nothing is downloaded unless the person asks.
                    LaunchedEffect(Unit) { com.familyhub.app.update.UpdateChecker.checkIfDue(context) }
                    // First time on this phone for this account: a short tour; after an update: what's new, in plain words.
                    com.familyhub.app.onboarding.OnboardingHost(uid)
                    // What this person may see; record loading and screens follow it (the rules enforce it too).
                    com.familyhub.app.family.AccessState.set(if (members.any { it.uid == uid }) currentMember.perms else emptyMap(), isAdmin)
                    // Admins keep the family's invite code working (needed for joining by code or QR).
                    LaunchedEffect(family?.id, family?.inviteCode, family?.name, isAdmin) {
                        val f = family
                        if (isAdmin && f != null) familyRepository.ensureInvite(f, uid)
                    }
                    val activeNames = remember(members) { members.filter { it.status == "ACTIVE" }.map { it.name } }
                    val memberNames = if (activeNames.isEmpty()) listOf(profile.name) else activeNames

                    val navigate: (String) -> Unit = { r ->
                        when (r) {
                            "health_hub" -> openDestination(PrimaryTab.HEALTH)
                            "finance" -> openDestination(PrimaryTab.FINANCE)
                            "family" -> openDestination(PrimaryTab.FAMILY)
                            "chats" -> openDestination(PrimaryTab.CHATS)
                            "more" -> selectPrimary(PrimaryTab.EXPLORE)
                            "browse_tab" -> openDestination(PrimaryTab.BROWSE)
                            "ai_tab" -> selectPrimary(PrimaryTab.AI)
                            "apps_tab" -> selectPrimary(PrimaryTab.EXPLORE)
                            "spaces", "profile_tab", "you" -> selectPrimary(PrimaryTab.YOU)
                            "home" -> selectPrimary(PrimaryTab.HOME)
                            else -> openDestination(navigation.current.first, r)
                        }
                    }
                    // Families this person belongs to, for "share with which family".
                    var familyList by remember { mutableStateOf(emptyList<com.familyhub.app.data.remote.FamilyInfo>()) }
                    LaunchedEffect(profile.familyIds, activeFamilyId) {
                        familyList = try {
                            recordRepository.familyInfos((profile.familyIds + activeFamilyId).filter { it.isNotBlank() })
                        } catch (e: Exception) {
                            emptyList()
                        }
                    }
                    // Every page's AI button opens the one assistant with that page's context.
                    val askAi: (String, String) -> Unit = { page, text ->
                        com.familyhub.app.ui.ai.AiDraft.open(page, text)
                        navigate("assistant_family")
                    }
                    val signOut: () -> Unit = {
                        // Pending navigation belonging to the departing account must not open for the next account.
                        pendingRoute.value = null
                        activeNavigationScope = null
                        CallSessions.invalidateAccount()
                        com.familyhub.app.widget.HomeWidgets.setScope(context, null, null)
                        com.familyhub.app.core.ai.AiSession.signOut()
                        com.familyhub.app.safety.SafetyNotify.cancel(context, com.familyhub.app.money.SmsInbox.NOTIFICATION_ID); com.familyhub.app.money.SmsAuto.clearNotifications(context)
                        scope.launch { authRepository.signOutAndSwitchAccount(context) }
                    }
                    val saveBudget: (Double) -> Unit = { v ->
                        scope.launch {
                            try {
                                recordRepository.updateBudget(activeFamilyId, v)
                            } catch (e: Exception) {
                                Toast.makeText(context, "Only the family owner can change the budget.", Toast.LENGTH_LONG).show()
                            }
                        }
                    }

                    BackHandler(enabled = navigation.canGoBack) {
                        goBack()
                    }

                    val pending by pendingRoute
                    // A screen opened by a notification while the records are still loading was seen (emulator, four runs) not to be
                    // recomposed when they arrive. So the route waits until every record list has delivered once, at most 3 s.
                    // That first delivery can still be an empty cache result: screens that open a record follow the records themselves.
                    val recordsLoaded = recordsReady && itemRecsLoaded != null && eventRecsLoaded != null &&
                        expenseRecsLoaded != null && taskRecsLoaded != null && tripRecsLoaded != null
                    LaunchedEffect(pending, recordsLoaded, profileResolved, navScope) {
                        val request = pending ?: return@LaunchedEffect
                        // Even after the records fallback timer, a queued route must not bind to the
                        // temporary blank-family profile. The ordinary Home screen remains usable offline.
                        if (!profileResolved) return@LaunchedEffect
                        if (request.scope == null) {
                            if (pendingRoute.value == request) pendingRoute.value = request.bind(navScope)
                            return@LaunchedEffect
                        }
                        if (!request.canOpen(navScope)) {
                            if (pendingRoute.value == request) pendingRoute.value = null
                            return@LaunchedEffect
                        }
                        if (!recordsLoaded) kotlinx.coroutines.delay(3000)
                        // A newer intent, sign-out or family switch invalidates this delayed dispatch.
                        if (pendingRoute.value != request || activeNavigationScope != navScope) return@LaunchedEffect
                        pendingRoute.value = null
                        navigate(request.route)
                    }

                    fun envFor(fam: FamilyGroup) = AppEnv(
                        uid = uid,
                        profile = profile,
                        userDoc = userDoc,
                        familyId = activeFamilyId,
                        family = fam,
                        members = members,
                        memberNames = memberNames,
                        isOwner = isOwner,
                        isAdmin = isAdmin,
                        data = recordData,
                        repo = recordRepository,
                        familyRepository = familyRepository,
                        scope = scope,
                        onBack = goBack,
                        navigate = navigate
                    )

                    // Chats with new messages from others, for the red count on the Chats tab. Uses the same
                    // listener as the chat list (Firestore shares it), so it costs no extra reads.
                    val chatList by remember(activeFamilyId, uid, myStatus) {
                        if (activeFamilyId.isBlank() || uid.isBlank() || myStatus != "ACTIVE") kotlinx.coroutines.flow.flowOf(emptyList<com.familyhub.app.data.remote.ChatRepository.Chat>())
                        else com.familyhub.app.data.remote.ChatRepository.observeChats(activeFamilyId, uid)
                    }.collectAsState(initial = emptyList())
                    val chatBadge = remember(activeFamilyId, uid, chatList, com.familyhub.app.ui.chat.ChatPrefs.seenTick.intValue) {
                        com.familyhub.app.ui.chat.ChatPrefs.unreadChats(context, chatList, uid, activeFamilyId)
                    }

                    if (myStatus == "ACTIVE" && activeFamilyId.isNotBlank()) {
                        val canSeeFamilyFinance = members.any { it.uid == uid } &&
                            com.familyhub.app.family.Permissions.canSee(currentMember.perms, "finance", isAdmin)
                        com.familyhub.app.ui.money.PendingDeleteNotices(uid, activeFamilyId, canSeeFamilyFinance)
                    }
                    Scaffold(
                        containerColor = Color.Transparent,
                        topBar = {
                            com.familyhub.app.core.theme.PageBrandBar(
                                page = pageRoute,
                                onHome = { navigate("home") },
                                onChats = { navigate("chats") },
                                title = com.familyhub.app.core.theme.PageStyles.titleFor(selectedTab.name, subRoute),
                                unreadChats = chatBadge,
                                atChats = selectedTab == PrimaryTab.CHATS || subRoute?.startsWith("chat:") == true
                            )
                        },
                        bottomBar = {
                            // A conversation uses the whole screen for messages and the keyboard, like other messengers.
                            if (subRoute?.startsWith("chat:") != true) GlassTabBar(
                                tabs = PrimaryTab.BAR.map { GlassTab(com.familyhub.app.core.theme.Lang.w(it.label), it.icon) },
                                // UAT build 244: the page on screen decides the highlighted tab (none for a module).
                                selectedIndex = com.familyhub.app.ui.navigation.ActiveTab.index(selectedTab.name, subRoute),
                                onSelect = { i -> selectPrimary(PrimaryTab.BAR[i]) }
                            )
                        }
                    ) { innerPadding ->
                        Box(modifier = Modifier.fillMaxSize().padding(innerPadding).consumeWindowInsets(innerPadding)) {
                            val currentFamily = family
                            // Each page gets its own large-title state; scrolling any list on it shrinks the title.
                            val titleCollapse = remember(selectedTab, subRoute) { com.familyhub.app.core.theme.TitleCollapse() }
                            androidx.compose.runtime.CompositionLocalProvider(com.familyhub.app.core.theme.LocalTitleCollapse provides titleCollapse) {
                            // Discard record forms and transitioning screens from the previous family.
                            key(activeFamilyId) {
                            // Screens cross-fade and settle into place when switching tabs or opening a module.
                            AnimatedContent(
                                targetState = selectedTab to subRoute,
                                modifier = Modifier.fillMaxSize().nestedScroll(titleCollapse.connection),
                                transitionSpec = {
                                    (fadeIn(tween(280)) + scaleIn(tween(280), initialScale = 0.97f)) togetherWith
                                        fadeOut(tween(160))
                                },
                                label = "screen"
                            ) { (shownTab, route) ->
                            // "finance_all" is the full Finance list (bills, EMIs, transfers and more) behind the new dashboard.
                            // "edit:<module>:<scope>:<id>" opens only that record's editor (selected-record editing).
                            val editParts = route?.takeIf { it.startsWith("edit:") }?.removePrefix("edit:")?.split(":", limit = 2)
                            val editKey = editParts?.getOrNull(1)
                            val moduleDef = if (editParts != null) ModuleByRoute[editParts[0]]
                                else route?.let { if (it == "finance_all") FinanceModule.copy(title = "All ledger entries") else ModuleByRoute[it] }
                            val openPageAi: (String) -> Unit = { title -> askAi(title, "") }
                            val pageAi: ((String) -> Unit)? = if (route?.startsWith("assistant") == true) null else openPageAi
                            androidx.compose.runtime.CompositionLocalProvider(com.familyhub.app.ui.ai.LocalPageAi provides pageAi) {

                            if (activeFamilyId.isBlank()) {
                                SetupScreen(profile = profile, familyRepository = familyRepository, onSignOut = signOut)
                            } else if (currentFamily == null) {
                                Column(
                                    modifier = Modifier.fillMaxSize(),
                                    verticalArrangement = Arrangement.Center,
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    CircularProgressIndicator()
                                    TextButton(onClick = signOut) { Text("Taking too long? Sign out") }
                                }
                            } else if (myStatus == "LOADING") {
                                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                    CircularProgressIndicator()
                                }
                            } else if (myStatus != "ACTIVE") {
                                PendingApprovalScreen(
                                    familyName = currentFamily.name,
                                    status = myStatus,
                                    onLeave = { scope.launch { familyRepository.switchActiveFamily(uid, "") } },
                                    onSignOut = signOut
                                )
                            } else if (route == "alerts") {
                                AlertsScreen(alerts = alerts, onBack = goBack, onOpen = navigate)
                            } else if (route == "settings") {
                                SettingsScreen(
                                    family = currentFamily,
                                    user = profile,
                                    isOwner = isOwner,
                                    onBack = goBack,
                                    onSignOut = signOut,
                                    onOpen = navigate
                                )
                            } else if (isExtraRoute(route) && route != null) {
                                ExtraRoute(route = route, env = envFor(currentFamily))
                            } else if (moduleDef != null) {
                                val financeOverview: @Composable () -> Unit = { com.familyhub.app.ui.money.FinanceOverview(envFor(currentFamily)) }
                                key(moduleDef.route, editKey) {
                                    ModuleScreen(
                                        editOnly = editKey,
                                        showModuleSummary = route != "finance_all",
                                        overview = if (moduleDef.kind == "finance" && route != "finance_all") financeOverview
                                            else if (moduleDef.route in com.familyhub.app.ui.family.ModuleOverviewRoutes) ({ com.familyhub.app.ui.family.ModuleOverview(moduleDef.route, envFor(currentFamily)) }) else null,
                                        def = moduleDef,
                                        familyId = activeFamilyId,
                                        uid = uid,
                                        userName = profile.name,
                                        memberNames = memberNames,
                                        settleMembers = members.filter { it.status == "ACTIVE" }.map { member ->
                                            com.familyhub.app.money.Split.Party(member.uid, member.name)
                                        },
                                        monthlyBudget = currentFamily.monthlyBudget,
                                        isOwner = isOwner,
                                        repo = recordRepository,
                                        onBack = goBack,
                                        onSaveBudget = saveBudget,
                                        onOpen = navigate,
                                        extraOptions = moneyOptions,
                                        sources = itemRecs,
                                        families = familyList,
                                        onAskAi = { t -> askAi(moduleDef.title, t) }
                                    )
                                }
                            } else {
                                when (shownTab) {
                                    PrimaryTab.HOME -> com.familyhub.app.ui.home.HomeScreen(envFor(currentFamily), chatBadge = chatBadge)
                                    PrimaryTab.HEALTH -> com.familyhub.app.ui.health.HealthScreen(envFor(currentFamily), showBack = false)
                                    PrimaryTab.CHATS -> com.familyhub.app.ui.chat.ChatListScreen(envFor(currentFamily)) { id -> navigate("chat:$id") }
                                    PrimaryTab.FAMILY -> FamilyScreen(
                                        family = currentFamily,
                                        members = members,
                                        currentUid = uid,
                                        isOwner = isOwner,
                                        isAdmin = isAdmin,
                                        onSetAdmin = { memberUid, admin ->
                                            scope.launch {
                                                try {
                                                    recordRepository.setMemberAdmin(activeFamilyId, memberUid, admin)
                                                } catch (e: Exception) {
                                                    Toast.makeText(context, "Could not change: ${e.message}", Toast.LENGTH_LONG).show()
                                                }
                                            }
                                        },
                                        onHandOver = { memberUid ->
                                            val name = members.firstOrNull { it.uid == memberUid }?.name.orEmpty().ifBlank { "This member" }
                                            scope.launch {
                                                try {
                                                    familyRepository.transferOwnership(activeFamilyId, uid, memberUid)
                                                    Toast.makeText(context, "$name is now the family owner. You are a family manager.", Toast.LENGTH_LONG).show()
                                                } catch (e: kotlinx.coroutines.CancellationException) {
                                                    throw e
                                                } catch (e: IllegalStateException) {
                                                    Toast.makeText(context, "Not handed over. ${e.message}", Toast.LENGTH_LONG).show()
                                                } catch (e: Exception) {
                                                    Toast.makeText(context, "Not handed over. Check your connection and try again.", Toast.LENGTH_LONG).show()
                                                }
                                            }
                                        },
                                        onSetAccess = { memberUid, perms ->
                                            scope.launch {
                                                try {
                                                    recordRepository.setMemberAccess(activeFamilyId, memberUid, perms)
                                                    Toast.makeText(context, "Access saved", Toast.LENGTH_SHORT).show()
                                                } catch (e: Exception) {
                                                    Toast.makeText(context, "Could not save access: ${e.message}", Toast.LENGTH_LONG).show()
                                                }
                                            }
                                        },
                                        onApprove = { memberUid ->
                                            scope.launch {
                                                try {
                                                    recordRepository.approveMember(activeFamilyId, memberUid)
                                                } catch (e: Exception) {
                                                    Toast.makeText(context, "Could not approve: ${e.message}", Toast.LENGTH_LONG).show()
                                                }
                                            }
                                        },
                                        onRemove = { memberUid ->
                                            scope.launch {
                                                try {
                                                    recordRepository.removeMember(activeFamilyId, memberUid)
                                                } catch (e: Exception) {
                                                    Toast.makeText(context, "Could not remove: ${e.message}", Toast.LENGTH_LONG).show()
                                                }
                                            }
                                        }
                                    )
                                    PrimaryTab.FINANCE -> com.familyhub.app.ui.money.FinanceDashboard(envFor(currentFamily))
                                    PrimaryTab.EXPLORE -> com.familyhub.app.ui.home.AppHubScreen(envFor(currentFamily))
                                    PrimaryTab.AI -> ExtraRoute(route = "ai_home", env = envFor(currentFamily))
                                    PrimaryTab.BROWSE -> ExtraRoute(route = "browser", env = envFor(currentFamily))
                                    PrimaryTab.YOU -> ExtraRoute(route = "you", env = envFor(currentFamily))
                                    // Keep the legacy enum for saved state compatibility, but render the canonical library.
                                    PrimaryTab.MORE -> com.familyhub.app.ui.home.AppHubScreen(envFor(currentFamily))
                                }
                            }
                            }
                            }
                            }
                            }
                        }

                    }
                    // Voice and video calls (Beta): they ring and run above every screen while the app is open.
                    LaunchedEffect(callLease, callAccount, activeFamilyId, uid, profile.name) {
                        val lease = callLease?.takeIf { it === CallSessions.capture(callAccount, activeFamilyId) } ?: return@LaunchedEffect
                        com.familyhub.app.calling.CallManager.attach(context, activeFamilyId, uid, profile.name.ifBlank { "Family member" }, lease)
                        com.familyhub.app.calling.GroupCallManager.attach(context, activeFamilyId, uid, profile.name.ifBlank { "Family member" }, lease)
                    }
                    // Process auth/family/access observations end calls. Recomposition, backgrounding and PiP do not.
                    com.familyhub.app.ui.calls.CallOverlay(family?.let { envFor(it) })
                    // ALZÉRA: keeps Personal sharing and automations up to date while the app is open.
                    if (myStatus == "ACTIVE") family?.let { com.familyhub.app.ui.platform.PlatformBackground(envFor(it)) }
                    com.familyhub.app.ui.calls.GroupCallOverlay(family?.let { envFor(it) })
                }

                // Fingerprint / screen-lock gate, if the person turned on the app lock.
                if (firebaseUser != null && !unlocked) {
                    LockScreen(onUnlock = {
                        AppLock.authenticate(
                            context, "Unlock " + com.familyhub.app.core.brand.Brand.NAME, "Confirm it's you",
                            onSuccess = { unlocked = true },
                            onFail = { msg -> Toast.makeText(context, msg, Toast.LENGTH_SHORT).show() }
                        )
                    })
                }

                // Opening animation shown once when the app starts.
                AnimatedVisibility(
                    visible = showIntro,
                    enter = EnterTransition.None,
                    exit = fadeOut(tween(450)) + scaleOut(tween(450), targetScale = 1.08f)
                ) {
                    EntryIntro(onFinished = { showIntro = false })
                }

                // If the app closed unexpectedly last time, show what went wrong so it can be shared.
                val crashText = lastCrash
                if (crashText != null) {
                    LastCrashDialog(
                        text = crashText,
                        onShare = {
                            try {
                                val send = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_SUBJECT, "SARAH AI crash report")
                                    putExtra(Intent.EXTRA_TEXT, crashText)
                                }
                                context.startActivity(Intent.createChooser(send, "Share crash report"))
                            } catch (e: Exception) {
                                Toast.makeText(context, "Could not open sharing.", Toast.LENGTH_LONG).show()
                            }
                        },
                        onClose = {
                            CrashLog.clear(context)
                            lastCrash = null
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun LastCrashDialog(text: String, onShare: () -> Unit, onClose: () -> Unit) {
    GlassDialog(
        onDismissRequest = onClose,
        title = { Text("SARAH AI closed unexpectedly last time") },
        text = {
            Column(modifier = Modifier.heightIn(max = 360.dp).verticalScroll(rememberScrollState())) {
                Text(
                    text = "Please share this report so the problem can be fixed.",
                    style = MaterialTheme.typography.bodyMedium
                )
                Spacer(modifier = Modifier.height(8.dp))
                Text(text = text.take(4000), style = MaterialTheme.typography.bodySmall)
            }
        },
        confirmButton = { TextButton(onClick = onShare) { Text("Share report") } },
        dismissButton = { TextButton(onClick = onClose) { Text("Close") } }
    )
}

@Composable
private fun SetupScreen(
    profile: UserProfile,
    familyRepository: FamilyRepository,
    onSignOut: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var groupName by remember { mutableStateOf("") }
    var inviteCode by remember { mutableStateOf("") }
    var setupBusy by remember { mutableStateOf(false) }
    var setupMessage by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Set Up Your Family Group", style = MaterialTheme.typography.headlineSmall)
        GlassInputField(
            value = groupName,
            onValueChange = { groupName = it },
            label = { Text("New Family Name") },
            modifier = Modifier.fillMaxWidth()
        )
        Button(
            enabled = !setupBusy,
            onClick = {
                if (groupName.isNotBlank()) {
                    setupBusy = true
                    setupMessage = null
                    scope.launch {
                        familyRepository.createFamilyGroup(profile, groupName)
                            .onFailure { setupMessage = "Could not create the family: ${it.message}" }
                        setupBusy = false
                    }
                } else {
                    setupMessage = "Enter a family name first."
                }
            },
            modifier = Modifier.fillMaxWidth()
        ) { Text(if (setupBusy) "Please wait..." else "Create Family Group") }

        HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
        GlassInputField(
            value = inviteCode,
            onValueChange = { inviteCode = it },
            label = { Text("Invite Code (e.g. FH-1A2B3C)") },
            modifier = Modifier.fillMaxWidth()
        )
        val scanContext = androidx.compose.ui.platform.LocalContext.current
        TextButton(
            enabled = !setupBusy,
            onClick = {
                com.familyhub.app.ui.common.InviteQr.scan(
                    scanContext,
                    onCode = { inviteCode = it; setupMessage = null },
                    onError = { setupMessage = it }
                )
            }
        ) { Text("Scan the family's QR code") }
        OutlinedButton(
            enabled = !setupBusy,
            onClick = {
                if (inviteCode.isNotBlank()) {
                    setupBusy = true
                    setupMessage = null
                    scope.launch {
                        familyRepository.joinFamilyByCode(profile, inviteCode, "Family Member")
                            .onFailure { setupMessage = "Could not join the family: ${it.message}" }
                        setupBusy = false
                    }
                } else {
                    setupMessage = "Enter an invite code first."
                }
            },
            modifier = Modifier.fillMaxWidth()
        ) { Text("Join Existing Family") }

        val msg = setupMessage
        if (msg != null) {
            Text(
                text = msg,
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodyMedium
            )
        }

        TextButton(onClick = onSignOut) { Text("Sign out / switch Google account") }
    }
}
