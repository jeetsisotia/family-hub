package com.familyhub.app.health

import android.Manifest
import android.content.Context
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import com.familyhub.app.ui.common.dayKey
import java.time.ZoneId
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MetadataChanges
import kotlinx.coroutines.tasks.await
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/**
 * Counts steps with the phone's own step sensor and keeps account-bound daily totals on the phone.
 * Manual water changes have an account-bound queue and merge with the private activity log.
 */
object StepTracker {
    private const val PREFS = "family_hub_steps"
    private const val KEY_ENABLED = "enabled"
    private const val KEY_GOAL = "goal"
    private const val KEY_SHARE = "share"
    private const val KEY_LAST = "lastCounter"
    private const val KEY_DAY = "day"
    private const val KEY_HISTORY = "history"
    private const val KEY_HOURS = "hours"
    private const val KEY_FAMILIES = "familyIds"
    private const val KEY_WATER_GOAL = "waterGoal"
    private const val KEY_IN_BAR = "showInBar"

    data class Snapshot(val uid: String = "", val day: String = "", val steps: Long? = null, val revision: Long = 0)

    private val _activity = MutableStateFlow(Snapshot())
    val activity: StateFlow<Snapshot> = _activity
    private val accounts = DailySteps.Accounts()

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

    // Build 262's device-wide file also contains the private water queue. Leave it intact.
    // Its step and Health Connect entries have no trustworthy account provenance.
    private fun accountPrefs(ctx: Context, uid: String): SharedPreferences =
        ctx.applicationContext.getSharedPreferences("${PREFS}_account_$uid", Context.MODE_PRIVATE)

    @Synchronized
    internal fun session(ctx: Context): DailySteps.Session? {
        watchAuth(ctx)
        val uid = waterUid()
        if (accounts.uid != uid) {
            val global = prefs(ctx)
            val prior = global.getString("stepAccount", null)
            accounts.changeTo(uid, prior, SystemClock.elapsedRealtimeNanos())
            if (prior != uid) {
                global.edit().putString("stepAccount", uid).apply()
                if (uid.isNotEmpty()) clearBaseline(accountPrefs(ctx, uid))
            }
            publish(ctx, uid)
        }
        return accounts.current()
    }

    // These checks and commits share the monitor with sensor processing and auth updates.
    @Synchronized
    internal fun <T> forSession(ctx: Context, expected: DailySteps.Session, block: () -> T): T? =
        if (session(ctx) == expected) block() else null

    private fun currentPrefs(ctx: Context) = session(ctx)?.let { accountPrefs(ctx, it.uid) }

    private fun watchAuth(ctx: Context) {
        if (waterAuthInstalled) return
        waterAuthInstalled = true
        val app = ctx.applicationContext
        runCatching {
            FirebaseAuth.getInstance().addAuthStateListener {
                session(app)
                syncWater(app)
                if (isEnabled(app)) {
                    StepService.start(app)
                    HealthNotification.refresh(app)
                } else {
                    StepService.stop(app)
                    HealthNotification.refresh(app)
                }
            }
        }.onFailure { waterAuthInstalled = false }
    }

    fun isEnabled(ctx: Context): Boolean = currentPrefs(ctx)?.getBoolean(KEY_ENABLED, false) == true

    @Synchronized
    fun setEnabled(ctx: Context, uid: String, on: Boolean): Boolean {
        if (session(ctx)?.uid != uid) return false
        val p = accountPrefs(ctx, uid)
        if (p.getBoolean(KEY_ENABLED, false) != on) clearBaseline(p)
        p.edit().putBoolean(KEY_ENABLED, on).apply()
        if (on) {
            StepService.start(ctx)
        } else {
            StepService.sync(ctx)
            StepService.stop(ctx)
        }
        return true
    }

    /**
     * The goal belongs to the account. Up to Build 378 one goal was kept for the whole phone; it goes to the account that was signed in at
     * the first start after the update, and nobody else gets it.
     */
    @Synchronized
    fun waterGoal(ctx: Context): Int {
        val uid = session(ctx)?.uid ?: return 8
        val p = accountPrefs(ctx, uid)
        if (!p.contains(KEY_WATER_GOAL)) {
            val old = prefs(ctx)
            val inherited = if (old.contains(KEY_WATER_GOAL) && !old.contains("waterGoalOwner")) old.getInt(KEY_WATER_GOAL, 8).coerceIn(1, 20) else 8
            old.edit().putString("waterGoalOwner", old.getString("waterGoalOwner", uid)).apply()
            p.edit().putInt(KEY_WATER_GOAL, inherited).apply()
        }
        return p.getInt(KEY_WATER_GOAL, 8)
    }

    fun setWaterGoal(ctx: Context, glasses: Int) {
        waterGoal(ctx)      // settles first whose the old goal was
        currentPrefs(ctx)?.edit()?.putInt(KEY_WATER_GOAL, glasses.coerceIn(1, 20))?.apply()
    }

    /** Goals the person may set for themselves; null = not set. Hours of sleep a night, active minutes in seven days. */
    fun sleepGoal(ctx: Context): Int? = currentPrefs(ctx)?.getInt("sleepGoalHours", 0)?.takeIf { it > 0 }
    fun setSleepGoal(ctx: Context, hours: Int?) { currentPrefs(ctx)?.edit()?.putInt("sleepGoalHours", hours ?: 0)?.apply() }
    fun activeGoal(ctx: Context): Int? = currentPrefs(ctx)?.getInt("activeGoalMinutes", 0)?.takeIf { it > 0 }
    fun setActiveGoal(ctx: Context, minutes: Int?) { currentPrefs(ctx)?.edit()?.putInt("activeGoalMinutes", minutes ?: 0)?.apply() }

    /** The rings' goals for one day; null = not chosen, then the rings use the start values. */
    const val START_MOVE_KCAL = 400
    const val START_EXERCISE_MINUTES = 30
    fun moveGoal(ctx: Context): Int? = currentPrefs(ctx)?.getInt("moveGoalKcal", 0)?.takeIf { it > 0 }
    fun setMoveGoal(ctx: Context, kcal: Int?) { currentPrefs(ctx)?.edit()?.putInt("moveGoalKcal", kcal ?: 0)?.apply() }
    fun exerciseGoal(ctx: Context): Int? = currentPrefs(ctx)?.getInt("exerciseGoalMinutes", 0)?.takeIf { it > 0 }
    fun setExerciseGoal(ctx: Context, minutes: Int?) { currentPrefs(ctx)?.edit()?.putInt("exerciseGoalMinutes", minutes ?: 0)?.apply() }

    /** Own targets a day in grams: protein, carbs, fat; null = none. */
    fun macroGoals(ctx: Context): List<Int?> = currentPrefs(ctx).let { p -> Macros.KEYS.map { k -> p?.getInt("goal_$k", 0)?.takeIf { it > 0 } } }
    fun setMacroGoals(ctx: Context, grams: List<Int?>) { currentPrefs(ctx)?.edit()?.apply { Macros.KEYS.forEachIndexed { i, k -> putInt("goal_$k", grams.getOrNull(i) ?: 0) } }?.apply() }

    fun showInBar(ctx: Context): Boolean = currentPrefs(ctx)?.getBoolean(KEY_IN_BAR, false) == true
    fun setShowInBar(ctx: Context, on: Boolean) {
        currentPrefs(ctx)?.edit()?.putBoolean(KEY_IN_BAR, on)?.apply()
    }

    fun goal(ctx: Context): Int = currentPrefs(ctx)?.getInt(KEY_GOAL, 8000) ?: 8000
    fun setGoal(ctx: Context, goal: Int) {
        currentPrefs(ctx)?.edit()?.putInt(KEY_GOAL, goal.coerceIn(1000, 50000))?.apply()
    }

    @Synchronized
    fun shareWithFamily(ctx: Context, uid: String, family: String): Boolean =
        session(ctx)?.uid == uid && accountPrefs(ctx, uid).getBoolean("${KEY_SHARE}_$family", false)

    @Synchronized
    fun setShare(ctx: Context, uid: String, family: String, on: Boolean): Boolean {
        if (session(ctx)?.uid != uid || family !in families(ctx)) return false
        accountPrefs(ctx, uid).edit().putBoolean("${KEY_SHARE}_$family", on).apply()
        if (!on) {
            val removals = listOf("dailyStepCount", "dailyStepDate", "weeklyStepCount", "stepsToday", "stepsDate", "stepsWeek")
                .associateWith { com.google.firebase.firestore.FieldValue.delete() }
            FirebaseFirestore.getInstance().collection("families").document(family)
                .collection("members").document(uid).update(removals)
        }
        return true
    }

    fun setFamilies(ctx: Context, uid: String, ids: List<String>) {
        val session = session(ctx) ?: return
        if (session.uid != uid) return
        forSession(ctx, session) {
            accountPrefs(ctx, uid).edit()
                .putStringSet(KEY_FAMILIES, ids.filter { it.isNotBlank() }.toSet()).apply()
            syncWater(ctx)
        }
    }

    fun families(ctx: Context): Set<String> =
        currentPrefs(ctx)?.getStringSet(KEY_FAMILIES, emptySet()).orEmpty()

    private fun json(p: SharedPreferences, key: String): JSONObject =
        runCatching { JSONObject(p.getString(key, "{}") ?: "{}") }.getOrDefault(JSONObject())

    private fun clearBaseline(p: SharedPreferences) {
        p.edit().remove(KEY_LAST).remove("sensorAt").apply()
    }

    @Synchronized
    fun record(ctx: Context, counter: Long, eventNanos: Long) {
        val session = session(ctx) ?: return
        val p = accountPrefs(ctx, session.uid)
        if (!p.getBoolean(KEY_ENABLED, false) || counter < 0 || !accounts.accepts(eventNanos)) return
        val age = SystemClock.elapsedRealtimeNanos() - eventNanos
        if (age < 0) return
        val day = DailySteps.day(System.currentTimeMillis() - age / 1_000_000, ZoneId.systemDefault())
        val boot = Settings.Global.getInt(ctx.contentResolver, Settings.Global.BOOT_COUNT, -1)
        val last = p.getLong(KEY_LAST, -1)
        val previousBoot = p.getInt("sensorBoot", -1)
        val previousEvent = p.getLong("sensorAt", -1)
        if (boot >= 0 && previousBoot == boot && eventNanos <= previousEvent) return
        val previousDay = p.getString(KEY_DAY, null)
        val previousZone = p.getString("sensorZone", null)
        val reading = DailySteps.Reading(day, boot, eventNanos, counter)
        val previous = if (last >= 0 && boot >= 0 && previousDay == day.key && previousZone == day.zone.id) {
            DailySteps.Reading(day, previousBoot, previousEvent, last)
        } else null

        val hist = json(p, KEY_HISTORY)
        val delta = DailySteps.delta(previous, reading)
        if (delta > 0) hist.put(day.key, hist.optLong(day.key) + delta)
        val keys = hist.keys().asSequence().toList().sorted()
        keys.dropLast(366).forEach { hist.remove(it) }
        val hours = json(p, KEY_HOURS)
        if (delta > 0 && previous != null) {
            val at = System.currentTimeMillis() - age / 1_000_000
            val apart = (eventNanos - previous.elapsedNanos) / 1_000_000
            fun hour(t: Long) = java.time.Instant.ofEpochMilli(t).atZone(day.zone).hour
            hours.put(day.key, HourlySteps.text(HourlySteps.add(HourlySteps.parse(hours.optString(day.key)), HourlySteps.hourOf(hour(at - apart), hour(at), apart), delta)))
        }
        hours.keys().asSequence().toList().sorted().dropLast(HourlySteps.KEEP_DAYS).forEach { hours.remove(it) }
        p.edit().putLong(KEY_LAST, counter).putLong("sensorAt", eventNanos)
            .putInt("sensorBoot", boot).putString("sensorZone", day.zone.id)
            .putString(KEY_DAY, day.key).putString(KEY_HISTORY, hist.toString())
            .putString(KEY_HOURS, hours.toString()).apply()
        publish(ctx, session.uid)
    }

    /** The hours of [day] as this phone counted them for [uid]; null = this phone kept none for that day. */
    @Synchronized
    internal fun hours(ctx: Context, uid: String, day: java.time.LocalDate): HourlySteps.Day? =
        if (session(ctx)?.uid != uid) null
        else HourlySteps.parse(json(accountPrefs(ctx, uid), KEY_HOURS).optString(DailySteps.Day(day, ZoneId.systemDefault()).key))

    private fun publish(ctx: Context, uid: String) {
        val day = DailySteps.day(System.currentTimeMillis(), ZoneId.systemDefault())
        val steps = uid.takeIf { it.isNotEmpty() }?.let { total(ctx, it, day, json(accountPrefs(ctx, it), KEY_HISTORY)) }
        _activity.value = Snapshot(uid, day.key, steps, _activity.value.revision + 1)
    }

    @Synchronized
    fun refresh(ctx: Context) {
        val uid = session(ctx)?.uid.orEmpty()
        publish(ctx, uid)
    }

    private fun total(ctx: Context, uid: String, day: DailySteps.Day, phone: JSONObject): Long? =
        DailySteps.total(phone.optLong(day.key, -1).takeIf { it >= 0 }, HealthConnectSync.steps(ctx, uid, day))

    @Synchronized
    fun today(ctx: Context): Long {
        val uid = session(ctx)?.uid ?: return 0
        val day = DailySteps.day(System.currentTimeMillis(), ZoneId.systemDefault())
        return total(ctx, uid, day, json(accountPrefs(ctx, uid), KEY_HISTORY)) ?: 0
    }

    fun lastDays(ctx: Context, days: Int, now: Long = System.currentTimeMillis(), expectedUid: String? = null): List<Pair<Long, Long>> =
        recordedDays(ctx, days, now, expectedUid).map { (time, steps) -> time to (steps ?: 0) }

    @Synchronized
    fun recordedDays(ctx: Context, days: Int, now: Long, expectedUid: String?): List<Pair<Long, Long?>> {
        val uid = session(ctx)?.uid?.takeIf { expectedUid == null || expectedUid == it }
        val phone = uid?.let { json(accountPrefs(ctx, it), KEY_HISTORY) } ?: JSONObject()
        val external = uid?.let { HealthConnectSync.dailySteps(ctx, it, ZoneId.systemDefault()) } ?: JSONObject()
        return DailySteps.endingOn(DailySteps.day(now, ZoneId.systemDefault()), days).map { day ->
            day.startMillis to DailySteps.total(phone.optLong(day.key, -1), external.optLong(day.key, -1))
        }
    }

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
        watchAuth(app)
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

    /** [glasses] per day, null = nothing recorded. [complete] is false when a day could only be read from this phone. */
    data class WaterDays(val glasses: List<Long?>, val complete: Boolean)

    private fun savedWater(row: com.google.firebase.firestore.DocumentSnapshot): WaterSync.Result {
        val done = (row.get("_waterOperations") as? Map<*, *>).orEmpty().entries.mapNotNull { (k, v) -> if (k is String && v is Number) k to v.toLong() else null }.toMap()
        return WaterSync.Result((row.get("water") as? Number)?.toInt() ?: 0, done)
    }

    /** Many days at once, as one query; [dates] is oldest first. A day the answer does not have is read from this phone. */
    suspend fun waterBetween(ctx: Context, uid: String, dates: List<java.time.LocalDate>): WaterDays {
        if (uid.isBlank() || dates.isEmpty()) return WaterDays(dates.map { null }, false)
        val app = ctx.applicationContext
        val keys = dates.map { it.format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE) }
        val id = com.google.firebase.firestore.FieldPath.documentId()
        val rows = try {
            kotlinx.coroutines.withTimeout(8_000L) {
                FirebaseFirestore.getInstance().collection("users").document(uid).collection("activity")
                    .whereGreaterThanOrEqualTo(id, keys.first()).whereLessThanOrEqualTo(id, keys.last()).get().await()
            }
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException && e !is kotlinx.coroutines.TimeoutCancellationException) throw e
            null
        }
        val saved = rows?.documents.orEmpty().associate { it.id to savedWater(it) }
        val queue = waterQueue(app, uid)
        return WaterDays(keys.map { day ->
            val r = saved[day] ?: cachedWater(app, uid, day)
            WaterSync.merge(uid, day, r.water, r.operations, queue).water.toLong().takeIf { it > 0 }
        }, rows != null && !rows.metadata.isFromCache)
    }

    /** Earlier days of the private water log, one small read each. Changes still waiting on this phone are included. */
    suspend fun waterOn(ctx: Context, uid: String, dates: List<java.time.LocalDate>): WaterDays {
        val app = ctx.applicationContext
        val log = FirebaseFirestore.getInstance().collection("users").document(uid.ifBlank { return WaterDays(dates.map { null }, false) }).collection("activity")
        var complete = true
        val glasses = dates.map { date ->
            val day = date.format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE)
            val saved: WaterSync.Result = try {
                val row = kotlinx.coroutines.withTimeout(8_000L) { log.document(day).get().await() }
                if (row.metadata.isFromCache) complete = false
                savedWater(row)
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException && e !is kotlinx.coroutines.TimeoutCancellationException) throw e
                complete = false
                cachedWater(app, uid, day)
            }
            // A count of 0 means that the glasses were taken back: nothing is recorded then.
            WaterSync.merge(uid, day, saved.water, saved.operations, waterQueue(app, uid)).water.toLong().takeIf { it > 0 }
        }
        return WaterDays(glasses, complete)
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
