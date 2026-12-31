package com.familyhub.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import com.familyhub.app.MainActivity
import com.familyhub.app.R
import com.familyhub.app.calling.CallSessions
import com.familyhub.app.ui.modules.AlertItem
import com.familyhub.app.ui.hub.homeSpaceRecords
import com.familyhub.app.ui.modules.allAlerts
import com.google.firebase.auth.FirebaseAuth
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Home screen widgets. The app writes a small summary on the phone whenever its data changes; the widgets only
 * read that summary, so they work without signing in again and never fetch anything themselves.
 * Only the active family's shared records are used. The widget defaults to counts without names.
 */
object HomeWidgets {
    private const val PREFS = "home_widgets"

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun signedInUid() = FirebaseAuth.getInstance().currentUser?.uid
    // Invalidate older summaries that may contain health routes or definitive zero counts.
    private const val OWNER = "owner_v3"
    private const val FAMILY = "family_v3"
    private val SUMMARY = listOf("overviewHead", "overview", "shopHead", "shop", "at")

    fun isPrivate(ctx: Context): Boolean = isPrivate(ctx, signedInUid())

    private fun isPrivate(ctx: Context, uid: String?): Boolean = uid?.let(WidgetPrivacy::owner)?.let { owner ->
        prefs(ctx).getBoolean("private:$owner", true)
    } ?: true

    fun setPrivate(ctx: Context, on: Boolean) = CallSessions.withNotificationLock {
        val owner = signedInUid()?.let(WidgetPrivacy::owner) ?: return@withNotificationLock
        prefs(ctx).edit().putBoolean("private:$owner", on).apply()
        refresh(ctx)
    }

    fun setScope(ctx: Context, uid: String?, familyId: String?) = CallSessions.withNotificationLock {
        val p = prefs(ctx)
        val owner = uid?.takeIf { it == signedInUid() }?.let(WidgetPrivacy::owner)
        val family = familyId?.takeIf { owner != null }?.let(WidgetPrivacy::family)
        val hasLegacy = p.contains("overviewHead") && p.getString(OWNER, null) == null
        if (!hasLegacy && p.getString(OWNER, null) == owner && p.getString(FAMILY, null) == family) return@withNotificationLock
        val edit = p.edit().putString(OWNER, owner).putString(FAMILY, family)
        SUMMARY.forEach { edit.remove(it) }
        edit.apply()
        refresh(ctx)
    }

    /** Lines for the family overview: overdue first, then what is due soonest (health excluded). */
    fun overviewLines(alerts: List<AlertItem>, now: Long, max: Int = 4): Pair<String, List<String>> {
        val list = alerts.filter { it.route !in WidgetPrivacy.healthRoutes }.sortedWith(compareBy<AlertItem>({ !it.overdue }, { it.dateMillis }))
        val overdue = list.count { it.overdue }
        val week = list.count { !it.overdue && it.dateMillis - now <= 7 * 86_400_000L }
        val fmt = SimpleDateFormat("d MMM", Locale.getDefault())
        val head = WidgetPrivacy.overviewHeading(overdue, week, list.isNotEmpty())
        return head to list.take(max).map { a -> (if (a.overdue) "⚠ " else "• ") + a.title.take(40) + " · " + fmt.format(Date(a.dateMillis)) }
    }

    /** Shopping items still to buy (not bought, not marked unavailable). */
    fun shoppingLines(items: List<Map<String, Any?>>, max: Int = 6): Pair<String, List<String>> {
        val pending = items.filter { com.familyhub.app.family.ShoppingLists.state(it) == com.familyhub.app.family.ShoppingLists.State.PENDING }
        val head = WidgetPrivacy.shoppingHeading(pending.size)
        return head to pending.take(max).map { r ->
            val q = (r["quantity"] as? String).orEmpty().ifBlank { (r["quantity"] as? Number)?.toString().orEmpty() }
            "• " + (r["title"] as? String).orEmpty().take(36) + if (q.isNotBlank()) " ($q)" else ""
        }
    }

    /** Writes only the active family's shared snapshot. Widgets never fetch records themselves. */
    fun publish(ctx: Context, uid: String, familyId: String, data: Map<String, List<Map<String, Any?>>>,
                expectedScope: CallSessions.WidgetScope?) = CallSessions.withNotificationLock {
        val p = prefs(ctx)
        val verifiedFamily = CallSessions.notificationFamilyId(uid)
        if (expectedScope == null || expectedScope.uid != uid || expectedScope.familyId != familyId ||
            CallSessions.widgetScopes.value != expectedScope || signedInUid() != uid || verifiedFamily != familyId ||
            !WidgetPrivacy.canShow(p.getString(OWNER, null), p.getString(FAMILY, null), uid, verifiedFamily)) return@withNotificationLock
        val shared = homeSpaceRecords(data, familyView = true)
        val (oh, ol) = overviewLines(allAlerts(shared), System.currentTimeMillis())
        val shop = com.familyhub.app.ui.modules.ShoppingModule
        val (sh, sl) = shoppingLines(com.familyhub.app.ui.modules.recordsFor(shop, shared[shop.collection].orEmpty()))
        // Account replacement can precede its auth listener callback; fail closed before committing.
        if (signedInUid() != uid || CallSessions.notificationFamilyId(uid) != familyId ||
            CallSessions.widgetScopes.value != expectedScope) return@withNotificationLock
        p.edit().putString("overviewHead", oh).putString("overview", ol.joinToString("\n"))
            .putString("shopHead", sh).putString("shop", sl.joinToString("\n"))
            .putLong("at", System.currentTimeMillis()).apply()
        refresh(ctx)
    }

    /** An account or family that is no longer trusted loses its summary. A new process or a lost connection keeps it. */
    fun refreshForScopeChange(ctx: Context) = CallSessions.withNotificationLock {
        val p = prefs(ctx)
        val uid = signedInUid()
        if (!WidgetPrivacy.canShow(p.getString(OWNER, null), p.getString(FAMILY, null), uid, uid?.let { CallSessions.trustedFamilyId(it) })) {
            val edit = p.edit()
            SUMMARY.forEach { edit.remove(it) }
            edit.apply()
        }
        refresh(ctx)
    }

    fun refresh(ctx: Context) = CallSessions.withNotificationLock {
        val m = AppWidgetManager.getInstance(ctx)
        m.getAppWidgetIds(ComponentName(ctx, FamilyOverviewWidget::class.java)).forEach { render(ctx, m, it, shopping = false) }
        m.getAppWidgetIds(ComponentName(ctx, ShoppingWidget::class.java)).forEach { render(ctx, m, it, shopping = true) }
    }

    fun render(ctx: Context, m: AppWidgetManager, id: Int, shopping: Boolean) = CallSessions.withNotificationLock {
        val p = prefs(ctx)
        val uid = signedInUid()
        val verifiedFamily = uid?.let { CallSessions.trustedFamilyId(it) }
        val permitted = WidgetPrivacy.canShow(p.getString(OWNER, null), p.getString(FAMILY, null), uid, verifiedFamily)
        val head = (if (permitted) p.getString(if (shopping) "shopHead" else "overviewHead", null) else null)
            ?: "Open SARAH AI"
        val body = if (!permitted || isPrivate(ctx, uid)) "" else p.getString(if (shopping) "shop" else "overview", "").orEmpty()
        val v = RemoteViews(ctx.packageName, R.layout.widget_family)
        v.setTextViewText(R.id.widget_title, if (shopping) "Shopping" else com.familyhub.app.core.brand.Brand.NAME)
        val stillCurrent = permitted && signedInUid() == uid && uid != null &&
            CallSessions.trustedFamilyId(uid) == verifiedFamily
        v.setTextViewText(R.id.widget_head, if (stillCurrent) head else "Open SARAH AI")
        v.setTextViewText(R.id.widget_body, if (stillCurrent) body else "")
        v.setViewVisibility(R.id.widget_body, if (!stillCurrent || body.isBlank()) View.GONE else View.VISIBLE)
        val route = if (shopping) "shopping" else "alerts"
        val open = Intent(ctx, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            val identity = android.net.Uri.Builder().scheme("sarah-widget").authority("open").appendPath(route)
            if (stillCurrent && uid != null && verifiedFamily != null) {
                putExtra(MainActivity.EXTRA_ROUTE, route)
                putExtra(MainActivity.EXTRA_ROUTE_UID, uid)
                putExtra(MainActivity.EXTRA_ROUTE_FAMILY, verifiedFamily)
                identity.appendPath(uid).appendPath(verifiedFamily)
            } else {
                identity.appendPath("generic")
            }
            data = identity.build()
        }
        v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(ctx, if (shopping) 5102 else 5101, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        m.updateAppWidget(id, v)
    }
}

class FamilyOverviewWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, m: AppWidgetManager, ids: IntArray) { ids.forEach { HomeWidgets.render(ctx, m, it, shopping = false) } }
}

class ShoppingWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, m: AppWidgetManager, ids: IntArray) { ids.forEach { HomeWidgets.render(ctx, m, it, shopping = true) } }
}

/** "Search or ask" on the home screen: one tap to the box, a cab, your tasks or the AI. Shows no personal data. */
class AskWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        fun open(route: String, code: Int): PendingIntent = PendingIntent.getActivity(context, 7300 + code,
            Intent(context, MainActivity::class.java).putExtra(MainActivity.EXTRA_ROUTE, route).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        for (id in ids) {
            val v = RemoteViews(context.packageName, R.layout.widget_ask)
            v.setOnClickPendingIntent(R.id.ask_bar, open("omni", 0))
            v.setOnClickPendingIntent(R.id.ask_cab, open("agent_cab", 1))
            v.setOnClickPendingIntent(R.id.ask_tasks, open("agent_tasks", 2))
            v.setOnClickPendingIntent(R.id.ask_ai, open("ai_tab", 3))
            manager.updateAppWidget(id, v)
        }
    }
}
