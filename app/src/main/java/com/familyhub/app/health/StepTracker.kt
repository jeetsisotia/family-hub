package com.familyhub.app.health

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.Build
import android.util.Log
import com.familyhub.app.ui.common.dayKey
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MetadataChanges
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/**
 * Counts steps with the phone's own step sensor and keeps 60 days of daily totals on the phone.
 * Manual water changes have an account-bound queue and merge with the private activity log.
 */
object StepTracker {
    private const val PREFS = "family_hub_steps"
    private const val KEY_ENABLED = "enabled"
    private const val KEY_GOAL = "goal"
    private const val KEY_SHARE = "share"
    private const val KEY_LAST = "lastCounter"
    private const val KEY_DAY = "day"
    private const val KEY_TODAY = "today"
    private const val KEY_HISTORY = "history"
    private const val KEY_FAMILIES = "familyIds"
    private const val KEY_WATER_GOAL = "waterGoal"
    private const val KEY_EXTERNAL = "external"
    private const val KEY_IN_BAR = "showInBar"

    private val _today = MutableStateFlow(0L)
    val todayFlow: StateFlow<Long> = _today
    private val _water = MutableStateFlow(0)
    val waterFlow: StateFlow<Int> = _water
    private val _waterOwner = MutableStateFlow("")
    val waterOwnerFlow: StateFlow<String> = _waterOwner
    private val _waterPending = MutableStateFlow(false)
    val waterPendingFlow: StateFlow<Boolean> = _waterPending
    private var waterListener: ListenerRegistration? = null
    private var waterBinding = ""
    private var waterGeneration = 0L
    private var waterAuthInstalled = false
    private val waterInFlight = mutableSetOf<String>()

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun isSupported(ctx: Context): Boolean {
        val sm = ctx.getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return false
        return sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null
    }

    fun hasPermission(ctx: Context): Boolean =
        Build.VERSION.SDK_INT < 29 ||
            ctx.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED

    fun isEnabled(ctx: Context): Boolean = prefs(ctx).getBoolean(KEY_ENABLED, false)

    fun setEnabled(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(KEY_ENABLED, on).apply()
        if (on) StepService.start(ctx) else StepService.stop(ctx)
    }

    fun waterGoal(ctx: Context): Int = prefs(ctx).getInt(KEY_WATER_GOAL, 8)
    fun setWaterGoal(ctx: Context, glasses: Int) = prefs(ctx).edit().putInt(KEY_WATER_GOAL, glasses.coerceIn(1, 20)).apply()

    /** Keep steps and water in the notification bar, even when step counting is paused. */
    fun showInBar(ctx: Context): Boolean = prefs(ctx).getBoolean(KEY_IN_BAR, false)
    fun setShowInBar(ctx: Context, on: Boolean) = prefs(ctx).edit().putBoolean(KEY_IN_BAR, on).apply()

    private fun external(ctx: Context): JSONObject =
        try { JSONObject(prefs(ctx).getString(KEY_EXTERNAL, "{}") ?: "{}") } catch (e: Exception) { JSONObject() }

    /**
     * Daily totals from Health Connect (Google Fit and other apps write there). Kept apart from the phone's own count,
     * and each day shows whichever is higher, so the same steps are never added twice.
     */
    @Synchronized
    fun setExternal(ctx: Context, totals: Map<String, Long>, refreshedDays: Set<String> = totals.keys) {
        val ext = external(ctx)
        refreshedDays.forEach { ext.remove(it) }
        totals.forEach { (day, steps) -> if (steps >= 0) ext.put(day, steps) }
        trim(ext)
        prefs(ctx).edit().putString(KEY_EXTERNAL, ext.toString()).apply()
        today(ctx)
    }

    fun goal(ctx: Context): Int = prefs(ctx).getInt(KEY_GOAL, 8000)
    fun setGoal(ctx: Context, goal: Int) = prefs(ctx).edit().putInt(KEY_GOAL, goal.coerceIn(1000, 50000)).apply()

    fun shareWithFamily(ctx: Context): Boolean = prefs(ctx).getBoolean(KEY_SHARE, true)
    fun setShare(ctx: Context, on: Boolean) = prefs(ctx).edit().putBoolean(KEY_SHARE, on).apply()

    /** Families to update with today's steps (the app saves this each time it opens). */
    fun setFamilies(ctx: Context, ids: List<String>) {
        prefs(ctx).edit().putString(KEY_FAMILIES, ids.filter { it.isNotBlank() }.distinct().joinToString(",")).apply()
        syncWater(ctx)
    }

    fun families(ctx: Context): List<String> =
        prefs(ctx).getString(KEY_FAMILIES, "").orEmpty().split(",").filter { it.isNotBlank() }

    private fun history(ctx: Context): JSONObject =
        try { JSONObject(prefs(ctx).getString(KEY_HISTORY, "{}") ?: "{}") } catch (e: Exception) { JSONObject() }

    /** Adds the steps taken since the last sensor reading. The counter restarts from zero after a reboot. */
    @Synchronized
    fun record(ctx: Context, counter: Long) {
        val p = prefs(ctx)
        val today = dayKey()
        val savedDay = p.getString(KEY_DAY, today) ?: today
        var steps = p.getLong(KEY_TODAY, 0L)
        val hist = history(ctx)
        if (savedDay != today) {
            hist.put(savedDay, steps)
            steps = 0L
        }
        val last = p.getLong(KEY_LAST, -1L)
        val delta = when {
            last < 0 || savedDay != today -> 0L
            counter >= last -> counter - last
            else -> counter // phone restarted, counter began again from zero
        }
        if (delta in 0..40_000) steps += delta
        hist.put(today, steps)
        trim(hist)
        p.edit()
            .putLong(KEY_LAST, counter)
            .putString(KEY_DAY, today)
            .putLong(KEY_TODAY, steps)
            .putString(KEY_HISTORY, hist.toString())
            .apply()
        _today.value = maxOf(steps, external(ctx).optLong(today, 0L))
    }

    private fun trim(hist: JSONObject) {
        val keys = hist.keys().asSequence().toList().sorted()
        if (keys.size > 60) keys.take(keys.size - 60).forEach { hist.remove(it) }
    }

    fun today(ctx: Context): Long {
        val p = prefs(ctx)
        val own = if (p.getString(KEY_DAY, "") == dayKey()) p.getLong(KEY_TODAY, 0L) else 0L
        val v = maxOf(own, external(ctx).optLong(dayKey(), 0L))
        _today.value = v
        return v
    }

    /** Steps for each of the last [days] days, oldest first, as (day start millis, steps). */
    fun lastDays(ctx: Context, days: Int, now: Long = System.currentTimeMillis()): List<Pair<Long, Long>> {
        val hist = history(ctx)
        val ext = external(ctx)
        val todayKey = dayKey(now)
        return (days - 1 downTo 0).map { back ->
            val t = java.time.Instant.ofEpochMilli(now).atZone(java.time.ZoneId.systemDefault())
                .toLocalDate().minusDays(back.toLong()).atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()
            val key = dayKey(t)
            val v = if (key == todayKey) today(ctx) else maxOf(hist.optLong(key, 0L), ext.optLong(key, 0L))
            com.familyhub.app.ui.modules.startOfDay(t) to v
        }
    }

    fun week(ctx: Context): Long = lastDays(ctx, 7).sumOf { it.second }

    private fun waterUid(): String = runCatching { FirebaseAuth.getInstance().currentUser?.uid.orEmpty() }.getOrDefault("")

    private fun waterQueue(ctx: Context, uid: String): List<WaterSync.Change> {
        if (uid.isBlank()) return emptyList()
        val array = runCatching { JSONArray(prefs(ctx).getString("water_queue_$uid", "[]")) }.getOrDefault(JSONArray())
        return (0 until array.length()).mapNotNull { i ->
            val row = array.optJSONObject(i) ?: return@mapNotNull null
            WaterSync.Change(row.optString("id"), row.optString("uid"), row.optString("day"), row.optInt("delta"), row.optLong("at"))
        }.filter { WaterSync.forDay(listOf(it), uid, it.day).isNotEmpty() }
    }

    private fun saveWaterQueue(ctx: Context, uid: String, changes: List<WaterSync.Change>) {
        val array = JSONArray()
        changes.filter { it.uid == uid }.forEach { change ->
            array.put(JSONObject().put("id", change.id).put("uid", uid).put("day", change.day).put("delta", change.delta).put("at", change.at))
        }
        prefs(ctx).edit().putString("water_queue_$uid", array.toString()).apply()
    }

    private fun cachedWater(ctx: Context, uid: String, day: String): WaterSync.Result {
        val cached = runCatching { JSONObject(prefs(ctx).getString("water_cache_${uid}_$day", "{}")) }.getOrDefault(JSONObject())
        val ops = cached.optJSONObject("operations") ?: JSONObject()
        return WaterSync.Result(cached.optInt("water", 0), ops.keys().asSequence().associateWith { ops.optLong(it) })
    }

    private fun cacheWater(ctx: Context, uid: String, day: String, value: WaterSync.Result) {
        val cached = JSONObject().put("water", value.water).put("operations", JSONObject(value.operations))
        prefs(ctx).edit().putString("water_cache_${uid}_$day", cached.toString()).apply()
    }

    @Synchronized
    private fun publishWater(ctx: Context) {
        val uid = waterUid()
        if (_waterOwner.value != uid) {
            _water.value = 0; _waterPending.value = false; _waterOwner.value = uid
        }
        if (uid.isBlank()) { _water.value = 0; _waterPending.value = false; return }
        val day = dayKey()
        val cached = cachedWater(ctx, uid, day)
        val queued = waterQueue(ctx, uid)
        _water.value = WaterSync.merge(uid, day, cached.water, cached.operations, queued).water
        _waterPending.value = queued.isNotEmpty()
    }

    @Synchronized
    private fun waterSessionCurrent(uid: String, generation: Long): Boolean = waterUid() == uid && waterGeneration == generation

    /** Observe today's server/cache row even when step collection is switched off. */
    @Synchronized
    fun syncWater(ctx: Context) {
        val app = ctx.applicationContext
        if (!waterAuthInstalled) {
            waterAuthInstalled = true
            runCatching { FirebaseAuth.getInstance().addAuthStateListener { syncWater(app) } }
                .onFailure { waterAuthInstalled = false }
        }
        val uid = waterUid()
        val day = dayKey()
        val binding = "$uid:$day"
        if (binding != waterBinding) {
            waterListener?.remove(); waterListener = null
            waterBinding = binding; waterGeneration++
            publishWater(app)
            if (uid.isNotBlank()) {
                val generation = waterGeneration
                waterListener = FirebaseFirestore.getInstance().collection("users").document(uid).collection("activity").document(day)
                    .addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
                        synchronized(this) {
                            if (!waterSessionCurrent(uid, generation)) return@addSnapshotListener
                            if (error != null) { Log.w("WaterSync", "Private water log could not refresh", error); return@addSnapshotListener }
                            if (snapshot == null) return@addSnapshotListener
                            if (!snapshot.exists() && snapshot.metadata.isFromCache) { publishWater(app); return@addSnapshotListener }
                            val raw = snapshot.get("_waterOperations") as? Map<*, *> ?: emptyMap<Any?, Any?>()
                            val operations = raw.entries.mapNotNull { (key, value) ->
                                if (key is String && value is Number) key to value.toLong() else null
                            }.toMap()
                            val value = WaterSync.Result((snapshot.get("water") as? Number)?.toInt()?.coerceIn(0, 30) ?: 0, operations)
                            cacheWater(app, uid, day, value)
                            publishWater(app)
                            HealthNotification.refresh(app)
                            if (!snapshot.metadata.isFromCache) flushWater(app)
                        }
                    }
            }
        }
        publishWater(app)
        flushWater(app)
    }

    /** Queue survives offline/app restart; the captured account and day never change. */
    @Synchronized
    fun addWater(ctx: Context, delta: Int): Int {
        syncWater(ctx)
        val uid = waterUid()
        if (uid.isBlank()) return 0
        val day = dayKey()
        val current = _water.value
        val change = (current + delta.coerceIn(-30, 30)).coerceIn(0, 30) - current
        if (change == 0) return current
        val queued = waterQueue(ctx, uid) + WaterSync.Change(UUID.randomUUID().toString(), uid, day, change, System.currentTimeMillis())
        saveWaterQueue(ctx, uid, queued)
        publishWater(ctx)
        flushWater(ctx.applicationContext)
        return _water.value
    }

    fun water(ctx: Context, day: String = dayKey()): Int {
        syncWater(ctx)
        val uid = waterUid()
        if (uid.isBlank()) return 0
        val cached = cachedWater(ctx, uid, day)
        return WaterSync.merge(uid, day, cached.water, cached.operations, waterQueue(ctx, uid)).water
    }

    @Synchronized
    private fun flushWater(ctx: Context) {
        val uid = waterUid()
        if (uid.isBlank()) return
        val queued = waterQueue(ctx, uid)
        val day = queued.firstOrNull()?.day ?: return
        val pending = WaterSync.forDay(queued, uid, day)
        if (pending.isEmpty()) return
        val key = "$uid:$day"
        if (!waterInFlight.add(key)) return
        val generation = waterGeneration
        val reference = FirebaseFirestore.getInstance().collection("users").document(uid).collection("activity").document(day)
        FirebaseFirestore.getInstance().runTransaction { transaction ->
            check(waterSessionCurrent(uid, generation)) { "Water account changed" }
            val snapshot = transaction.get(reference)
            val raw = snapshot.get("_waterOperations") as? Map<*, *> ?: emptyMap<Any?, Any?>()
            val operations = raw.entries.mapNotNull { (k, v) -> if (k is String && v is Number) k to v.toLong() else null }.toMap()
            val result = WaterSync.merge(uid, day, (snapshot.get("water") as? Number)?.toInt(), operations, pending)
            val data = mapOf("day" to day, "water" to result.water, "_waterOperations" to result.operations,
                "updatedAt" to System.currentTimeMillis(), "updatedByUid" to uid)
            check(waterSessionCurrent(uid, generation)) { "Water account changed" }
            if (snapshot.exists()) transaction.update(reference, data) else transaction.set(reference, data)
            result
        }.addOnSuccessListener { result ->
            synchronized(this) {
                cacheWater(ctx, uid, day, WaterSync.afterAcknowledgement(cachedWater(ctx, uid, day), result, pending))
                val ids = pending.map { change -> change.id }.toSet()
                saveWaterQueue(ctx, uid, waterQueue(ctx, uid).filter { change -> change.id !in ids })
                waterInFlight.remove(key)
                if (waterUid() == uid) {
                    publishWater(ctx)
                    HealthNotification.refresh(ctx)
                    flushWater(ctx)
                }
            }
        }.addOnFailureListener { error ->
            synchronized(this) {
                waterInFlight.remove(key)
                if (waterUid() == uid) {
                    publishWater(ctx)
                    if (waterGeneration != generation) flushWater(ctx)
                }
            }
            // Keep the queue: a fresh server snapshot, another tap or app reopen retries.
            Log.w("WaterSync", "Water check-in kept locally until sync is available", error)
        }
    }
}
