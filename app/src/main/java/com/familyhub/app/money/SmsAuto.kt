package com.familyhub.app.money

import com.familyhub.app.notify.registerIfAbsent
import com.familyhub.app.notify.policy.Category as AlertCategory
import android.Manifest
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.familyhub.app.BuildConfig
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.security.AccountScope
import com.familyhub.app.data.remote.RecordRepository
import com.familyhub.app.work.Notifier
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.tasks.await
import java.util.Calendar
import java.util.concurrent.TimeUnit

/**
 * Axio-like background tracking of bank SMS. New messages wake [SmsReceiver] (or the 15-minute catch-up and the
 * restart catch-up WorkManager keeps across reboots), and [SmsAutoWorker] reads them from this phone's inbox,
 * adds the clear ones to the signed-in person's private "Only me" Finance and sends a native notification, all
 * without opening the app. Nothing leaves the phone except the same Firestore write the manual import makes.
 */
object SmsAuto {
    private const val PERIODIC = "sms_auto_periodic"
    private const val NOW = "sms_auto_now"
    const val CHANNEL = "bank_transactions"
    private const val SUMMARY_ID = 4502
    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences("fh_sms_auto", Context.MODE_PRIVATE)
    private fun k(name: String, uid: String) = name + ":" + AccountScope.key(uid)

    fun autoAdd(c: Context, uid: String) = prefs(c).getBoolean(k("auto", uid), false)
    fun setAutoAdd(c: Context, uid: String, on: Boolean) {
        prefs(c).edit().putBoolean(k("auto", uid), on).apply()
        if (on) schedule(c) else cancel(c)
    }

    fun notifyOn(c: Context, uid: String, kind: String) = prefs(c).getBoolean(k("n_$kind", uid), true)
    fun setNotify(c: Context, uid: String, kind: String, on: Boolean) = prefs(c).edit().putBoolean(k("n_$kind", uid), on).apply()
    /** Amounts and merchants on the lock screen: off unless the person turns it on. */
    fun lockScreenDetails(c: Context, uid: String) = prefs(c).getBoolean(k("lock", uid), false)
    fun setLockScreenDetails(c: Context, uid: String, on: Boolean) = prefs(c).edit().putBoolean(k("lock", uid), on).apply()
    /** Quiet hours as minutes since midnight; start == end means none. */
    fun quiet(c: Context, uid: String) = prefs(c).getInt(k("qs", uid), 0) to prefs(c).getInt(k("qe", uid), 0)
    fun setQuiet(c: Context, uid: String, start: Int, end: Int) = prefs(c).edit().putInt(k("qs", uid), start).putInt(k("qe", uid), end).apply()

    class Status(val lastRun: Long, val lastAdded: Int, val lastReview: Int, val error: String)
    fun status(c: Context, uid: String) = Status(
        prefs(c).getLong(k("run", uid), 0L), prefs(c).getInt(k("added", uid), 0),
        prefs(c).getInt(k("review", uid), 0), prefs(c).getString(k("err", uid), "").orEmpty()
    )
    internal fun saveStatus(c: Context, uid: String, added: Int, review: Int, error: String) =
        prefs(c).edit().putLong(k("run", uid), System.currentTimeMillis()).putInt(k("added", uid), added)
            .putInt(k("review", uid), review).putString(k("err", uid), error).apply()

    fun receiveAllowed(c: Context) = ContextCompat.checkSelfPermission(c, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
    fun notificationsAllowed(c: Context) = Notifier.canPost(c)
    fun batteryRestricted(c: Context): Boolean = Build.VERSION.SDK_INT >= 23 &&
        !(c.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(c.packageName)

    fun schedule(c: Context) {
        if (!BuildConfig.SMS_READER) return
        WorkManager.getInstance(c.applicationContext).enqueueUniquePeriodicWork(
            PERIODIC, ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<SmsAutoWorker>(15, TimeUnit.MINUTES).build()
        )
    }

    fun cancel(c: Context) {
        val wm = WorkManager.getInstance(c.applicationContext)
        wm.cancelUniqueWork(PERIODIC); wm.cancelUniqueWork(NOW)
    }

    /** A message just arrived: read the inbox in a few seconds (the system writes it a moment after the broadcast). */
    fun runSoon(c: Context) {
        WorkManager.getInstance(c.applicationContext).enqueueUniqueWork(
            NOW, ExistingWorkPolicy.KEEP, OneTimeWorkRequestBuilder<SmsAutoWorker>().setInitialDelay(6, TimeUnit.SECONDS).build()
        )
    }

    internal fun ensureChannel(c: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val ch = android.app.NotificationChannel(CHANNEL, "Bank transactions", NotificationManager.IMPORTANCE_DEFAULT)
        ch.description = "Payments, salary, refunds, EMIs and card bills found in your bank SMS."
        ch.lockscreenVisibility = android.app.Notification.VISIBILITY_PRIVATE
        (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).registerIfAbsent(ch, AlertCategory.BANK_SMS)
    }

    internal fun notify(c: Context, uid: String, id: Int, text: AutoSmsLogic.Text, route: String) {
        if (!Notifier.canPost(c)) return
        prefs(c).edit().putString("shown_for", AccountScope.key(uid)).apply()
        ensureChannel(c)
        val now = Calendar.getInstance()
        val (qs, qe) = quiet(c, uid)
        val quietNow = AutoSmsLogic.inQuietHours(now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE), qs, qe)
        val showOnLock = lockScreenDetails(c, uid)
        val pub = NotificationCompat.Builder(c, CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(text.publicTitle).setContentText(text.publicText).build()
        val b = NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(text.title)
            .setContentText(text.text)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(if (showOnLock) NotificationCompat.VISIBILITY_PUBLIC else NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setSilent(quietNow)
            .setContentIntent(Notifier.openApp(c, route, id))
        if (!showOnLock) b.setPublicVersion(pub)
        try { (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(id, b.build()) } catch (_: SecurityException) { }
    }

    internal fun summaryId() = SUMMARY_ID
    internal fun cancelNotification(c: Context, id: Int) {
        try { (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(id) } catch (_: Exception) { }
    }

    /** Removes what an account left behind when it signs out or switches. */
    /** Called when an account opens the app: another account's bank notifications are removed, this one's are kept. */
    fun clearIfOtherAccount(c: Context, uid: String) {
        val owner = prefs(c).getString("shown_for", null)
        if (owner != null && owner != AccountScope.key(uid)) clearNotifications(c)
    }

    /** Every bank-transaction notification on this phone, so nothing of one account stays visible to the next. */
    fun clearNotifications(c: Context) {
        try {
            val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(SUMMARY_ID)
            if (Build.VERSION.SDK_INT >= 26) nm.activeNotifications.filter { it.notification.channelId == CHANNEL }.forEach { nm.cancel(it.tag, it.id) }
        } catch (_: Exception) { }
    }
}

/** Wakes on every incoming SMS but reads none of it: the worker looks at the inbox itself, and only if reading is on. */
class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!BuildConfig.SMS_READER || intent.action != "android.provider.Telephony.SMS_RECEIVED") return
        // No message content is logged: only that the system woke the receiver (the emulator smoke test looks for this).
        android.util.Log.i("SmsReceiver", "woke")
        val owner = context.getSharedPreferences("fh_sms", Context.MODE_PRIVATE).getString("owner_v2", null) ?: return
        if (owner.isBlank() || !SmsInbox.allowed(context)) return
        SmsAuto.runSoon(context)
    }
}

class SmsAutoWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val c = applicationContext
        android.util.Log.i("SmsAutoWorker", "run")  // timing evidence only; never message content
        if (!BuildConfig.SMS_READER) return Result.success()
        val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return Result.success()
        if (!SmsAuto.autoAdd(c, uid)) return Result.success()
        AiSession.start(c, uid)
        val access = SmsInbox.access(c, uid) ?: return Result.success()
        return try {
            val db = FirebaseFirestore.getInstance()
            val me = db.collection("users").document(uid).get().await()
            val familyId = me.getString("activeFamilyId").orEmpty()
            val name = me.getString("displayName") ?: me.getString("name") ?: ""
            val repo = RecordRepository(db)
            val now = System.currentTimeMillis()
            val first = SmsInbox.lastRead(c, access) == 0L
            val since = if (first) now - 90L * 86_400_000L else SmsInbox.lastRead(c, access) - 60_000L
            val parsed = SmsText.parseInbox(SmsInbox.read(c, access, since))
            if (!SmsInbox.isCurrent(c, access)) return Result.success()
            if (parsed.txns.isEmpty() && parsed.alerts.isEmpty()) {
                SmsInbox.markRead(c, access, now); SmsAuto.saveStatus(c, uid, 0, 0, ""); return Result.success()
            }
            val items = repo.fetchFromServer(familyId, uid, "items").filter { com.familyhub.app.money.Ledger.isPersonal(it) }
            val history = repo.fetchFromServer(familyId, uid, "expenses").toMutableList()
            val existing = { history.filter { Ledger.isPersonal(it) && Ledger.live(it) } }
            var added = 0; var review = 0
            // Card statements: added by themselves only when the bank, the full last 4 digits and the statement total
            // identify exactly one saved private card. Everything else (bills, renewals, policies, unsure cards) waits for review.
            val savedKeys = history.mapNotNull { it["sourceKey"] as? String }.toSet()
            val bills = ArrayList<ParsedAlert>()
            val renewals = ArrayList<Pair<ParsedAlert, String>>()
            val emis = ArrayList<Triple<ParsedAlert, Map<String, Any?>, Long>>()
            val billsDue = ArrayList<ParsedAlert>()
            for (a in parsed.alerts.filter { it.kind in setOf("card_due", "bill_due", "subscription", "policy", "emi_due", "emi_overdue") && it.key !in savedKeys }) {
                val card = if (a.kind == "card_due" && a.hasStatementTotal && a.last4.length == 4 && a.bank.isNotBlank() && a.dueMillis != null)
                    items.filter { Ledger.live(it) && it["type"] == "card" && it["last4"] == a.last4 &&
                        AlertParser.bankName("", (it["bank"] as? String).orEmpty().ifBlank { (it["title"] as? String).orEmpty() }).equals(a.bank, true) }.singleOrNull()
                else null
                val total = a.amount?.takeIf { it.isFinite() && it > 0 }
                val occ = if (card != null && total != null && a.receivedMillis <= now) Ledger.issuerCardOccurrence(card, a.dueMillis!!, a.receivedMillis) else null
                if (a.kind == "bill_due") {
                    // A named biller with amount and due date becomes an unpaid private bill in Due soon; else review.
                    if (AutoSmsLogic.billDueAccept(a.title, a.amount, a.dueMillis, now, history)) {
                        val due = a.dueMillis!!
                        val data = mapOf("type" to "BILL", "title" to a.title, "amountInr" to a.amount, "category" to a.category.ifBlank { "Utilities" },
                            "dateMillis" to due, "dueDateMillis" to due, "isPaid" to false, "isDeleted" to false, "paymentMethod" to "",
                            "notes" to "Found in SMS", "sourceKey" to a.key, "memberUid" to uid, "memberName" to name, "createdAt" to now,
                            "addedAutomatically" to true)
                        runCatching { repo.saveScoped(familyId, uid, "expenses", null, data, true) }
                            .onSuccess { history.add(data + (com.familyhub.app.data.remote.PRIVATE_FLAG to true)); billsDue.add(a) }
                            .onFailure { review++ }
                    } else review++
                    continue
                }
                if (a.kind == "emi_due" || a.kind == "emi_overdue") {
                    // An EMI notice for exactly one saved loan (same lender, same EMI): notify unless it is already paid.
                    // The loan's schedule stays the source of truth; nothing is written.
                    val loan = AutoSmsLogic.loanMatch(a.bank, a.amount, items) { AlertParser.bankName("", it).ifBlank { it } }
                    val due = a.dueMillis ?: if (a.kind == "emi_overdue") now else null
                    if (loan != null && due != null) {
                        // Reconcile queued notices after import using the actual persisted records.
                        emis.add(Triple(a, loan, due))
                        continue
                    }
                    review++; continue
                }
                if (a.kind == "subscription") {
                    // A renewal notice for exactly one saved subscription: tell the person (no record is changed; the
                    // payment itself links when its debit SMS arrives). Anything less certain waits for review.
                    val sub = AutoSmsLogic.renewalMatch(a.title, items)
                    val due = a.dueMillis
                    if (sub != null && due != null && due >= now - 86_400_000L) { renewals.add(a to (sub["title"] as? String).orEmpty()); continue }
                    review++; continue
                }
                if (card == null || occ == null || total == null) { review++; continue }
                val data = mapOf("type" to "BILL", "title" to ((card["title"] as? String).orEmpty() + " bill"), "amountInr" to total,
                    "category" to "Credit card", "dateMillis" to a.dueMillis, "dueDateMillis" to a.dueMillis, "isPaid" to false,
                    "isDeleted" to false, "paymentMethod" to "", "notExpense" to true, "card" to card["title"], "cardId" to card["id"],
                    "notes" to "Found in SMS", "sourceKey" to a.key, "memberUid" to uid, "memberName" to name, "createdAt" to now,
                    "minDue" to a.minDue?.takeIf { it in 0.0..total }, "addedAutomatically" to true)
                runCatching { repo.saveIssuerCardBill(familyId, uid, card, occ, a.dueMillis!!, a.receivedMillis, "SMS", data) }
                    .onSuccess { bills.add(a) }.onFailure { review++ }
            }
            val saved = ArrayList<ParsedTxn>(); val news = ArrayList<Triple<ParsedTxn, String, Boolean>>()
            for (t in parsed.txns.sortedBy { it.dateMillis }) {
                val cand = StatementImport.candidate(t)
                if (existing().any { it["sourceKey"] == t.key }) continue
                when (AutoSmsLogic.duplicateOutcome(t.key, existing().filter { Ledger.sameTransaction(cand, it) }.map { (it["sourceKey"] as? String).orEmpty() })) {
                    AutoSmsLogic.Dup.SKIP -> continue
                    AutoSmsLogic.Dup.REVIEW -> { review++; continue }
                    AutoSmsLogic.Dup.NEW -> Unit
                }
                if (t.confidence == "LOW") { review++; continue }
                val category = MerchantRules.categoryFor(t.merchant, items) ?: t.category
                val data = StatementImport.entryFor(t, items, category.ifBlank { "Other" })
                data["sourceKey"] = t.key; data["memberUid"] = uid; data["memberName"] = name
                data["createdAt"] = now; data["addedAutomatically"] = true
                when (repo.importExpense(familyId, uid, data, true, items, history)) {
                    RecordRepository.ImportResult.NEEDS_REVIEW -> review++
                    RecordRepository.ImportResult.ALREADY_SAVED -> Unit
                    else -> {
                        added++; saved.add(t); history.add(data + (com.familyhub.app.data.remote.PRIVATE_FLAG to true))
                        parsed.originals[t.key]?.let { runCatching { SmsOriginals.retain(c, access, familyId, true, t.key, it) } }
                        news.add(Triple(t, AutoSmsLogic.kindOf(t), AutoSmsLogic.isFresh(t.dateMillis, now)))
                    }
                }
            }
            for ((rec, fields) in StatementImport.balanceUpdates(saved, items)) {
                runCatching { repo.setFieldsScoped(familyId, uid, "items", rec, fields) }
            }
            if (!SmsInbox.isCurrent(c, access)) return Result.success()
            val emiAlertsEnabled = SmsAuto.notifyOn(c, uid, AutoSmsLogic.EMI_DUE)
            // importExpense can normalize/link/refund fields differently from our local input maps.
            // A successful import can change the actual payment evidence. Reuse the initial server read
            // otherwise: the only locally appended rows with no successful transaction import are non-EMI bills.
            val emiHistory = if (emiAlertsEnabled && added > 0 && emis.any { it.first.dueMillis != null })
                repo.fetchFromServer(familyId, uid, "expenses") else history
            if (!SmsInbox.isCurrent(c, access)) return Result.success()
            SmsInbox.markRead(c, access, now)
            SmsAuto.saveStatus(c, uid, added, review, "")
            // A card payment clears that card's "bill due" alert; the reminder list itself follows EmiLink.open in the app.
            news.filter { it.second == AutoSmsLogic.CARD_BILL && it.first.last4.length == 4 }.forEach {
                SmsAuto.cancelNotification(c, AutoSmsLogic.billNotificationId(it.first.last4))
            }
            announce(c, uid, news, review)
            if (SmsAuto.notifyOn(c, uid, AutoSmsLogic.UNUSUAL)) news.filter { it.third && it.second == AutoSmsLogic.SPEND }.forEach { (t, _, _) ->
                val cat = MerchantRules.categoryFor(t.merchant, items) ?: t.category
                val earlier = history.filter { Ledger.isPersonal(it) && Ledger.isSpend(it) && it["sourceKey"] != t.key &&
                    (it["category"] as? String) == cat && ((it["dateMillis"] as? Number)?.toLong() ?: 0L) in (now - 90L * 86_400_000L) until t.dateMillis }
                    .map { Ledger.spendAmount(it) }
                if (AutoSmsLogic.isUnusual(t.amount, earlier)) SmsAuto.notify(c, uid, ("unusual_" + t.key).hashCode(),
                    AutoSmsLogic.Text("Spending alert", "Unlock to see the details.", "Larger than usual",
                        AutoSmsLogic.rupees(t.amount) + " on " + cat + " is over 3x your usual"), "txn:" + importId(t.key))
            }
            // A debit label/amount does not establish a loan link. Existing notifications contain no
            // verified due-date identity, so leave them rather than canceling a different installment.
            if (emiAlertsEnabled) emis.forEach { (a, loan, due) ->
                if (!AutoSmsLogic.shouldNotifyEmiDue(loan, a.amount ?: 0.0, a.dueMillis, emiHistory, items)) return@forEach
                val day = java.text.SimpleDateFormat("d MMM", java.util.Locale.ENGLISH).format(java.util.Date(due))
                val name = (loan["title"] as? String).orEmpty().ifBlank { "Loan" }
                val over = a.kind == "emi_overdue"
                SmsAuto.notify(c, uid, AutoSmsLogic.emiNotificationId((loan["id"] as? String).orEmpty()),
                    AutoSmsLogic.Text(if (over) "EMI overdue" else "EMI due", "Unlock to see the details.",
                        if (over) "$name EMI overdue" else "$name EMI due $day", AutoSmsLogic.rupees(a.amount ?: 0.0) + (if (over) " not paid yet" else " will be debited")),
                    "loan:" + (loan["id"] as? String).orEmpty())
            }
            if (SmsAuto.notifyOn(c, uid, AutoSmsLogic.BILL_DUE)) billsDue.forEach { a ->
                val day = java.text.SimpleDateFormat("d MMM", java.util.Locale.ENGLISH).format(java.util.Date(a.dueMillis ?: now))
                SmsAuto.notify(c, uid, ("billdue_" + a.key).hashCode(), AutoSmsLogic.Text("Bill due", "Unlock to see the details.",
                    "${a.title} due $day", AutoSmsLogic.rupees(a.amount ?: 0.0) + ", added to Due soon"), "due_calendar")
            }
            if (SmsAuto.notifyOn(c, uid, AutoSmsLogic.RENEWAL)) renewals.forEach { (a, name) ->
                val day = java.text.SimpleDateFormat("d MMM", java.util.Locale.ENGLISH).format(java.util.Date(a.dueMillis ?: now))
                SmsAuto.notify(c, uid, ("renew_" + a.key).hashCode(), AutoSmsLogic.Text("Subscription renewal", "Unlock to see the details.",
                    "$name renews $day", (a.amount?.let { AutoSmsLogic.rupees(it) + " expected" } ?: "Renewal notice from your bank or the service")), "subscriptions")
            }
            bills.filter { SmsAuto.notifyOn(c, uid, AutoSmsLogic.CARD_BILL) }.forEach { a ->
                SmsAuto.notify(c, uid, AutoSmsLogic.billNotificationId(a.last4), AutoSmsLogic.Text("Card bill due", "Unlock to see the details.",
                    "Card bill due", "Statement " + AutoSmsLogic.rupees(a.amount ?: 0.0) + " for ••" + a.last4 + ", added to Due soon"), "due_calendar")
            }
            Result.success()
        } catch (e: com.google.firebase.firestore.FirebaseFirestoreException) {
            SmsAuto.saveStatus(c, uid, 0, 0, "Couldn't reach your data (${e.code.name.lowercase()}). Will retry.")
            if (e.code == com.google.firebase.firestore.FirebaseFirestoreException.Code.PERMISSION_DENIED) Result.success() else Result.retry()
        } catch (e: Exception) {
            SmsAuto.saveStatus(c, uid, 0, 0, "Couldn't finish (${e.javaClass.simpleName}). Will retry.")
            Result.retry()
        }
    }

    /** The same document id importExpense gives an imported record, so the notification opens exactly it. */
    private fun importId(key: String) = "android_import_" + java.security.MessageDigest.getInstance("SHA-256")
        .digest(key.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(java.util.Locale.ROOT, it.toInt() and 255) }

    private fun announce(c: Context, uid: String, news: List<Triple<ParsedTxn, String, Boolean>>, review: Int) {
        val wanted = news.filter { it.third && it.second != AutoSmsLogic.TRANSFER && SmsAuto.notifyOn(c, uid, it.second) }
        if (wanted.isEmpty() && review == 0) return
        if (wanted.size in 1..AutoSmsLogic.INDIVIDUAL_LIMIT && review == 0) {
            wanted.forEach { (t, kind, _) ->
                SmsAuto.notify(c, uid, ("sms_" + t.key).hashCode(), AutoSmsLogic.text(kind, t.amount, t.merchant, t.last4, t.foreignText()), "txn:" + importId(t.key))
            }
        } else {
            val s = AutoSmsLogic.summary(wanted.size, review)
            SmsAuto.notify(c, uid, SmsAuto.summaryId(), AutoSmsLogic.Text("Bank transactions", "Unlock to see the details.", "Bank transactions", s),
                if (review > 0) "import" else "transactions")
        }
    }
}
