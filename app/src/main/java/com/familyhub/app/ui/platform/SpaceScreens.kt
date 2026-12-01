package com.familyhub.app.ui.platform

import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.platform.AuditLog
import com.familyhub.app.core.platform.ApprovalExecutionRules
import com.familyhub.app.core.platform.AutomationEngine
import com.familyhub.app.core.platform.AutomationStore
import com.familyhub.app.core.platform.Automations
import com.familyhub.app.core.platform.PermissionEngine
import com.familyhub.app.core.platform.PlannerFocusStore
import com.familyhub.app.core.platform.EmergencyStop
import com.familyhub.app.core.security.BrowserSessions
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.data.model.FamilyRole
import com.familyhub.app.family.Permissions
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.launch
import kotlinx.coroutines.isActive
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Personal-to-Family sharing. You choose sections (Finance, Health, Documents…) to share with the current family;
 * a copy of each of your "Only me" records in that section is kept in the family's shared list and updated when you
 * change it. A record you mark "Keep only me" is never shared. Turning a section off removes its copies.
 * Needs the 28 Nov rules (families/{f}/shared) to be published; until then sharing shows the server's refusal.
 */
object ShareSync {
    val COLLECTIONS = listOf("items", "events", "expenses", "tasks")

    fun sectionOf(collection: String, r: Rec): String? = Permissions.sectionOf(collection, r.str("type").ifBlank { null })

    fun sharedSections(shares: List<Rec>, familyId: String): Set<String> =
        shares.filter { it.str("familyId") == familyId && it["on"] == true }.map { it.str("section") }.toSet()

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences("fh_shares", Context.MODE_PRIVATE)

    /** Writes new or changed copies and removes ones no longer shared. Returns how many writes it made. */
    suspend fun sync(ctx: Context, env: AppEnv, shares: List<Rec>): Int {
        if (env.familyId.isBlank() || env.uid.isBlank()) return 0
        val on = sharedSections(shares, env.familyId)
        val p = prefs(ctx)
        val keep = HashSet<String>()
        var writes = 0
        for (c in COLLECTIONS) for (r in env.data[c].orEmpty()) {
            if (r[PRIVATE_FLAG] != true) continue
            val sec = sectionOf(c, r) ?: continue
            val id = r.str("id")
            val sid = env.uid + "_" + c + "_" + id
            if (sec !in on || r.bool("noShare") || r.bool("isDeleted")) continue
            keep.add(sid)
            val copy = HashMap<String, Any?>(r).apply {
                remove("id"); remove(PRIVATE_FLAG)
                put("ownerUid", env.uid); put("ownerName", env.profile.name); put("srcCollection", c); put("srcId", id); put("section", sec)
            }
            val hash = copy.toSortedMap().toString().hashCode().toString()
            val k = "h|" + env.familyId + "|" + sid
            if (p.getString(k, null) != hash) {
                try { env.repo.putShared(env.familyId, sid, copy); p.edit().putString(k, hash).apply(); writes++ }
                catch (e: Exception) { AuditLog.add(ctx, "Sharing", r.str("title"), "Not shared: ${e.message?.take(80)}"); return writes }
            }
        }
        // Remove copies that are no longer shared.
        val prefix = "h|" + env.familyId + "|"
        for (k in p.all.keys.filter { it.startsWith(prefix) }) {
            val sid = k.removePrefix(prefix)
            if (sid !in keep) {
                try { env.repo.deleteShared(env.familyId, sid); p.edit().remove(k).apply(); writes++ } catch (_: Exception) { }
            }
        }
        return writes
    }
}

/** Keeps sharing and automations up to date while the app is open. Placed once, above the screens. */
@Composable
fun PlatformBackground(env: AppEnv) {
    val ctx = LocalContext.current
    val shares by remember(env.uid) { env.repo.observePrivate(env.uid, "shares") }.collectAsState(initial = emptyList())
    var lastEvent by remember { mutableLongStateOf(0L) }
    LaunchedEffect(Unit) { com.familyhub.app.core.platform.EventBus.events.collect { if (it.source != "automation") lastEvent = it.at } }
    LaunchedEffect(env.data, shares, env.familyId, lastEvent) {
        if (shares.isNotEmpty()) runCatching { ShareSync.sync(ctx, env, shares) }
        runCatching { AutomationEngine.run(ctx, env.data, actorFor(env), familySpace(env)) }
    }
}

private val SECTION_NAMES = Permissions.SECTIONS.associate { it.key to it.label }

@Composable
fun SharingScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val shares by remember(env.uid) { env.repo.observePrivate(env.uid, "shares") }.collectAsState(initial = emptyList())
    val on = ShareSync.sharedSections(shares, env.familyId)
    var status by remember { mutableStateOf("") }
    val mine = remember(env.data) {
        ShareSync.COLLECTIONS.flatMap { c -> env.data[c].orEmpty().filter { it[PRIVATE_FLAG] == true && !it.bool("isDeleted") }.map { c to it } }
    }
    val bySection = mine.groupBy { (c, r) -> ShareSync.sectionOf(c, r) ?: "other" }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Personal sharing", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Text("Share sections of your Personal Space with ${env.family.name.ifBlank { "this family" }}. Nothing is shared until you turn a section on, and \"Keep only me\" on a record always wins. You can turn sharing off at any time; the copies are removed.",
                    style = MaterialTheme.typography.bodySmall)
            }
            if (status.isNotBlank()) item { Text(status, color = MaterialTheme.colorScheme.primary) }
            items(Permissions.SECTIONS.filter { it.key != "chat" }, key = { it.key }) { s ->
                val recs = bySection[s.key].orEmpty()
                var open by remember { mutableStateOf(false) }
                GlassCard {
                    Column(Modifier.padding(14.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(s.label, fontWeight = FontWeight.SemiBold)
                                Text("${recs.size} \"Only me\" record(s)" + if (s.key in on) " · shared" else "", style = MaterialTheme.typography.bodySmall)
                            }
                            Switch(s.key in on, { v ->
                                env.repo.putPrivate(env.uid, "shares", env.familyId + "_" + s.key,
                                    mapOf("familyId" to env.familyId, "section" to s.key, "on" to v, "updatedAt" to System.currentTimeMillis()))
                                AuditLog.add(ctx, "You", (if (v) "Shared " else "Stopped sharing ") + s.label + " with " + env.family.name, "Done")
                                status = if (v) "Sharing ${s.label}…" else "Removing shared ${s.label}…"
                            })
                        }
                        if (recs.isNotEmpty()) TextButton(onClick = { open = !open }) { Text(if (open) "Hide records" else "Choose records to keep only me") }
                        if (open) recs.forEach { (c, r) ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(r.str("title").ifBlank { r.str("activity").ifBlank { "(untitled)" } }, Modifier.weight(1f))
                                Text("Keep only me", style = MaterialTheme.typography.labelSmall)
                                Checkbox(r.bool("noShare"), { v -> env.scope.launch { runCatching { env.repo.setFieldScoped(env.familyId, env.uid, c, r, "noShare", v) } } })
                            }
                        }
                    }
                }
            }
            item { OutlinedButton(onClick = { env.navigate("shared_with_me") }, modifier = Modifier.fillMaxWidth()) { Text("What others shared with the family") } }
        }
    }
}

@Composable
fun SharedWithFamilyScreen(env: AppEnv) {
    val copies by key(env.uid, env.familyId) {
        remember(env.repo) { env.repo.observeSharedCopies(env.familyId, env.uid) }.collectAsState(initial = emptyList())
    }
    val others = copies.filter { !it.bool("isDeleted") && it.str("ownerUid") != env.uid }.groupBy { it.str("ownerUid") }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Shared by members", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (others.isEmpty()) item { Text("Nobody has shared personal records with this family yet.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            others.forEach { (_, list) ->
                item {
                    GlassCard { Column(Modifier.padding(14.dp)) {
                        Text(list.firstOrNull()?.str("ownerName").orEmpty().ifBlank { "Member" }, fontWeight = FontWeight.Bold)
                        list.groupBy { SECTION_NAMES[it.str("section")] ?: it.str("section") }.forEach { (sec, l) ->
                            Text(sec, style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 6.dp))
                            l.forEach { r -> Text("• " + r.str("title").ifBlank { r.str("activity").ifBlank { r.str("type") } }) }
                        }
                    } }
                }
            }
        }
    }
}

@Composable
fun ChildrenScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val adults = env.members.filter { !it.child && it.status == "ACTIVE" }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Children & guardians", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Text(if (env.isAdmin) "Mark a member as a child. Their purchases, payments, outside actions and changes outside Tasks, Chat and Health then wait for a guardian or an admin. A child can never approve, and nobody approves their own request."
                    else "Only family admins can change this.", style = MaterialTheme.typography.bodySmall)
            }
            items(env.members.filter { it.status == "ACTIVE" && it.uid != env.family.ownerUid }, key = { it.uid }) { m ->
                GlassCard { Column(Modifier.padding(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(m.name.ifBlank { "Member" }, Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
                        Text("Child", style = MaterialTheme.typography.labelMedium)
                        Switch(m.child, { v -> env.scope.launch {
                            try { env.repo.setMemberFields(env.familyId, m.uid, mapOf("child" to v)); AuditLog.add(ctx, "You", (if (v) "Marked ${m.name} as a child" else "${m.name} is no longer a child"), "Done") }
                            catch (e: Exception) { Toast.makeText(ctx, "Not saved: ${e.message}", Toast.LENGTH_LONG).show() }
                        } }, enabled = env.isAdmin)
                    }
                    if (m.child) {
                        Text("Guardians", style = MaterialTheme.typography.labelLarge)
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            adults.filter { it.uid != m.uid }.forEach { a ->
                                FilterChip(a.uid in m.guardians, {
                                    val g = if (a.uid in m.guardians) m.guardians - a.uid else m.guardians + a.uid
                                    env.scope.launch { runCatching { env.repo.setMemberFields(env.familyId, m.uid, mapOf("guardians" to g)) }
                                        .onFailure { Toast.makeText(ctx, "Not saved: ${it.message}", Toast.LENGTH_LONG).show() } }
                                }, label = { Text(a.name.ifBlank { "Member" }) }, enabled = env.isAdmin)
                            }
                        }
                    }
                } }
            }
        }
    }
}

/** Family requests: approve or decline others' (when allowed), see and cancel or run your own once approved. */
@Composable
fun FamilyApprovals(env: AppEnv) {
    val ctx = LocalContext.current
    val currentEnv by rememberUpdatedState(env)
    val activeView = remember(env.uid, env.familyId) { AtomicBoolean(true) }
    DisposableEffect(activeView) { onDispose { activeView.set(false) } }
    val viewCurrent = {
        activeView.get() && currentEnv.uid == env.uid && currentEnv.familyId == env.familyId &&
            currentEnv.members.any { it.uid == env.uid && it.status == "ACTIVE" }
    }
    val list by key(env.uid, env.familyId) {
        remember(env.repo) { env.repo.observeFamilyApprovals(env.familyId, env.uid) }.collectAsState(initial = emptyList())
    }
    val me = env.members.firstOrNull { it.uid == env.uid }
    val open = list.filter { it.str("status") == "pending" || (it.str("requesterUid") == env.uid && it.str("status") == "approved") }
        .sortedByDescending { (it["createdAt"] as? Number)?.toLong() ?: 0L }
    if (open.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Family requests", fontWeight = FontWeight.Bold)
        open.forEach { r ->
            val mine = r.str("requesterUid") == env.uid
            val requester = env.members.firstOrNull { it.uid == r.str("requesterUid") }
            val guardians = (r["guardians"] as? List<*>)?.filterIsInstance<String>()?.toSet().orEmpty()
            val can = requester?.status == "ACTIVE" && PermissionEngine.canApprove(env.uid, r.str("requesterUid"), env.isAdmin,
                guardians.intersect(requester.guardians.toSet()), me?.child == true || me?.role == FamilyRole.CHILD)
            GlassCard { Column(Modifier.padding(14.dp)) {
                Text(r.str("title"), fontWeight = FontWeight.SemiBold)
                Text((if (mine) "Your request" else "From " + r.str("requesterName")) + " · " + r.str("status") + if (r.str("detail").isNotBlank()) " · " + r.str("detail") else "",
                    style = MaterialTheme.typography.bodySmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                    if (!mine && can && r.str("status") == "pending") {
                        Button(onClick = { decide(ctx, env, r, "approved", viewCurrent) }) { Text("Approve") }
                        OutlinedButton(onClick = { decide(ctx, env, r, "declined", viewCurrent) }) { Text("Decline") }
                    }
                    if (mine && r.str("status") == "pending") OutlinedButton(onClick = { env.scope.launch { runCatching { env.repo.updateApproval(env.familyId, r.str("id"), mapOf("status" to "cancelled")) } } }) { Text("Cancel") }
                    if (mine && r.str("status") == "approved") Button(onClick = { runApproved(ctx, env, r, viewCurrent) }) { Text("Do it now") }
                }
            } }
        }
    }
}

private fun approvalSession(env: AppEnv): () -> Unit {
    val auth = com.google.firebase.auth.FirebaseAuth.getInstance()
    val approvalLease = env.approvalScope.lease()
    val session = ApprovalExecutionRules.Session(env.uid, auth.currentUser, { it.uid }, { auth.currentUser },
        BrowserSessions.status.value.generation, { BrowserSessions.status.value.generation }, { env.scope.isActive })
    return {
        approvalLease.requireCurrent()
        check(approvalLease.uid == env.uid && approvalLease.familyId == env.familyId) { "The selected family changed. Review this request again." }
        session.assertCurrent()
    }
}

private fun decide(ctx: Context, env: AppEnv, r: Rec, status: String, viewCurrent: () -> Boolean) {
    val session = approvalSession(env)
    env.scope.launch {
        val operation = currentCoroutineContext()
        fun checkScope() { operation.ensureActive(); session(); check(viewCurrent()) { "The family view changed. Review the request again." } }
        try {
            checkScope()
            env.repo.decideApproval(env.familyId, env.uid, r.str("id"), ApprovalExecutionRules.signature(r),
                status, env.profile.name, System.currentTimeMillis(), ::checkScope)
            checkScope()
            AuditLog.add(ctx, "You", (if (status == "approved") "Approved " else "Declined ") + r.str("title") + " for " + r.str("requesterName"), "Done")
        } catch (e: Exception) { if (runCatching { checkScope() }.isSuccess) Toast.makeText(ctx, "Not saved: ${e.message}", Toast.LENGTH_LONG).show() }
    }
}

private val approvedActionsInFlight = ConcurrentHashMap.newKeySet<String>()

/** Cloud outputs complete atomically. Local actions remember their exact run
 * before completing the request, so a lost response cannot append focus twice.
 * Unknown payloads stay approved and produce a visible error.
 */
private fun runApproved(ctx: Context, env: AppEnv, r: Rec, viewCurrent: () -> Boolean) {
    val approvalLease = env.approvalScope.lease()
    val session = approvalSession(env)
    fun checkScope() {
        approvalLease.requireCurrent()
        session()
        check(viewCurrent()) { "The family view changed. Review the request again." }
        check(!EmergencyStop.on.value) { "Paused by the emergency stop." }
    }
    val review = runCatching {
        checkScope()
        ApprovalExecutionRules.parse(r)
        Triple(r.str("id"), ApprovalExecutionRules.signature(r), ApprovalExecutionRules.localMarker(env.uid, env.familyId, r.str("id")))
    }.getOrElse { Toast.makeText(ctx, it.message ?: "This request cannot be executed.", Toast.LENGTH_LONG).show(); return }
    val (requestId, signature, marker) = review
    if (!approvedActionsInFlight.add(marker)) return
    val now = System.currentTimeMillis()
    env.scope.launch {
        try {
            val first = approvalLease.execute(
                assertContext = ::checkScope,
                preflight = { checkpoint ->
                    env.repo.executeApprovedAction(env.familyId, env.uid, requestId, signature, now, assertScope = checkpoint)
                },
                isCompleted = { it.completed },
                localEffectAndMarker = { result ->
                    val action = result.action
                    val prefs = ctx.applicationContext.getSharedPreferences("fh_planner", Context.MODE_PRIVATE)
                    synchronized(prefs) {
                        when (action.act) {
                            Automations.Act.NOTIFY -> ApprovalExecutionRules.completeLocal(signature,
                                savedSignature = { prefs.getString(marker, null) },
                                perform = {
                                    checkScope()
                                    check(AutomationEngine.notify(ctx, action.ruleName.ifBlank { "Approved request" }, action.title)) {
                                        "Notifications are disabled or could not be shown. The request remains approved."
                                    }
                                },
                                commitReceipt = { prefs.edit().putString(marker, signature).commit() },
                                // execute holds the lifecycle lock. Once notify succeeds, its initiating-owner
                                // receipt must survive a later auth/view change; the outer checkpoint then stops completion.
                                assertScope = approvalLease::requireCurrent)
                            Automations.Act.ADD_TO_PLANNER -> {
                                checkScope()
                                if (!ApprovalExecutionRules.requiresLocalRun(signature, prefs.getString(marker, null))) {
                                    // Preserve acknowledged or in-memory receipts from the previous account-scoped
                                    // planner writer. Recommit durability instead of appending the action again.
                                    check(prefs.edit().putString(marker, signature).commit()) {
                                        "The phone could not save this action's completion. The request remains approved."
                                    }
                                } else {
                                    val store = PlannerFocusStore(prefs)
                                    val focusLease = store.bind(env.uid, ApprovalExecutionRules.startOfDay(now))
                                        ?: error("The account session changed. Review this request again.")
                                    checkScope()
                                    check(store.appendOnce(focusLease, "• ${action.title}", marker, signature)) {
                                        "The phone could not save this action's completion. The request remains approved."
                                    }
                                }
                            }
                            else -> error("This local action is unsupported.")
                        }
                    }
                },
                completeLocal = { checkpoint ->
                    env.repo.executeApprovedAction(env.familyId, env.uid, requestId, signature, now, localCompleted = true, assertScope = checkpoint)
                }
            )
            checkScope()
            // Asking for a guardian already resolved the originating local
            // proposal. Do not let a request payload resolve an unrelated
            // phone-local entry with the same caller-supplied key.
            AuditLog.add(ctx, "Family approval", first.action.title, if (first.alreadyCompleted) "Already completed" else "Approved and done")
            Toast.makeText(ctx, if (first.alreadyCompleted) "Already completed" else "Done", Toast.LENGTH_SHORT).show()
        } catch (error: Exception) {
            if (runCatching { checkScope() }.isSuccess) Toast.makeText(ctx, "Not completed: ${error.message}", Toast.LENGTH_LONG).show()
        } finally {
            approvedActionsInFlight.remove(marker)
        }
    }.invokeOnCompletion { approvedActionsInFlight.remove(marker) }
}

/** Sends a child's request to their guardians. */
fun askGuardian(ctx: Context, env: AppEnv, title: String, detail: String, kind: String, payload: Map<String, Any?>) {
    val me = env.members.firstOrNull { it.uid == env.uid }
    val session = approvalSession(env)
    env.scope.launch {
        val operation = currentCoroutineContext()
        fun checkScope() { operation.ensureActive(); session() }
        try {
            checkScope()
            env.repo.addApproval(env.familyId, mapOf("requesterUid" to env.uid, "requesterName" to env.profile.name, "title" to title, "detail" to detail,
                "kind" to kind, "payload" to payload, "status" to "pending", "createdAt" to System.currentTimeMillis(), "guardians" to me?.guardians.orEmpty()))
            checkScope()
            Toast.makeText(ctx, "Sent to your parent or guardian", Toast.LENGTH_LONG).show()
            AuditLog.add(ctx, "You", "Asked a guardian: $title", "Waiting")
        } catch (e: Exception) { if (runCatching { checkScope() }.isSuccess) Toast.makeText(ctx, "Could not send: ${e.message}", Toast.LENGTH_LONG).show() }
    }
}
