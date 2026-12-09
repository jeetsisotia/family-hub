package com.familyhub.app.ui.money

import com.familyhub.app.money.FinanceMonth
import com.familyhub.app.money.SmsInbox
import com.familyhub.app.money.SmsOriginals
import com.familyhub.app.money.SmsText
import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.AccentCard
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.security.AccountScope
import com.familyhub.app.money.GmailAuthException
import com.familyhub.app.money.GmailReader
import com.familyhub.app.money.AlertParser
import com.familyhub.app.money.CalendarReader
import com.familyhub.app.money.ParsedAlert
import com.familyhub.app.money.ParsedTxn
import com.familyhub.app.money.PhoneEvent
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.StatementImport
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.*
import com.familyhub.app.ui.modules.DAY_MS
import com.familyhub.app.ui.modules.PAYMENT_METHODS
import com.familyhub.app.ui.modules.financeCategories
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val PREFS = "family_hub_import"
private const val KEY_IGNORED = "ignored"

private fun Context.findActivity(): Activity? {
    var c: Context? = this
    while (c is ContextWrapper) {
        if (c is Activity) return c
        c = c.baseContext
    }
    return null
}

private fun ignoredKeys(ctx: Context, uid: String): Set<String> = AccountScope.key(uid)?.let { owner ->
    ctx.getSharedPreferences("${PREFS}_$owner", Context.MODE_PRIVATE).getStringSet(KEY_IGNORED, emptySet()).orEmpty()
}.orEmpty()

private fun addIgnored(ctx: Context, uid: String, keys: Collection<String>) {
    val owner = AccountScope.key(uid) ?: return
    val p = ctx.getSharedPreferences("${PREFS}_$owner", Context.MODE_PRIVATE)
    val all = (p.getStringSet(KEY_IGNORED, emptySet()).orEmpty() + keys).toList().takeLast(3000).toSet()
    p.edit().putStringSet(KEY_IGNORED, all).apply()
}

/** Text shared to Family Hub from another app (Share → Family Hub), waiting for this screen to open. */
object SharedText {
    val pending = kotlinx.coroutines.flow.MutableStateFlow<String?>(null)
}

/**
 * Finds bank and card transactions in SMS or Gmail and adds the ones you pick to Finance.
 * Nothing is added until you tap Add. Already-added transactions are recognised and skipped.
 */
@Composable
fun ImportScreen(env: AppEnv, demoTexts: List<String>? = null) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val expenses = env.data["expenses"].orEmpty()
    val cards = env.data["items"].orEmpty().filter { it.str("type") == "card" }
    val known = remember(env.data) {
        (expenses + env.data["items"].orEmpty() + env.data["events"].orEmpty()).mapNotNull { it["sourceKey"] as? String }.toSet()
    }
    // Cards and accounts already saved are recognised by their last four digits.
    val knownLast4 = remember(env.data) {
        env.data["items"].orEmpty().filter { it["isDeleted"] != true && it.str("type") in setOf("card", "account", "debit_card") }.map { it.str("last4") }.filter { it.isNotBlank() }.toSet()
    }

    var visibility by rememberSaveable { mutableStateOf("Only me") }
    var days by rememberSaveable { mutableStateOf(30) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var found by remember { mutableStateOf<List<ParsedTxn>>(emptyList()) }
    var ignored by remember(env.uid) { mutableStateOf(ignoredKeys(context, env.uid)) }
    val selected = remember { mutableStateMapOf<String, Boolean>() }
    val category = remember { mutableStateMapOf<String, String>() }
    var expanded by remember { mutableStateOf<String?>(null) }
    var gmailToken by remember(env.uid) { mutableStateOf<GmailReader.Access?>(null) }
    var gmailConsentLease by remember(env.uid) { mutableStateOf<AiSession.Lease?>(null) }
    var showPaste by remember { mutableStateOf(false) }
    var pasted by remember { mutableStateOf("") }
    var alerts by remember { mutableStateOf<List<ParsedAlert>>(emptyList()) }
    var events by remember { mutableStateOf<List<PhoneEvent>>(emptyList()) }
    val alertSel = remember { mutableStateMapOf<String, Boolean>() }
    val alertEdit = remember { mutableStateMapOf<String, AlertEdit>() }
    val eventSel = remember { mutableStateMapOf<String, Boolean>() }
    var section by rememberSaveable { mutableStateOf("Bills & renewals") }
    var scanningAll by remember { mutableStateOf(false) }
    val freshAlerts = alerts.filter { a ->
        a.key !in known && a.key !in ignored && !((a.kind == "card" || a.kind == "account" || a.kind == "debit_card") && a.last4 in knownLast4)
    }
    val freshEvents = events.filter { it.key !in known && it.key !in ignored }

    fun acceptAlerts(list: List<ParsedAlert>, source: String) {
        alerts = (alerts.filter { it.source != source } + list).distinctBy { it.key }
            .sortedWith(compareBy<ParsedAlert> { listOf("card_due", "bill_due", "policy", "subscription", "action", "card", "debit_card", "account").indexOf(it.kind) }
                .thenBy { it.dueMillis ?: Long.MAX_VALUE })
        for (a in list) {
            // Cards and accounts are never added on a guess: you confirm what each number is (like CRED's card check).
            if (alertSel[a.key] == null) alertSel[a.key] = a.kind !in setOf("card", "account", "debit_card") &&
                (a.kind != "action" || (a.dueMillis ?: 0L) >= System.currentTimeMillis() - DAY_MS)
            if (alertEdit[a.key] == null) alertEdit[a.key] = defaultEdit(a)
        }
    }

    val fresh = found.filter { it.key !in known && it.key !in ignored }
    val alreadyAdded = found.count { it.key in known }
    // Possible duplicates: already in Finance (typed in, or from the other source), or found twice in this scan.
    val dupOf = remember { mutableStateMapOf<String, String>() }

    fun reviewTransactions(merged: List<ParsedTxn>, personal: Boolean) {
        val existing = expenses.filter { Ledger.live(it) && Ledger.isPersonal(it) == personal }
        val items = env.data["items"].orEmpty().filter { Ledger.isPersonal(it) == personal }
        val earlier = ArrayList<Pair<ParsedTxn, Map<String, Any?>>>()
        for (t in merged.sortedBy { if (it.source == "SMS") 0 else 1 }) {
            val cand = StatementImport.candidate(t)
            val hit = existing.firstOrNull { com.familyhub.app.money.Ledger.sameTransaction(cand, it) }
            val twin = earlier.firstOrNull { com.familyhub.app.money.Ledger.sameTransaction(cand, it.second) }
            when {
                hit != null -> dupOf[t.key] = "Already in Finance: " + hit.str("title").ifBlank { "an entry" }
                twin != null -> dupOf[t.key] = "Same payment as the ${twin.first.source} alert"
                else -> dupOf.remove(t.key)
            }
            if (hit == null && twin == null) earlier.add(t to cand)
        }
        for (t in merged) {
            // Unsure readings and likely duplicates start unticked; card payments and transfers are added as money moved.
            if (selected[t.key] == null) selected[t.key] = t.confidence != "LOW" && dupOf[t.key] == null
            if (category[t.key] == null) category[t.key] =
                com.familyhub.app.money.MerchantRules.categoryFor(t.merchant, items) ?: t.category
        }
    }

    fun accept(list: List<ParsedTxn>, source: String) {
        val merged = (found.filter { it.source != source } + list).distinctBy { it.key }.sortedByDescending { it.dateMillis }
        found = merged
        reviewTransactions(merged, visibility == "Only me")
        val newCount = list.count { it.key !in known && it.key !in ignored }
        message = when {
            list.isEmpty() -> "No bank transactions found in the last $days days."
            newCount == 0 -> "Everything found is already in Finance."
            else -> "${com.familyhub.app.ui.common.plural(newCount, "new transaction")} found. Check them and tap Add."
        }
    }

    /** Bank SMS the person shared from their Messages app or pasted (the app cannot read the SMS inbox). */
    fun readSharedText(text: String) {
        val r = com.familyhub.app.money.SmsText.parse(text, System.currentTimeMillis())
        accept(r.txns, "SMS")
        acceptAlerts(r.alerts, "SMS")
        message = when {
            r.txns.isEmpty() && r.alerts.isEmpty() -> "No bank transactions or bills found in that text."
            else -> (message ?: "") + (if (r.alerts.isNotEmpty()) " Also found " + com.familyhub.app.ui.common.plural(r.alerts.size, "bill, renewal or account", "bills, renewals or accounts") + "." else "")
        } + if (r.unread > 0) " ${com.familyhub.app.ui.common.plural(r.unread, "message")} could not be read." else ""
    }

    // Text shared to Family Hub (Messages → Share → Family Hub) opens here.
    val shared by SharedText.pending.collectAsState()
    LaunchedEffect(shared) {
        val t = shared ?: return@LaunchedEffect
        SharedText.pending.value = null
        readSharedText(t)
    }

    // Sample messages for the automatic emulator test (the emulator has no bank SMS).
    LaunchedEffect(demoTexts) {
        if (demoTexts != null) {
            val now = System.currentTimeMillis()
            val txns = demoTexts.mapIndexedNotNull { i, t ->
                com.familyhub.app.money.TxnParser.parse(t, "VM-HDFCBK", now - i * 3_600_000L, "SMS")
            }
            accept(txns, "SMS")
            acceptAlerts(demoTexts.mapIndexedNotNull { i, t ->
                if (com.familyhub.app.money.TxnParser.parse(t, "VM-HDFCBK", now, "SMS") != null) null
                else AlertParser.parse(t, "VM-HDFCBK", now - i * 3_600_000L, "SMS", "demo$i")
            } + AlertParser.accounts(txns), "SMS")
        }
    }

    fun scanGmail(token: GmailReader.Access) {
        if (AiSession.leaseFor(env.uid) != token.lease) return
        val scanDays = days
        busy = true
        message = null
        scope.launch {
            try {
                val mailTxns = GmailReader.fetch(token, scanDays, if (scanDays > 90) 300 else 120)
                GmailReader.requireActive(token.lease)
                accept(mailTxns, "Email")
                val mailAlerts = GmailReader.fetchAlerts(token, scanDays, if (scanDays > 90) 300 else 150)
                GmailReader.requireActive(token.lease)
                acceptAlerts(mailAlerts + AlertParser.accounts(mailTxns), "Email")
                // Statement PDFs attached to emails (card bills like CRED reads them): opened with your saved passwords.
                val pdfs = try { GmailReader.fetchStatementPdfs(token, scanDays) }
                    catch (e: CancellationException) { throw e }
                    catch (e: Exception) { emptyList() }
                GmailReader.requireActive(token.lease)
                val pw = com.familyhub.app.money.PdfText.passwords(context, token.lease.uid)
                var locked = 0
                val pdfAlerts = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                    pdfs.mapNotNull { p ->
                        GmailReader.requireActive(token.lease)
                        when (val r = com.familyhub.app.money.PdfText.read(context, p.bytes, pw)) {
                            is com.familyhub.app.money.PdfText.Result.Ok -> AlertParser.parse(p.subject + ". " + r.text.take(6000), p.sender, p.receivedMillis, "Email", "pdf" + p.messageId)
                            is com.familyhub.app.money.PdfText.Result.Locked -> { locked++; null }
                            else -> null
                        }
                    }
                }
                GmailReader.requireActive(token.lease)
                if (pdfAlerts.isNotEmpty()) acceptAlerts(pdfAlerts, "Email")
                if (locked > 0) message = "$locked statement PDF${if (locked > 1) "s are" else " is"} locked. Add the password under Statement PDF passwords, then scan again."
                GmailReader.enableBackground(context, token)
            } catch (e: CancellationException) {
                throw e
            } catch (e: GmailAuthException) {
                GmailReader.requireActive(token.lease)
                gmailToken = null
                message = e.message
            } catch (e: Exception) {
                GmailReader.requireActive(token.lease)
                message = "Could not read Gmail: ${e.message ?: "please try again"}"
            } finally {
                if (AiSession.leaseFor(env.uid) == token.lease) busy = false
            }
        }
    }

    val consent = rememberLauncherForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { res ->
        val lease = gmailConsentLease ?: return@rememberLauncherForActivityResult
        gmailConsentLease = null
        if (AiSession.leaseFor(env.uid) != lease) return@rememberLauncherForActivityResult
        val token = try {
            if (res.resultCode == Activity.RESULT_OK) GmailReader.tokenFromConsent(context, res.data, lease) else null
        } catch (e: CancellationException) {
            return@rememberLauncherForActivityResult
        }
        if (token != null) {
            gmailToken = token
            scanGmail(token)
        } else {
            busy = false
            message = "Gmail access was not given."
        }
    }

    fun connectGmail() {
        val activity = context.findActivity() ?: return
        val lease = AiSession.leaseFor(env.uid) ?: return
        busy = true
        message = null
        scope.launch {
            try {
                when (val a = GmailReader.authorize(activity, lease)) {
                    is GmailReader.Auth.Token -> {
                        gmailToken = a.token
                        scanGmail(a.token)
                    }
                    is GmailReader.Auth.NeedsConsent -> {
                        val pi = a.result.pendingIntent
                        if (pi != null) {
                            gmailConsentLease = lease
                            consent.launch(IntentSenderRequest.Builder(pi.intentSender).build())
                        }
                        else {
                            busy = false
                            message = "Google did not offer the Gmail permission screen."
                        }
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                GmailReader.requireActive(lease)
                busy = false
                message = "Could not connect Gmail: ${e.message ?: "please try again"}"
            }
        }
    }

    fun scanConnectedGmail() {
        val lease = AiSession.leaseFor(env.uid) ?: return
        val token = gmailToken?.takeIf { it.lease == lease }
        if (token != null) scanGmail(token) else scope.launch {
            GmailReader.silentToken(context, lease)?.let { access ->
                GmailReader.requireActive(lease)
                gmailToken = access
                scanGmail(access)
            }
        }
    }

    fun scanCalendar() {
        scope.launch {
            val now = System.currentTimeMillis()
            events = withContext(Dispatchers.IO) { CalendarReader.read(context, now - DAY_MS, now + 180 * DAY_MS) }
            events.forEach { if (eventSel[it.key] == null) eventSel[it.key] = true }
            if (events.isEmpty()) message = "No upcoming events in this phone's calendars."
        }
    }

    val calendarPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) scanCalendar() else message = "Calendar access was not given."
    }

    // Bank SMS on this phone (the "with SMS reading" edition, opt-in): bank senders only, never OTPs, all on the phone.
    var smsOriginals by remember(env.uid) { mutableStateOf<Map<String, SmsText.InboxSms>>(emptyMap()) }
    var smsSourceAccess by remember(env.uid) { mutableStateOf<SmsInbox.Access?>(null) }
    var smsOn by remember(env.uid) { mutableStateOf(SmsInbox.access(context, env.uid) != null) }
    val smsOtherAccount = SmsInbox.linkedElsewhere(context, env.uid)
    var pendingSmsPermission by remember(env.uid) { mutableStateOf<AiSession.Lease?>(null) }
    fun scanSms() {
        val access = SmsInbox.access(context, env.uid) ?: return
        busy = true
        scope.launch {
            try {
                val since = System.currentTimeMillis() - days.toLong().coerceAtMost(3650L) * 86_400_000L
                val r = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                    com.familyhub.app.money.SmsText.parseInbox(SmsInbox.read(context, access, since))
                }
                if (!SmsInbox.isCurrent(context, access)) return@launch
                smsOriginals = r.originals
                smsSourceAccess = access
                accept(r.txns, "SMS")
                acceptAlerts(r.alerts, "SMS")
                SmsInbox.markRead(context, access, System.currentTimeMillis())
                if (r.txns.isEmpty() && r.alerts.isEmpty()) message = "No new bank SMS found in the last ${if (days >= 3650) "years" else "$days days"}."
            } finally {
                busy = false
            }
        }
    }
    val smsPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        val lease = pendingSmsPermission
        pendingSmsPermission = null
        if (!ok) message = "SMS access wasn't allowed."
        else if (lease != null && SmsInbox.setEnabled(context, lease, true)) {
            smsOn = true
            scanSms()
        }
    }

    // One tap: SMS, the phone's calendars (Google calendars synced from Gmail included) and Gmail if connected.
    val allPermissions = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { res ->
        if (CalendarReader.canRead(context)) scanCalendar()
        scanConnectedGmail()
    }

    fun scanEverything() {
        scanningAll = true
        if (smsOn && com.familyhub.app.money.SmsInbox.allowed(context)) scanSms()
        section = "Bills & renewals"
        val need = listOf(Manifest.permission.READ_CALENDAR)
            .filter { context.checkSelfPermission(it) != android.content.pm.PackageManager.PERMISSION_GRANTED }
        if (need.isNotEmpty()) allPermissions.launch(need.toTypedArray())
        else {
            scanCalendar()
            scanConnectedGmail()
        }
    }

    fun addAlerts() {
        val chosen = freshAlerts.filter { alertSel[it.key] == true }
        val chosenEvents = freshEvents.filter { eventSel[it.key] == true }
        if (chosen.isEmpty() && chosenEvents.isEmpty()) return
        busy = true
        scope.launch {
            var ok = 0
            for (a in chosen) {
                try {
                    saveFoundAlert(env, a, alertEdit[a.key] ?: defaultEdit(a), visibility == "Family", cards, alerts)
                    ok++
                } catch (e: Exception) {
                    // keep going
                }
            }
            for (ev in chosenEvents) {
                try {
                    saveFoundEvent(env, ev, ev.title, visibility == "Family")
                    ok++
                } catch (e: Exception) {
                }
            }
            busy = false
            Toast.makeText(context, "${com.familyhub.app.ui.common.plural(ok, "item")} added", Toast.LENGTH_SHORT).show()
            message = "$ok added. Bills show in Finance and Due soon; renewals and policies in Reminders; events in Calendar."
        }
    }

    fun addSelected() {
        val chosen = fresh.filter { selected[it.key] == true }
        if (chosen.isEmpty()) return
        busy = true
        scope.launch {
            var ok = 0
            var linked = 0
            var review = 0
            var failed = 0
            var originalsUnavailable = 0
            val personal = visibility == "Only me"
            val history = env.data["expenses"].orEmpty()
            val allItems = env.data["items"].orEmpty()
            val items = allItems.filter { Ledger.isPersonal(it) == personal }
            for (t in chosen) {
                val data = StatementImport.entryFor(t, items, (category[t.key] ?: t.category).ifBlank { "Other" })
                data["sourceKey"] = t.key
                data["memberUid"] = env.uid
                data["memberName"] = env.profile.name
                data["createdAt"] = System.currentTimeMillis()
                try {
                    val result = env.repo.importExpense(env.familyId, env.uid, data, personal, items, history)
                    when (result) {
                        com.familyhub.app.data.remote.RecordRepository.ImportResult.SAVED -> ok++
                        com.familyhub.app.data.remote.RecordRepository.ImportResult.LINKED -> { ok++; linked++ }
                        com.familyhub.app.data.remote.RecordRepository.ImportResult.ALREADY_SAVED -> Unit
                        com.familyhub.app.data.remote.RecordRepository.ImportResult.NEEDS_REVIEW -> review++
                    }
                    val original = smsOriginals[t.key]
                    val grant = smsSourceAccess
                    if (original != null && grant != null && result != com.familyhub.app.data.remote.RecordRepository.ImportResult.NEEDS_REVIEW) {
                        val retained = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                            SmsOriginals.retain(context, grant, env.familyId, personal, t.key, original)
                        }
                        if (!retained) originalsUnavailable++
                    }
                } catch (e: Exception) {
                    failed++
                }
            }
            // Remember the latest balance each account's alerts reported, for matching the balance later.
            for ((rec, fields) in StatementImport.balanceUpdates(chosen, items)) {
                try { env.repo.setFieldsScoped(env.familyId, env.uid, "items", rec, fields) } catch (e: Exception) { }
            }
            busy = false
            Toast.makeText(context, "${com.familyhub.app.ui.common.plural(ok, "transaction")} added to Finance", Toast.LENGTH_SHORT).show()
            message = "$ok added · $linked renewals linked" + (if (review > 0) " · $review already have a renewal to review" else "") +
                (if (failed > 0) " · $failed could not be saved" else "") +
                (if (originalsUnavailable > 0) " · $originalsUnavailable original messages could not be kept on this device" else "")
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Import bank alerts", onBack = env.onBack, compact = true)
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            // The result of a scan, share or paste comes first, so it is seen without scrolling.
            if (busy) item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()) }
            message?.let { m -> item { Text(m, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium) } }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            "SARAH AI finds the amounts and places in bank and card alerts and lets you choose which to add. " +
                                (if (com.familyhub.app.BuildConfig.SMS_READER) "Turn on Read bank SMS below to read them from this phone, or "
                                else "This edition doesn't read your SMS inbox: ") + "share bank SMS from your Messages app (select them → Share → SARAH AI) " +
                                "or paste them. Gmail alerts can be scanned after you connect Gmail.",
                            style = MaterialTheme.typography.bodyMedium
                        )
                        Text("Look back", style = MaterialTheme.typography.labelLarge)
                        ChoiceChips(
                            listOf("30 days", "90 days", "1 year", "All"),
                            when (days) { 30 -> "30 days"; 90 -> "90 days"; 365 -> "1 year"; else -> "All" },
                            { days = when (it) { "90 days" -> 90; "1 year" -> 365; "All" -> 1825; else -> 30 } }
                        )
                        Text("Save new entries for", style = MaterialTheme.typography.labelLarge)
                        ChoiceChips(listOf("Only me", "Family"), visibility, {
                            val next = it.ifBlank { "Only me" }
                            if (next != visibility) {
                                visibility = next
                                selected.clear()
                                category.clear()
                                dupOf.clear()
                                reviewTransactions(found, next == "Only me")
                            }
                        })
                    }
                }
            }
            item {
                Button(onClick = { scanEverything() }, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Outlined.TravelExplore, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Scan Gmail and calendar")
                }
            }
            item {
                GlassCard {
                    Column(Modifier.padding(14.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text("Read bank SMS on this phone", fontWeight = FontWeight.SemiBold)
                                Text(
                                    if (!com.familyhub.app.BuildConfig.SMS_READER) "Needs the \"with SMS reading\" edition of the app (FamilyHub-…-sms.apk from the same release). This edition uses Share or Paste instead."
                                    else "Like Axio: adds transactions, card bills and accounts from bank SMS. Only bank and card messages are read, on this phone; OTPs are skipped; nothing is uploaded.",
                                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Switch(smsOn && SmsInbox.allowed(context), enabled = com.familyhub.app.BuildConfig.SMS_READER && !busy && !smsOtherAccount, onCheckedChange = { on ->
                                val lease = AiSession.leaseFor(env.uid) ?: return@Switch
                                if (on && !SmsInbox.allowed(context)) {
                                    pendingSmsPermission = lease
                                    smsPermission.launch(Manifest.permission.READ_SMS)
                                } else if (SmsInbox.setEnabled(context, lease, on)) {
                                    smsOn = on
                                    if (on) scanSms() else {
                                        smsOriginals = emptyMap()
                                        smsSourceAccess = null
                                    }
                                }
                            })
                        }
                        if (smsOtherAccount) Text("Bank SMS reading is linked to a different SARAH account on this phone.", style = MaterialTheme.typography.bodySmall)
                        if (com.familyhub.app.BuildConfig.SMS_READER && smsOn && com.familyhub.app.money.SmsInbox.allowed(context)) {
                            TextButton(onClick = { scanSms() }, enabled = !busy) { Text("Read bank SMS now") }
                        }
                        if (com.familyhub.app.BuildConfig.SMS_READER && !com.familyhub.app.money.SmsInbox.allowed(context)) {
                            Text("If Android says the setting is restricted: open App info → ⋮ (top right) → Allow restricted settings, then turn this on again.",
                                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            TextButton(onClick = {
                                runCatching { context.startActivity(android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                    android.net.Uri.parse("package:" + context.packageName)).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) }
                            }) { Text("Open App info") }
                        }
                    }
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilledTonalButton(
                        onClick = {
                            if (CalendarReader.canRead(context)) scanCalendar() else calendarPermission.launch(Manifest.permission.READ_CALENDAR)
                        },
                        enabled = !busy,
                        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 8.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Calendar", maxLines = 1, softWrap = false)
                    }
                    FilledTonalButton(
                        onClick = { showPaste = !showPaste },
                        enabled = !busy,
                        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 8.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Paste SMS", maxLines = 1, softWrap = false)
                    }
                    FilledTonalButton(
                        onClick = { val t = gmailToken; if (t != null) scanGmail(t) else connectGmail() },
                        enabled = !busy,
                        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 8.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(if (gmailToken == null) "Gmail" else "Gmail ✓", maxLines = 1, softWrap = false)
                    }
                }
            }
            // Recheck: a saved card or account that your bank's own messages call something else (like Accuracy check,
            // but with the messages as evidence). One tap changes it; a copy of an account that already exists goes to
            // Recently deleted.
            val saved = env.data["items"].orEmpty().filter { it["isDeleted"] != true && it.str("type") in setOf("card", "account", "debit_card") }
            val mismatches = alerts.filter { it.kind in setOf("card", "account", "debit_card") && it.last4.length == 4 }.flatMap { a ->
                saved.filter { it.str("last4") == a.last4 && it.str("type") != a.kind }.map { it to a }
            }.distinctBy { it.first.str("id") }
            if (mismatches.isNotEmpty()) item {
                val scopeM = rememberCoroutineScope()
                fun word(k: String) = when (k) { "card" -> "credit card"; "debit_card" -> "debit card"; else -> "bank account" }
                com.familyhub.app.core.theme.GlassCard {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Check these cards and accounts", fontWeight = FontWeight.SemiBold)
                        mismatches.forEach { (item, a) ->
                            val n = a.amount?.toInt() ?: 1
                            Text("${item.str("title")} is saved as a ${word(item.str("type"))}, but ${if (n == 1) "your bank's message calls" else "$n of your bank's messages call"} ••${a.last4} a ${word(a.kind)}.",
                                style = MaterialTheme.typography.bodySmall)
                            OutlinedButton(onClick = {
                                val dup = saved.any { it.str("id") != item.str("id") && it.str("last4") == a.last4 && it.str("type") == a.kind }
                                scopeM.launch {
                                    runCatching {
                                        env.repo.setFieldsScoped(env.familyId, env.uid, "items", item,
                                            if (dup) mapOf("isDeleted" to true, "deletedAt" to System.currentTimeMillis())
                                            else mapOf("type" to a.kind, "title" to a.title, "bank" to a.bank.ifBlank { item.str("bank") }, "updatedAt" to System.currentTimeMillis()))
                                    }
                                    message = if (dup) "Removed the extra ${item.str("title")} (it's in Recently deleted)." else "${item.str("title")} is now a ${word(a.kind)}."
                                }
                            }) { Text(if (saved.any { it.str("id") != item.str("id") && it.str("last4") == a.last4 && it.str("type") == a.kind }) "Remove this copy" else "Make it a ${word(a.kind)}") }
                        }
                    }
                }
            }
            item {
                var pwText by remember { mutableStateOf(com.familyhub.app.money.PdfText.passwords(context, env.uid).joinToString("\n")) }
                var show by remember { mutableStateOf(false) }
                TextButton(onClick = { show = !show }) { Text(if (show) "Hide statement PDF passwords" else "Statement PDF passwords (for locked card bills)") }
                if (show) Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Banks lock statement PDFs, usually with the first 4 letters of your name and your birth date (DDMM), or your date of birth. " +
                        "Put one password per line. They stay encrypted on this phone and are only used to open your statements.", style = MaterialTheme.typography.bodySmall)
                    OutlinedTextField(pwText, { pwText = it }, Modifier.fillMaxWidth(), minLines = 2,
                        visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation())
                    Button(onClick = { com.familyhub.app.money.PdfText.savePasswords(context, env.uid, pwText.lines()); message = "Saved. Scan Gmail again to read locked statements." }) { Text("Save") }
                }
            }
            item {
                OutlinedButton(onClick = { env.navigate("statement_import") }, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Outlined.UploadFile, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Import a bank statement or Axio export (CSV / Excel)", maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (showPaste) {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Paste bank SMS", fontWeight = FontWeight.SemiBold)
                            Text(
                                "Copy one or more bank or card messages and paste them here (leave a blank line between messages). " +
                                    "Or, in your Messages app, select them and tap Share → SARAH AI.",
                                style = MaterialTheme.typography.bodySmall
                            )
                            com.familyhub.app.core.theme.GlassInputField(
                                value = pasted, onValueChange = { pasted = it.take(com.familyhub.app.money.SmsText.MAX_CHARS) },
                                placeholder = { Text("Paste messages here") }, maxLines = 8, modifier = Modifier.fillMaxWidth()
                            )
                            Button(enabled = pasted.isNotBlank() && !busy, onClick = { readSharedText(pasted); pasted = ""; showPaste = false }) {
                                Text("Find transactions")
                            }
                        }
                    }
                }
            }
            if (gmailToken == null) {
                item {
                    Text(
                        "Gmail: Google will show a warning that this app is not verified, because SARAH AI is a private family app. " +
                            "Tap Advanced, then Go to SARAH AI, to allow read-only access. Only alert emails are read.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f)
                    )
                }
            }

            if (freshAlerts.isNotEmpty() || freshEvents.isNotEmpty() || fresh.isNotEmpty()) {
                item {
                    val bills = freshAlerts.count { it.kind !in setOf("card", "account") }
                    val accts = freshAlerts.count { it.kind in setOf("card", "account", "debit_card") }
                    ChoiceChips(
                        listOf("Bills & renewals ($bills)", "Transactions (${fresh.size})", "Cards & accounts ($accts)", "Calendar (${freshEvents.size})"),
                        listOf("Bills & renewals ($bills)", "Transactions (${fresh.size})", "Cards & accounts ($accts)", "Calendar (${freshEvents.size})")
                            .firstOrNull { it.startsWith(section) }.orEmpty(),
                        { c -> section = c.substringBefore(" (") }
                    )
                }
            }
            if (section != "Transactions") {
                val shownAlerts = when (section) {
                    "Cards & accounts" -> freshAlerts.filter { it.kind in setOf("card", "account", "debit_card") }
                    "Calendar" -> emptyList()
                    else -> freshAlerts.filter { it.kind !in setOf("card", "account") }
                }
                val shownEvents = if (section == "Calendar") freshEvents else emptyList()
                if (shownAlerts.isNotEmpty() || shownEvents.isNotEmpty()) {
                    item {
                        val n = shownAlerts.count { alertSel[it.key] == true } + shownEvents.count { eventSel[it.key] == true }
                        AccentCard(modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(16.dp)) {
                                Text(
                                    "$n selected • tap any item to change its name, amount or date",
                                    color = Color.White, fontWeight = FontWeight.SemiBold
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                                    Button(
                                        onClick = { addAlerts() },
                                        enabled = !busy && n > 0,
                                        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color(0xFF0062E0))
                                    ) { Text("Add $n") }
                                    TextButton(onClick = {
                                        val skip = shownAlerts.filter { alertSel[it.key] != true }.map { it.key } +
                                            shownEvents.filter { eventSel[it.key] != true }.map { it.key }
                                        addIgnored(context, env.uid, skip)
                                        ignored = ignoredKeys(context, env.uid)
                                    }) { Text("Hide unticked", color = Color.White) }
                                }
                            }
                        }
                    }
                    items(shownAlerts, key = { "a-" + it.key }) { a ->
                        FoundAlertRow(
                            a = a,
                            edit = alertEdit[a.key] ?: defaultEdit(a),
                            checked = alertSel[a.key] == true,
                            onCheck = { alertSel[a.key] = it },
                            onEdit = { alertEdit[a.key] = it }
                        )
                    }
                    items(shownEvents, key = { "e-" + it.key }) { ev ->
                        FoundEventRow(ev, eventSel[ev.key] == true) { eventSel[ev.key] = it }
                    }
                } else if (scanningAll || alerts.isNotEmpty() || events.isNotEmpty()) {
                    item {
                        Text(
                            when (section) {
                                "Calendar" -> "No new calendar events. Tap Calendar to read this phone's calendars, including Google calendars synced from Gmail."
                                "Cards & accounts" -> "No new cards or accounts found."
                                else -> "No new bills, renewals, policies or actions found."
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f)
                        )
                    }
                }
            }
            if (section == "Transactions" && fresh.isNotEmpty()) {
                item {
                    val n = fresh.count { selected[it.key] == true }
                    val total = fresh.filter { selected[it.key] == true && !it.isCredit }.sumOf { it.amount }
                    AccentCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Text("$n selected • ${inr(total)} spent", color = Color.White, fontWeight = FontWeight.SemiBold)
                            if (alreadyAdded > 0) {
                                Text("$alreadyAdded already in Finance (hidden)", color = Color.White.copy(alpha = 0.85f),
                                    style = MaterialTheme.typography.labelSmall)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                                Button(
                                    onClick = { addSelected() },
                                    enabled = !busy && n > 0,
                                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color(0xFF0062E0))
                                ) { Text("Add $n to Finance") }
                                TextButton(onClick = {
                                    val skip = fresh.filter { selected[it.key] != true }.map { it.key }
                                    addIgnored(context, env.uid, skip)
                                    ignored = ignoredKeys(context, env.uid)
                                }) { Text("Hide unticked", color = Color.White) }
                            }
                        }
                    }
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(onClick = { fresh.forEach { selected[it.key] = true } }) { Text("Tick all") }
                        TextButton(onClick = { fresh.forEach { selected[it.key] = false } }) { Text("Untick all") }
                    }
                }
            }
            if (section == "Transactions") items(fresh, key = { it.key }) { t ->
                val isOpen = expanded == t.key
                GlassCard(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(18.dp),
                    onClick = { expanded = if (isOpen) null else t.key }
                ) {
                    Column(modifier = Modifier.padding(start = 4.dp, end = 12.dp, top = 6.dp, bottom = 6.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(checked = selected[t.key] == true, onCheckedChange = { selected[t.key] = it })
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    t.merchant.ifBlank { if (t.isCredit) "Money received" else "Payment" },
                                    fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    listOf(
                                        formatDate(t.dateMillis),
                                        category[t.key] ?: t.category,
                                        t.method,
                                        if (t.last4.isNotBlank()) "••${t.last4}" else "",
                                        if (t.isCardPayment) "card bill payment (not spending)" else if (t.isTransfer) "transfer (not spending)" else "",
                                        t.source
                                    ).filter { it.isNotBlank() }.joinToString(" • "),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                                    maxLines = 2, overflow = TextOverflow.Ellipsis
                                )
                                val dup = dupOf[t.key]
                                if (dup != null || t.confidence != "HIGH") {
                                    Text(
                                        dup ?: if (t.confidence == "LOW") "Unclear message: check before adding" else "Check the details",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = Color(0xFFD97706)
                                    )
                                }
                            }
                            Text(
                                (if (t.isCredit) "+" else "−") + inr(t.amount),
                                fontWeight = FontWeight.Bold,
                                color = if (t.isCredit) Color(0xFF34C759) else MaterialTheme.colorScheme.onSurface
                            )
                        }
                        if (isOpen) {
                            Text("Category", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(start = 12.dp, top = 4.dp))
                            ChoiceChips(
                                categoriesFor(env.data["items"].orEmpty(), if (t.isCredit) FinanceMonth.Kind.INCOME else FinanceMonth.Kind.EXPENSE),
                                category[t.key] ?: t.category,
                                { c -> category[t.key] = c.ifBlank { "Other" } },
                                modifier = Modifier.padding(start = 12.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}
