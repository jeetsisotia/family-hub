package com.familyhub.app.health

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.aggregate.AggregationResultGroupedByDuration
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByDurationRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.familyhub.app.ui.common.dayKey
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.Duration
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.ZoneId

/**
 * Reads health data from Health Connect, where Google Fit, Samsung Health, watches and other apps keep it.
 * Read-only. Daily step totals can sync to Firestore. Other readings stay on the phone.
 * A day without data has no value.
 */
object HealthConnectSync {
    const val PROVIDER = "com.google.android.apps.healthdata"
    private const val PREFS = "family_hub_steps"
    private const val DEVICE_OWNER = "healthConnectOwner"
    private const val KEY_STEPS = "steps"
    private const val KEY_BACKFILLED = "stepHistoryRefreshedOn"
    private val syncMutex = Mutex()
    /** Parts of a sleep session that are not sleep. */
    private val AWAKE_STAGES = setOf(SleepSessionRecord.STAGE_TYPE_AWAKE, SleepSessionRecord.STAGE_TYPE_OUT_OF_BED, SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED)
    private fun stageKind(stage: Int) = when (stage) {
        SleepSessionRecord.STAGE_TYPE_DEEP -> SleepStages.Kind.DEEP
        SleepSessionRecord.STAGE_TYPE_LIGHT -> SleepStages.Kind.LIGHT
        SleepSessionRecord.STAGE_TYPE_REM -> SleepStages.Kind.REM
        in AWAKE_STAGES -> SleepStages.Kind.AWAKE
        else -> SleepStages.Kind.OTHER
    }
    private const val KEY_DAILY = "hcDaily"
    private const val KEY_WEIGHT = "hcWeight"
    private const val KEY_LAST_READ = "hcLastRead"

    /** Steps are needed to connect; the rest are read when allowed. */
    val PERMISSIONS: Set<String> = setOf(HealthPermission.getReadPermission(StepsRecord::class))

    val ALL_PERMISSIONS: Set<String> = PERMISSIONS + setOf(
        HealthPermission.getReadPermission(DistanceRecord::class),
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(HeartRateRecord::class),
        HealthPermission.getReadPermission(RestingHeartRateRecord::class),
        HealthPermission.getReadPermission(WeightRecord::class)
    )

    /** SDK_AVAILABLE, SDK_UNAVAILABLE or SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED. */
    fun status(ctx: Context): Int = try {
        HealthConnectClient.getSdkStatus(ctx, PROVIDER)
    } catch (e: Exception) {
        HealthConnectClient.SDK_UNAVAILABLE
    }

    fun isAvailable(ctx: Context) = status(ctx) == HealthConnectClient.SDK_AVAILABLE

    private fun devicePrefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun prefs(ctx: Context, uid: String, zone: ZoneId) =
        ctx.applicationContext.getSharedPreferences("family_hub_health_connect_${uid}_${zone.id.replace('/', '_')}", Context.MODE_PRIVATE)

    fun isConnected(ctx: Context): Boolean = StepTracker.session(ctx)?.let { session ->
        devicePrefs(ctx).getString(DEVICE_OWNER, null) == session.uid
    } == true

    fun isLinkedElsewhere(ctx: Context): Boolean {
        val uid = StepTracker.session(ctx)?.uid ?: return false
        return devicePrefs(ctx).getString(DEVICE_OWNER, null)?.let { it != uid } == true
    }

    // Android grants access per install, so permitting another app account to import would expose
    // the same device history to it. Bind the source only after an explicit in-app request.
    fun connect(ctx: Context, uid: String): Boolean {
        val session = StepTracker.session(ctx) ?: return false
        if (session.uid != uid) return false
        return StepTracker.forSession(ctx, session) {
            val settings = devicePrefs(ctx)
            val owner = settings.getString(DEVICE_OWNER, null)
            if (owner == null) settings.edit().putString(DEVICE_OWNER, uid).apply()
            owner == null || owner == uid
        } == true
    }

    /** Opens the Play Store page to install or update Health Connect. */
    fun installIntent(): Intent =
        Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$PROVIDER&url=healthconnect%3A%2F%2Fonboarding"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    fun settingsIntent(): Intent =
        Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    fun lastSuccessfulRead(ctx: Context, expectedUid: String): Long? {
        val uid = StepTracker.session(ctx)?.uid?.takeIf { it == expectedUid && isConnected(ctx) } ?: return null
        return prefs(ctx, uid, ZoneId.systemDefault()).getLong(KEY_LAST_READ, 0L).takeIf { it > 0 }
    }

    suspend fun granted(ctx: Context): Set<String> = try {
        if (isAvailable(ctx)) HealthConnectClient.getOrCreate(ctx).permissionController.getGrantedPermissions() else emptySet()
    } catch (e: Exception) {
        emptySet()
    }

    suspend fun hasPermission(ctx: Context): Boolean = isConnected(ctx) && granted(ctx).containsAll(PERMISSIONS)

    /** True when some of the extra kinds (sleep, heart rate, weight…) are not allowed yet. */
    suspend fun missingExtras(ctx: Context): Boolean = !granted(ctx).containsAll(ALL_PERMISSIONS)

    // ---------- what was read, per day ----------

    /** One day's readings. Null means Health Connect had nothing for that day. */
    data class Day(
        val distanceM: Double? = null,
        val activeKcal: Double? = null,
        val exerciseMin: Int? = null,
        val sleepMin: Int? = null,
        val avgHr: Int? = null,
        val restingHr: Int? = null
    )

    private fun read(ctx: Context, uid: String, zone: ZoneId, key: String): JSONObject =
        runCatching { JSONObject(prefs(ctx, uid, zone).getString(key, "{}") ?: "{}") }.getOrDefault(JSONObject())

    internal fun dailySteps(ctx: Context, uid: String, zone: ZoneId): JSONObject = read(ctx, uid, zone, KEY_STEPS)

    internal fun steps(ctx: Context, uid: String, day: DailySteps.Day): Long? =
        dailySteps(ctx, uid, day.zone).optLong(day.key, -1).takeIf { it >= 0 }

    fun day(ctx: Context, key: String = dayKey(), expectedUid: String? = null): Day {
        val uid = StepTracker.session(ctx)?.uid?.takeIf { expectedUid == null || expectedUid == it } ?: return Day()
        val o = read(ctx, uid, ZoneId.systemDefault(), KEY_DAILY).optJSONObject(key) ?: return Day()
        fun d(k: String) = if (o.has(k)) o.optDouble(k) else null
        fun i(k: String) = if (o.has(k)) o.optInt(k) else null
        return Day(d("m"), d("kcal"), i("ex"), i("sleep"), i("hr"), i("rhr"))
    }

    /** When the main sleep that ended on each of the last [days] days began and ended, in the clock of [zone]. Days without one are left out. */
    internal fun nights(ctx: Context, expectedUid: String, today: LocalDate, zone: ZoneId, days: Int): List<SleepTimes.Night> {
        val uid = StepTracker.session(ctx)?.uid?.takeIf { it == expectedUid } ?: return emptyList()
        val store = read(ctx, uid, zone, KEY_DAILY)
        fun minute(ms: Long) = Instant.ofEpochMilli(ms).atZone(zone).let { it.hour * 60 + it.minute }
        return (0 until days).mapNotNull { i ->
            val date = today.minusDays(i.toLong())
            val o = store.optJSONObject(DailySteps.Day(date, zone).key)?.takeIf { it.has("bed") && it.has("wake") } ?: return@mapNotNull null
            SleepTimes.Night(date, minute(o.optLong("bed")), minute(o.optLong("wake")), stages = SleepStages.read(o.optString("stages")))
        }
    }

    /** The apps Health Connect counted for a day (it already removes overlap between them), by readable name. */
    fun sources(ctx: Context, expectedUid: String, key: String = dayKey()): List<String> {
        val uid = StepTracker.session(ctx)?.uid?.takeIf { it == expectedUid && isConnected(ctx) } ?: return emptyList()
        val arr = read(ctx, uid, ZoneId.systemDefault(), KEY_DAILY).optJSONObject(key)?.optJSONArray("src") ?: return emptyList()
        val pm = ctx.packageManager
        return (0 until arr.length()).map { arr.optString(it) }.filter { it.isNotBlank() && it != ctx.packageName }.map { pkg ->
            try { pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString() } catch (_: Exception) { pkg }
        }.distinct()
    }

    /** The latest weight in Health Connect and when it was measured. */
    fun latestWeight(ctx: Context, expectedUid: String): Pair<Double, Long>? {
        val uid = StepTracker.session(ctx)?.uid?.takeIf { it == expectedUid } ?: return null
        val o = read(ctx, uid, ZoneId.systemDefault(), KEY_WEIGHT)
        return if (o.has("kg")) o.optDouble("kg") to o.optLong("at") else null
    }

    /** Refreshes absolute daily buckets. Health Connect resolves overlaps among its own step sources. */
    suspend fun sync(ctx: Context, days: Int = 30): Long? {
        val session = StepTracker.session(ctx) ?: return null
        return syncMutex.withLock {
            syncAccount(ctx, session, days)
        }
    }

    private suspend fun syncAccount(ctx: Context, session: DailySteps.Session, days: Int): Long? {
        if (!isConnected(ctx) || !isAvailable(ctx) || StepTracker.session(ctx) != session) return null
        val allowed = granted(ctx)
        val zone = ZoneId.systemDefault()
        val today = LocalDate.now(zone)
        val p = prefs(ctx, session.uid, zone)
        if (!allowed.containsAll(PERMISSIONS)) {
            StepTracker.forSession(ctx, session) {
                p.edit().remove(KEY_STEPS).remove(KEY_DAILY).remove(KEY_WEIGHT).remove(KEY_BACKFILLED).remove(KEY_LAST_READ).apply()
                StepTracker.refresh(ctx)
            }
            return null
        }
        val client = HealthConnectClient.getOrCreate(ctx)
        fun can(r: kotlin.reflect.KClass<out androidx.health.connect.client.records.Record>) = HealthPermission.getReadPermission(r) in allowed

        val dates = DailySteps.endingOn(DailySteps.Day(today, zone), days.coerceIn(1, 30))
        val end = today.plusDays(1).atStartOfDay(zone).toInstant()
        val metrics = buildSet<AggregateMetric<*>> {
            add(StepsRecord.COUNT_TOTAL)
            if (can(DistanceRecord::class)) add(DistanceRecord.DISTANCE_TOTAL)
            if (can(ActiveCaloriesBurnedRecord::class)) add(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)
            if (can(ExerciseSessionRecord::class)) add(ExerciseSessionRecord.EXERCISE_DURATION_TOTAL)
            if (can(HeartRateRecord::class)) add(HeartRateRecord.BPM_AVG)
            if (can(RestingHeartRateRecord::class)) add(RestingHeartRateRecord.BPM_AVG)
        }
        val totals = dailySteps(ctx, session.uid, zone)
        val store = read(ctx, session.uid, zone, KEY_DAILY)
        val todayKey = dates.last().key
        val priorBackfill = p.getString(KEY_BACKFILLED, null)
        var backfilled = priorBackfill
        if (priorBackfill == null || priorBackfill < DailySteps.Day(today.minusDays(7), zone).key) {
            val historical = DailySteps.endingOn(dates.first().let { DailySteps.Day(it.date.minusDays(1), zone) }, 366 - dates.size)
            try {
                val groups = aggregateDays(client, historical, setOf(StepsRecord.COUNT_TOTAL))
                // An unavailable history range must not overwrite cached days we can no longer read.
                for (group in groups) {
                    val key = DailySteps.day(group.startTime.toEpochMilli(), zone).key
                    group.result[StepsRecord.COUNT_TOTAL]?.takeIf { it >= 0 }?.let { totals.put(key, it) }
                }
            } catch (e: CancellationException) { throw e } catch (_: Exception) {
                // Some Android versions restrict access to the days before Health Connect was granted.
            }
            backfilled = todayKey
        }
        // Sleep is read on its own below. When that fails, what the phone already has stays.
        val sleepBefore = dates.mapNotNull { d -> store.optJSONObject(d.key)?.takeIf { it.has("sleep") }?.let { d.key to it } }
        for (day in dates) {
            totals.remove(day.key)
            store.remove(day.key)
        }
        for (group in aggregateDays(client, dates, metrics)) {
            val key = DailySteps.day(group.startTime.toEpochMilli(), zone).key
            val o = JSONObject()
            group.result[StepsRecord.COUNT_TOTAL]?.takeIf { it >= 0 }?.let { totals.put(key, it) }
            group.result[DistanceRecord.DISTANCE_TOTAL]?.let { o.put("m", it.inMeters) }
            group.result[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.let { o.put("kcal", it.inKilocalories) }
            group.result[ExerciseSessionRecord.EXERCISE_DURATION_TOTAL]?.let { o.put("ex", it.toMinutes().toInt()) }
            group.result.dataOrigins.map { it.packageName }.distinct().sorted().takeIf { it.isNotEmpty() }
                ?.let { o.put("src", org.json.JSONArray(it)) }
            group.result[HeartRateRecord.BPM_AVG]?.let { o.put("hr", it.toInt()) }
            group.result[RestingHeartRateRecord.BPM_AVG]?.let { o.put("rhr", it.toInt()) }
            if (o.length() > 0) store.put(key, o)
        }
        if (can(SleepSessionRecord::class)) {
            try {
                val sleeps = client.readRecords(ReadRecordsRequest(SleepSessionRecord::class,
                    TimeRangeFilter.between(dates.first().date.minusDays(1).atStartOfDay(zone).toInstant(), end))).records
                val distinct = HealthMath.distinctSleepIntervals(
                    sleeps.map { HealthMath.HealthInterval(it.startTime.toEpochMilli(), it.endTime.toEpochMilli()) }
                )
                val awake = sleeps.flatMap { it.stages }.filter { it.stage in AWAKE_STAGES }
                    .map { HealthMath.HealthInterval(it.startTime.toEpochMilli(), it.endTime.toEpochMilli()) }
                val staged = sleeps.map { r -> r.stages.map { SleepStages.Part(stageKind(it.stage), it.startTime.toEpochMilli(), it.endTime.toEpochMilli()) } }
                val byDay = distinct.groupBy { DailySteps.day(it.end, zone).key }
                for (day in dates) {
                    val readings = byDay[day.key] ?: continue
                    val o = store.optJSONObject(day.key) ?: JSONObject()
                    o.put("sleep", readings.sumOf { HealthMath.asleepMillis(it, awake) } / 60_000)
                    // Start and end of the longest sleep, for the usual times.
                    SleepTimes.main(readings)?.let { night ->
                        o.put("bed", night.start).put("wake", night.end)
                        SleepStages.of(night, staged)?.let { o.put("stages", it.kept()) }
                    }
                    store.put(day.key, o)
                }
            } catch (e: CancellationException) { throw e } catch (_: Exception) {
                for ((key, old) in sleepBefore) {
                    val o = store.optJSONObject(key) ?: JSONObject()
                    for (k in listOf("sleep", "bed", "wake")) if (old.has(k)) o.put(k, old.optLong(k))
                    if (old.has("stages")) o.put("stages", old.optString("stages"))
                    store.put(key, o)
                }
            }
        }
        val weight = if (can(WeightRecord::class)) {
            val cached = read(ctx, session.uid, zone, KEY_WEIGHT)
            val now = Instant.now()
            try {
                val since = now.minus(Duration.ofDays(if (cached.has("kg")) 30 else 365))
                val w = client.readRecords(ReadRecordsRequest(WeightRecord::class, TimeRangeFilter.between(since, now), ascendingOrder = false, pageSize = 10))
                    .records.maxByOrNull { it.time }
                w?.let { JSONObject().put("kg", it.weight.inKilograms).put("at", it.time.toEpochMilli()) } ?: cached
            } catch (e: CancellationException) { throw e } catch (_: Exception) { cached }
        } else null
        if (ZoneId.systemDefault() != zone || LocalDate.now(zone) != today) return null
        return StepTracker.forSession(ctx, session) {
            totals.keys().asSequence().toList().sorted().dropLast(366).forEach { totals.remove(it) }
            store.keys().asSequence().toList().sorted().dropLast(124).forEach { store.remove(it) }
            p.edit().putString(KEY_STEPS, totals.toString()).putString(KEY_DAILY, store.toString())
                .putString(KEY_WEIGHT, weight?.toString()).putString(KEY_BACKFILLED, backfilled)
                .putLong(KEY_LAST_READ, System.currentTimeMillis()).apply()
            StepTracker.refresh(ctx)
            totals.optLong(DailySteps.Day(today, zone).key, -1).takeIf { it >= 0 }
        }
    }

    private suspend fun aggregateDays(
        client: HealthConnectClient,
        dates: List<DailySteps.Day>,
        metrics: Set<AggregateMetric<*>>
    ): List<AggregationResultGroupedByDuration> {
        // Group adjacent equal-length days and query DST transition days in their own buckets.
        val end = dates.last().let { it.date.plusDays(1).atStartOfDay(it.zone).toInstant() }
        val boundaries = dates.map { it.date.atStartOfDay(it.zone).toInstant() } + end
        val result = mutableListOf<AggregationResultGroupedByDuration>()
        var first = 0
        while (first < dates.size) {
            var last = first + 1
            val length = Duration.between(boundaries[first], boundaries[last])
            while (last < dates.size && Duration.between(boundaries[last], boundaries[last + 1]) == length) last++
            if (!length.isZero) {
                result += client.aggregateGroupByDuration(
                    AggregateGroupByDurationRequest(metrics, TimeRangeFilter.between(boundaries[first], boundaries[last]), length)
                )
            }
            first = last
        }
        return result
    }

}
