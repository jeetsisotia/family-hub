package com.familyhub.app.core.platform

import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.ui.modules.ModuleByRoute
import com.familyhub.app.ui.modules.allAlerts
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.str
import com.familyhub.app.work.Notifier
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONArray
import org.json.JSONObject

/** Something that happened in the app, for automations and the activity list. Published after successful saves. */
data class AppEvent(val kind: String, val collection: String, val type: String, val id: String, val title: String, val source: String = "", val at: Long = System.currentTimeMillis())

/** One in-process bus that every module publishes to and automations listen on (no second engine anywhere). */
object EventBus {
    private val _events = MutableSharedFlow<AppEvent>(extraBufferCapacity = 64)
    val events: SharedFlow<AppEvent> = _events
    fun publish(e: AppEvent) { _events.tryEmit(e) }
}

/** What the AI, agents, automations and plugins did, kept on this phone (shown in the Privacy centre). */
object AuditLog {
    data class Entry(val at: Long, val actor: String, val what: String, val result: String)
    private const val PREFS = "fh_audit"
    private val _entries = MutableStateFlow<List<Entry>>(emptyList())
    val entries: StateFlow<List<Entry>> = _entries
    private var owner: String? = null

    @Synchronized
    fun load(ctx: Context) {
        val account = com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.uid
            ?.let(com.familyhub.app.core.security.AccountScope::key)
        if (owner == account) return
        owner = account
        _entries.value = if (account == null) emptyList() else runCatching {
            val a = JSONArray(ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("e_$account", "[]"))
            (0 until a.length()).map { a.getJSONObject(it) }.map { Entry(it.optLong("t"), it.optString("a"), it.optString("w"), it.optString("r")) }
        }.getOrDefault(emptyList())
    }

    @Synchronized
    fun add(ctx: Context, actor: String, what: String, result: String) {
        load(ctx)
        val account = owner ?: return
        _entries.value = (listOf(Entry(System.currentTimeMillis(), actor, what, result)) + _entries.value).take(300)
        val a = JSONArray(); _entries.value.forEach { a.put(JSONObject().put("t", it.at).put("a", it.actor).put("w", it.what).put("r", it.result)) }
        ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("e_$account", a.toString()).apply()
    }

    @Synchronized
    fun clear(ctx: Context) {
        load(ctx)
        val account = owner ?: return
        _entries.value = emptyList()
        ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove("e_$account").apply()
    }
}

/** Pauses agents, automations and every outside action at once. The person's own edits and sign-in keep working. */
object EmergencyStop {
    private val _on = MutableStateFlow(false)
    val on: StateFlow<Boolean> = _on
    fun load(ctx: Context) { _on.value = ctx.applicationContext.getSharedPreferences("fh_platform", Context.MODE_PRIVATE).getBoolean("stop", false) }
    fun set(ctx: Context, v: Boolean) {
        _on.value = v
        ctx.applicationContext.getSharedPreferences("fh_platform", Context.MODE_PRIVATE).edit().putBoolean("stop", v).apply()
        AuditLog.add(ctx, "You", if (v) "Emergency stop turned on" else "Emergency stop turned off", "Done")
    }
}

/** Automation rules, their run history and runs waiting for approval, on this phone. */
object AutomationStore {
    private const val PREFS = "fh_automations"
    data class Pending(val key: String, val ruleId: String, val ruleName: String, val act: Automations.Act, val title: String, val dueMillis: Long?, val at: Long)

    private val _rules = MutableStateFlow<List<Automations.Rule>>(emptyList())
    val rules: StateFlow<List<Automations.Rule>> = _rules
    private val _pending = MutableStateFlow<List<Pending>>(emptyList())
    val pending: StateFlow<List<Pending>> = _pending
    private var loaded = false

    private fun p(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun load(ctx: Context) {
        if (loaded) return
        loaded = true
        _rules.value = runCatching { JSONArray(p(ctx).getString("rules", "[]")).let { a -> (0 until a.length()).map { ruleFrom(a.getJSONObject(it)) } } }.getOrDefault(emptyList())
        _pending.value = runCatching {
            JSONArray(p(ctx).getString("pending", "[]")).let { a -> (0 until a.length()).map { a.getJSONObject(it) }.map {
                Pending(it.optString("k"), it.optString("r"), it.optString("n"), Automations.Act.valueOf(it.optString("act")), it.optString("t"),
                    if (it.has("d")) it.optLong("d") else null, it.optLong("at")) } }
        }.getOrDefault(emptyList())
    }

    fun saveRules(ctx: Context, l: List<Automations.Rule>) {
        _rules.value = l
        val a = JSONArray(); l.forEach { a.put(ruleJson(it)) }
        p(ctx).edit().putString("rules", a.toString()).apply()
    }

    fun upsert(ctx: Context, r: Automations.Rule) { load(ctx); saveRules(ctx, _rules.value.filterNot { it.id == r.id } + r) }
    fun remove(ctx: Context, id: String) { load(ctx); saveRules(ctx, _rules.value.filterNot { it.id == id }) }

    fun done(ctx: Context): Set<String> = p(ctx).getStringSet("done", emptySet()).orEmpty()
    fun recentRuns(ctx: Context): List<Long> = p(ctx).getString("runs", "").orEmpty().split(',').mapNotNull { it.toLongOrNull() }
    fun lastDaily(ctx: Context, id: String): Long? = p(ctx).getLong("daily_$id", -1L).takeIf { it >= 0 }

    fun markRun(ctx: Context, key: String, now: Long) {
        val d = (done(ctx) + key).toList().takeLast(2000).toSet()
        val runs = (recentRuns(ctx).filter { now - it < 3_600_000L } + now).joinToString(",")
        p(ctx).edit().putStringSet("done", d).putString("runs", runs).apply()
    }
    fun markDaily(ctx: Context, id: String, day: Long) = p(ctx).edit().putLong("daily_$id", day).apply()

    fun addPending(ctx: Context, x: Pending) { load(ctx); setPending(ctx, (_pending.value.filterNot { it.key == x.key } + x).takeLast(100)) }
    fun resolve(ctx: Context, key: String) { load(ctx); setPending(ctx, _pending.value.filterNot { it.key == key }) }
    private fun setPending(ctx: Context, l: List<Pending>) {
        _pending.value = l
        val a = JSONArray(); l.forEach { a.put(JSONObject().put("k", it.key).put("r", it.ruleId).put("n", it.ruleName).put("act", it.act.name).put("t", it.title).apply { it.dueMillis?.let { d -> put("d", d) } }.put("at", it.at)) }
        p(ctx).edit().putString("pending", a.toString()).apply()
    }

    private fun ruleJson(r: Automations.Rule) = JSONObject().put("id", r.id).put("name", r.name).put("trigger", r.trigger.name)
        .put("types", JSONArray(r.types.toList())).put("within", r.withinDays).put("kw", r.keyword).put("hour", r.hour)
        .put("act", r.act.name).put("ask", r.askFirst).put("on", r.enabled).apply { r.minAmount?.let { put("min", it) } }

    private fun ruleFrom(o: JSONObject): Automations.Rule {
        val t = o.optJSONArray("types") ?: JSONArray()
        return Automations.Rule(o.optString("id"), o.optString("name"), Automations.Trigger.valueOf(o.optString("trigger")),
            (0 until t.length()).map { t.getString(it) }.toSet(), o.optInt("within", 7),
            if (o.has("min")) o.optDouble("min") else null, o.optString("kw"), o.optInt("hour", 8),
            Automations.Act.valueOf(o.optString("act")), o.optBoolean("ask", true), o.optBoolean("on", true))
    }
}

/**
 * Runs automations while the app is open (on every data change and every bus event). Android does not guarantee
 * exact background timing, so nothing here promises it; reminders it creates are scheduled by the normal alarms.
 * Every action goes through [PermissionEngine] (as an automation) and lands in [AuditLog].
 */
object AutomationEngine {

    /** Due items, tasks, expenses and new records, as the engine sees them. */
    fun items(data: Map<String, List<Rec>>): List<Automations.Item> {
        val out = ArrayList<Automations.Item>()
        runCatching {
            allAlerts(data).forEach { a ->
                val type = ModuleByRoute[a.route]?.typeValue ?: when {
                    a.route == "due_calendar" && a.label.startsWith("Renews") -> "subscription"
                    a.route == "due_calendar" && a.label.startsWith("Premium") -> "policy"
                    a.route == "due_calendar" -> "bill"
                    else -> a.route
                }
                if (!Automations.includeGenericAlert(type)) return@forEach
                out.add(Automations.Item("al:" + a.route + ":" + a.title + ":" + a.dateMillis / 86_400_000L, type, a.title, a.dateMillis, null, false, 0L))
            }
        }
        data["tasks"].orEmpty().filter { !it.bool("isDeleted") && it.str("type") == "TASK" }.forEach {
            out.add(Automations.Item("task:" + it.str("id"), "TASK", it.str("title"), it.lng("dueDateMillis"), null, it.bool("isCompleted"), it.lng("createdAt") ?: 0L, it.str("source")))
        }
        data["expenses"].orEmpty().filter { !it.bool("isDeleted") }.forEach {
            out.add(Automations.Item("exp:" + it.str("id"), it.str("type").ifBlank { "EXPENSE" }, it.str("title"), null, Automations.amountOf(it), false, it.lng("createdAt") ?: 0L, it.str("source")))
        }
        data["items"].orEmpty().filter { !it.bool("isDeleted") && it.str("type") == "order" }.forEach {
            val st = it.str("status")
            out.add(Automations.Item("ord:" + it.str("id"), "order", "Return " + it.str("title"), it.lng("returnByMillis"), Automations.amountOf(it),
                st in setOf("Returned", "Refunded", "Cancelled"), it.lng("createdAt") ?: 0L, it.str("source")))
        }
        return out
    }

    fun run(ctx: Context, data: Map<String, List<Rec>>, actor: PermissionEngine.Actor, space: PermissionEngine.Space, now: Long = System.currentTimeMillis()) {
        val focusStore = PlannerFocusStore(ctx.getSharedPreferences("fh_planner", Context.MODE_PRIVATE))
        val focusLease = focusStore.bind(actor.uid, com.familyhub.app.ui.modules.startOfDay(now))
        // Keep PR #48's whole-engine account guard as well as the session-bound focus store.
        // Notifications, pending approvals and audit events must never run for a stale actor.
        if (!focusStore.isCurrent(focusLease)) return
        AutomationStore.load(ctx)
        if (!Plugins.enabled(ctx, "automations")) return
        val rules = AutomationStore.rules.value
        if (rules.none { it.enabled }) return
        val stop = EmergencyStop.on.value
        val plan = Automations.plan(rules, items(data), AutomationStore.done(ctx), AutomationStore.recentRuns(ctx), now)
        for ((r, i) in plan) {
            val d = PermissionEngine.decide(actor.copy(kind = PermissionEngine.ActorKind.AUTOMATION), space, sectionFor(r.act), PermissionEngine.Op.WRITE, stop)
            AutomationStore.markRun(ctx, Automations.runKey(r, i), now)
            if (!d.allowed) { AuditLog.add(ctx, "Automation: ${r.name}", i.title, "Not run: ${d.reason}"); continue }
            if (r.askFirst || d.approver == PermissionEngine.Approver.GUARDIAN) {
                AutomationStore.addPending(ctx, AutomationStore.Pending(Automations.runKey(r, i), r.id, r.name, r.act, i.title, i.dueMillis, now))
                notify(ctx, r.name, "Waiting for your approval: ${i.title}")
                AuditLog.add(ctx, "Automation: ${r.name}", i.title, "Waiting for approval")
            } else if (r.act == Automations.Act.NOTIFY) {
                val shown = notify(ctx, r.name, i.title)
                AuditLog.add(ctx, "Automation: ${r.name}", i.title, if (shown) "Notified" else "Notification unavailable")
            } else {
                AutomationStore.addPending(ctx, AutomationStore.Pending(Automations.runKey(r, i), r.id, r.name, r.act, i.title, i.dueMillis, now))
            }
        }
        val day = now / 86_400_000L
        val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
        for (r in rules.filter { Automations.dailyDue(it, AutomationStore.lastDaily(ctx, it.id), now, hour) }) {
            if (!focusStore.isCurrent(focusLease)) break
            AutomationStore.markDaily(ctx, r.id, day)
            if (stop) { AuditLog.add(ctx, "Automation: ${r.name}", "Daily run", "Not run: emergency stop"); continue }
            val due = items(data).filter { it.dueMillis != null && !it.done && it.dueMillis in (now - 86_400_000L)..(now + 86_400_000L) }
            val text = if (due.isEmpty()) "Nothing due today." else "Due today: " + due.take(6).joinToString(", ") { it.title }
            if (focusStore.read(focusLease).isBlank() && !focusStore.write(focusLease, text)) continue
            if (!focusStore.isCurrent(focusLease)) break
            AuditLog.add(ctx, "Automation: ${r.name}", "Day focus", text)
        }
    }

    private fun sectionFor(a: Automations.Act) = when (a) { Automations.Act.CREATE_TASK -> "tasks"; Automations.Act.CREATE_REMINDER -> "tasks"; else -> null }

    fun notify(ctx: Context, title: String, text: String): Boolean =
        runCatching {
            Notifier.ensureChannels(ctx)
            val manager = NotificationManagerCompat.from(ctx)
            if (!manager.areNotificationsEnabled()) return@runCatching false
            if (android.os.Build.VERSION.SDK_INT >= 26 && ctx.getSystemService(android.app.NotificationManager::class.java)
                    ?.getNotificationChannel(Notifier.CH_GENERAL)?.importance == android.app.NotificationManager.IMPORTANCE_NONE) return@runCatching false
            val n = NotificationCompat.Builder(ctx, Notifier.CH_GENERAL)
                .setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle(title).setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setAutoCancel(true).build()
            manager.notify((title + text).hashCode(), n)
            true
        }.getOrDefault(false)
}
