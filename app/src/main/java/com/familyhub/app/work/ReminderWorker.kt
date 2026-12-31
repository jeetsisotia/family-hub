package com.familyhub.app.work

import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.security.AccountScope
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.StepService
import com.familyhub.app.health.StepTracker
import com.familyhub.app.ui.modules.AlertItem
import com.familyhub.app.ui.navigation.NavigationScope
import com.familyhub.app.data.model.FamilyMember
import com.familyhub.app.ui.modules.allAlerts
import com.familyhub.app.ui.modules.daysUntil
import com.familyhub.app.ui.modules.memberAlerts
import com.familyhub.app.ui.modules.profileAlerts
import com.familyhub.app.ui.modules.str
import com.familyhub.app.ui.money.amountOf
import com.familyhub.app.ui.money.budgetMonthStart
import com.familyhub.app.ui.money.categoryBudgets
import com.familyhub.app.ui.money.inRange
import com.familyhub.app.ui.money.isSpend
import com.familyhub.app.ui.money.monthStartDay
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.tasks.await

/**
 * Runs about once a day (and after a restart):
 * - posts one notification for anything due within three days or overdue by up to three days
 *   (bills, EMIs, renewals, expiries, events, tasks, period, card bills),
 * - sets the exact-time alarms for medicines and reminders,
 * - tells you about new bank SMS that are not in Finance yet.
 */
class ReminderWorker(appContext: Context, params: WorkerParameters) : CoroutineWorker(appContext, params) {

    companion object {
        const val KEY_REFRESH_ONLY = "refreshOnly"
        private const val NOTIFICATION_ID = 1001
        private const val BUDGET_NOTIFICATION_ID = 1003
        private const val ALERTS_NOTIFICATION_ID = 1004
        private const val PREFS = "family_hub_worker"
        private val COLLECTIONS = listOf("items", "events", "expenses", "tasks", "trips")
    }

    override suspend fun doWork(): Result {
        val user = FirebaseAuth.getInstance().currentUser ?: return Result.success()
        val ctx = applicationContext
        AiSession.start(ctx, user.uid)
        com.familyhub.app.health.MedicineDoses.resume()      // a dose tap cut off when the app was killed
        val lease = AiSession.leaseFor(user.uid) ?: return Result.success()
        return try {
            val db = FirebaseFirestore.getInstance()
            val profile = db.collection("users").document(user.uid).get().await()
            com.familyhub.app.money.GmailReader.requireActive(lease)
            val familyId = profile.getString("activeFamilyId").orEmpty()

            val data = HashMap<String, List<Rec>>()
            for (c in COLLECTIONS) {
                com.familyhub.app.money.GmailReader.requireActive(lease)
                val list = ArrayList<Rec>()
                if (familyId.isNotBlank()) {
                    val shared = db.collection("families").document(familyId).collection(c).get(Source.SERVER).await()
                    com.familyhub.app.money.GmailReader.requireActive(lease)
                    shared.documents.forEach { d ->
                        val m = HashMap<String, Any?>()
                        d.data?.let { m.putAll(it) }
                        m["id"] = d.id
                        list.add(m)
                    }
                }
                val personal = db.collection("users").document(user.uid).collection(c).get().await()
                com.familyhub.app.money.GmailReader.requireActive(lease)
                personal.documents.forEach { d ->
                    val m = HashMap<String, Any?>()
                    d.data?.let { m.putAll(it) }
                    m["id"] = d.id
                    m[PRIVATE_FLAG] = true
                    list.add(m)
                }
                // Recently deleted records do not remind (Finance keeps them: skipped dues are deleted entries).
                data[c] = if (c == "expenses") list else list.filter { it["isDeleted"] != true }
            }

            com.familyhub.app.money.GmailReader.requireActive(lease)
            AlarmScheduler.scheduleAll(
                ctx, data["items"].orEmpty(), familyId, user.uid,
                events = data["events"].orEmpty().filter { it[PRIVATE_FLAG] != true },
                myName = profile.getString("name").orEmpty()
            )
            com.familyhub.app.health.HealthNotification.refresh(ctx)
            // Once a day: own entries that have waited 30 days in Recently deleted are removed for good.
            val binPrefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val today = System.currentTimeMillis() / 86_400_000L
            if (binPrefs.getLong("binCleaned:${user.uid}", 0L) != today) try {
                com.familyhub.app.data.remote.RecordRepository(db).purgeOldPrivate(user.uid)
                binPrefs.edit().putLong("binCleaned:${user.uid}", today).apply()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // Tried again at the next check.
            }
            try {
                com.familyhub.app.money.GmailReader.requireActive(lease)
                if (com.familyhub.app.health.HealthConnectSync.isConnected(ctx)) com.familyhub.app.health.HealthConnectSync.sync(ctx)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // Health Connect is optional.
            }

            com.familyhub.app.money.GmailReader.requireActive(lease)
            if (StepTracker.isEnabled(ctx) || com.familyhub.app.health.HealthConnectSync.isConnected(ctx)) StepService.sync(ctx)

            if (!inputData.getBoolean(KEY_REFRESH_ONLY, false)) {
                val profileData: Rec = profile.data ?: emptyMap()
                val members = if (familyId.isBlank()) emptyList() else
                    db.collection("families").document(familyId).collection("members").get(Source.SERVER).await()
                        .documents.mapNotNull { d -> try { d.toObject(FamilyMember::class.java) } catch (e: Exception) { null } }
                com.familyhub.app.money.GmailReader.requireActive(lease)
                val soon = (allAlerts(data) + profileAlerts(profileData) + memberAlerts(members, user.uid))
                    .filter { daysUntil(it.dateMillis) in -3..3 }
                    .sortedBy { it.dateMillis }
                val notificationScope = NavigationScope(user.uid, familyId)
                if (soon.isNotEmpty()) notifyDue(soon, lease, notificationScope)
                checkNewAlerts(data, lease, notificationScope)
                val familyBudget = if (familyId.isBlank()) 0.0 else
                    db.collection("families").document(familyId).get(Source.SERVER).await().getDouble("monthlyBudget") ?: 0.0
                checkBudgets(data["expenses"].orEmpty(), profileData, familyBudget, lease, notificationScope)
            }
            Result.success()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.retry()
        }
    }

    private fun workerPrefs(lease: AiSession.Lease): android.content.SharedPreferences {
        com.familyhub.app.money.GmailReader.requireActive(lease)
        return applicationContext.getSharedPreferences("${PREFS}_${AccountScope.key(lease.uid)}", Context.MODE_PRIVATE)
    }

    private fun notifyDue(alerts: List<AlertItem>, lease: AiSession.Lease, scope: NavigationScope) {
        com.familyhub.app.money.GmailReader.requireActive(lease)
        val ctx = applicationContext
        if (!Notifier.canPost(ctx)) return
        Notifier.ensureChannels(ctx)
        val first = alerts.first()
        fun line(a: AlertItem) = ReminderText.line(a.route, a.title, a.label)
        val lines = alerts.take(6).joinToString("\n") { line(it) }
        val notification = NotificationCompat.Builder(ctx, Notifier.CH_GENERAL)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle("SARAH AI: ${alerts.size} reminder(s)")
            .setContentText(line(first))
            .setStyle(NotificationCompat.BigTextStyle().bigText(lines))
            .setContentIntent(Notifier.openApp(ctx, "alerts", NOTIFICATION_ID, scope))
            .setAutoCancel(true)
            .build()
        com.familyhub.app.money.GmailReader.requireActive(lease)
        Notifier.postScopedOrGeneric(ctx, scope, Notifier.CH_GENERAL, NOTIFICATION_ID,
            android.R.drawable.ic_popup_reminder, notification, "Reminder")
    }

    /** Warns once a month when spending passes 80% and 100% of the family budget, and when a category budget is used up. */
    private fun checkBudgets(expenses: List<Rec>, profileData: Rec, familyBudget: Double, lease: AiSession.Lease, scope: NavigationScope) {
        com.familyhub.app.money.GmailReader.requireActive(lease)
        val ctx = applicationContext
        if (!Notifier.canPost(ctx)) return
        val now = System.currentTimeMillis()
        val from = budgetMonthStart(now, monthStartDay(profileData), 0)
        // Same totals as the Finance screens: in paise, with refunds taken off.
        val L = com.familyhub.app.money.Ledger
        val tot = L.totals(expenses, from, now)
        val spends = tot.spends
        val total = tot.spentRupees
        val prefs = workerPrefs(lease)
        val messages = ArrayList<String>()
        if (familyBudget > 0) {
            for (level in listOf(100, 80)) {
                val key = "budget-$from-$level"
                if (total >= familyBudget * level / 100.0 && !prefs.getBoolean(key, false)) {
                    prefs.edit().putBoolean(key, true).putBoolean("budget-$from-80", true).apply()
                    messages.add(
                        if (level == 100) "Family budget used up: ₹%,.0f spent of ₹%,.0f.".format(total, familyBudget)
                        else "%d%% of the family budget used: ₹%,.0f of ₹%,.0f.".format((total / familyBudget * 100).toInt(), total, familyBudget)
                    )
                    break
                }
            }
        }
        for ((cat, limit) in categoryBudgets(profileData)) {
            val used = L.rupees(spends.filter { it.str("category").ifBlank { "Other" } == cat }.sumOf { L.paise(amountOf(it)) })
            val key = "cat-$from-$cat"
            if (used >= limit && !prefs.getBoolean(key, false)) {
                prefs.edit().putBoolean(key, true).apply()
                messages.add("$cat budget crossed: ₹%,.0f of ₹%,.0f.".format(used, limit))
            }
        }
        if (messages.isEmpty()) return
        Notifier.ensureChannels(ctx)
        val n = NotificationCompat.Builder(ctx, Notifier.CH_GENERAL)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("Budget alert")
            .setContentText(messages.first())
            .setStyle(NotificationCompat.BigTextStyle().bigText(messages.joinToString("\n")))
            .setContentIntent(Notifier.openApp(ctx, "insights", BUDGET_NOTIFICATION_ID, scope))
            .setAutoCancel(true)
            .build()
        com.familyhub.app.money.GmailReader.requireActive(lease)
        Notifier.postScopedOrGeneric(ctx, scope, Notifier.CH_GENERAL, BUDGET_NOTIFICATION_ID,
            android.R.drawable.ic_dialog_alert, n, "Reminder")
    }

    /**
     * New bills, card dues, renewals, policy dates and pending actions in SMS and (if connected) Gmail
     * since the last check. Shows one notification that opens the review screen; nothing is added on its own.
     */
    private suspend fun checkNewAlerts(data: Map<String, List<Rec>>, lease: AiSession.Lease, scope: NavigationScope) {
        val ctx = applicationContext
        if (!Notifier.canPost(ctx)) return
        val prefs = workerPrefs(lease)
        val now = System.currentTimeMillis()
        val since = prefs.getLong("alertsCheckedAt", now - 3 * 86_400_000L)
        val known = data.values.flatten().mapNotNull { it["sourceKey"] as? String }.toSet()
        val told = prefs.getStringSet("alertsNotified", emptySet()).orEmpty()
        val found = ArrayList<com.familyhub.app.money.ParsedAlert>()
        if (com.familyhub.app.money.GmailReader.isConnected(ctx, lease)) {
            try {
                val token = com.familyhub.app.money.GmailReader.silentToken(ctx, lease)
                if (token != null) found += com.familyhub.app.money.GmailReader.fetchAlerts(token, 3, 40)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // Gmail is optional.
            }
        }
        com.familyhub.app.money.GmailReader.requireActive(lease)
        prefs.edit().putLong("alertsCheckedAt", now).apply()
        val fresh = found.filter { it.key !in known && it.key !in told }
            .filter { (it.dueMillis ?: it.expiryMillis ?: now) >= now - 86_400_000L }
        if (fresh.isEmpty()) return
        prefs.edit().putStringSet("alertsNotified", (told + fresh.map { it.key }).toList().takeLast(500).toSet()).apply()
        Notifier.ensureChannels(ctx)
        val lines = fresh.take(6).joinToString("\n") { a ->
            a.title + (a.amount?.let { " • ₹%,.0f".format(it) } ?: "") +
                ((a.dueMillis ?: a.expiryMillis)?.let { " • " + com.familyhub.app.ui.common.formatDate(it) } ?: "")
        }
        val n = NotificationCompat.Builder(ctx, Notifier.CH_GENERAL)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle("${fresh.size} bill(s), renewal(s) or action(s) need you")
            .setContentText(fresh.first().title)
            .setStyle(NotificationCompat.BigTextStyle().bigText(lines + "\nTap to review and add reminders."))
            .setContentIntent(Notifier.openApp(ctx, "import", ALERTS_NOTIFICATION_ID, scope))
            .setAutoCancel(true)
            .build()
        com.familyhub.app.money.GmailReader.requireActive(lease)
        Notifier.postScopedOrGeneric(ctx, scope, Notifier.CH_GENERAL, ALERTS_NOTIFICATION_ID,
            android.R.drawable.ic_popup_reminder, n, "Reminder")
    }

}
