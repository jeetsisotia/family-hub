package com.familyhub.app.fitness

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.familyhub.app.work.Notifier
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** One recording of one account. [id] is also the id of the saved workout, so saving twice writes one record. */
data class RouteRecording(val uid: String, val id: Long, val track: RouteTrack, val clock: RunClock = RunClock(), val gpsOff: Boolean = false,
    /** The person chose to keep the route on this phone. [routeLost] = part of it could not be written. */
    val keep: Boolean = false, val routeLost: Boolean = false,
    /** Not paused by the person: the phone closed the app or its service while it recorded. */
    val stopped: Boolean = false)

/**
 * The walk, run or ride being recorded. It is separate from family location sharing: nothing is sent, and only totals (distance, time, climb,
 * time per kilometre) are kept on this phone until the person saves or deletes the recording. Positions are written only if the person switched that on; see RouteStore.
 * All calls come from the main thread.
 */
object RouteRecorder {
    private const val PREFS = "route_recording"
    private val current = MutableStateFlow<RouteRecording?>(null)
    val state: StateFlow<RouteRecording?> = current
    private var login: String? = null
    /** The service has shown its notification. Android ends an app whose service is stopped before that. */
    internal var up = false

    private fun now() = SystemClock.elapsedRealtime()
    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    fun running(uid: String) = current.value?.let { it.uid == uid && it.clock.running } == true
    /** Some tablets have no GPS receiver; then there is nothing to measure with. */
    fun hasGps(ctx: Context) = runCatching { LocationManager.GPS_PROVIDER in ctx.getSystemService(LocationManager::class.java)!!.allProviders }.getOrDefault(false)
    fun precise(ctx: Context) = ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

    /** Brings back an unfinished recording, paused. The time while the app was not running is not in it. */
    fun load(ctx: Context, uid: String) {
        if (current.value?.uid == uid) return
        if (current.value?.clock?.running == true) pause(ctx)
        val p = prefs(ctx)
        val track = RouteTrack.decode(p.getString("t_$uid", null))
        val id = p.getLong("i_$uid", 0L)
        current.value = if (track == null || id == 0L) null else {
            val keep = RouteStore.keeps(ctx, uid, id)
            // The time never goes back behind a place that is already written.
            val end = if (keep) RouteStore.end(ctx, uid, id) else 0L
            RouteRecording(uid, id, track, RunClock(null, maxOf(p.getLong("ms_$uid", 0L), end)), keep = keep, stopped = p.getBoolean("run_$uid", false))
        }
    }

    /** Starts or goes on. Call only while the app is on screen (Android requires that for location). False = Android refused. */
    fun start(ctx: Context, uid: String, kind: RouteKind): Boolean {
        load(ctx, uid)
        val r = current.value ?: RouteRecording(uid, System.currentTimeMillis(), RouteTrack(kind)).let { n ->
            if (!RouteStore.on(ctx, uid)) n else RouteStore.begin(ctx, uid, n.id, kind).let { ok -> n.copy(keep = ok, routeLost = !ok) }
        }
        if (r.clock.running) return true
        login = FirebaseAuth.getInstance().currentUser?.uid
        current.value = r.copy(clock = r.clock.start(now()), gpsOff = false, stopped = false)
        save(ctx)
        return try {
            ContextCompat.startForegroundService(ctx, Intent(ctx, RouteService::class.java)); true
        } catch (e: Exception) {
            Log.w("RouteRecorder", "Could not start recording", e)
            pause(ctx); false
        }
    }

    fun pause(ctx: Context, byPhone: Boolean = false) {
        val r = current.value ?: return
        if (r.clock.running) {
            val c = r.clock.pause(now())
            current.value = r.copy(clock = c, track = r.track.pause(c.banked), gpsOff = false, stopped = byPhone)
            save(ctx)
        }
        stopService(ctx)
    }

    /** The newest save that was started; an older one that ends later says nothing. */
    private var newestSave: RouteRecording? = null
    fun newest(r: RouteRecording) = newestSave === r

    /** A save has started. It can wait for a connection for days, also after the app was closed, so this is remembered. */
    fun saving(ctx: Context, r: RouteRecording) { newestSave = r; prefs(ctx).edit().putLong("s_${r.uid}", r.id).apply() }

    /** This recording is, or will be, in the workout log. Deleting it must take it out there too. */
    fun inLog(ctx: Context, r: RouteRecording) = prefs(ctx).getLong("s_${r.uid}", 0L) == r.id

    /**
     * [saved] is in the workout log. Without a connection that answer can come much later, when the person has gone on recording or
     * has started something new: then nothing is touched. False = the recording has moved on; its next save writes the same workout.
     */
    fun saved(ctx: Context, saved: RouteRecording): Boolean {
        val r = current.value?.takeIf { it.uid == saved.uid }
        val p = prefs(ctx)
        val same = if (r != null) r.id == saved.id && r.clock == saved.clock
            else p.getLong("i_${saved.uid}", 0L) == saved.id && p.getLong("ms_${saved.uid}", 0L) == saved.clock.banked
        if (!same) return false
        if (saved.keep) RouteStore.finish(ctx, saved.uid, saved.id, saved.track.meters, saved.clock.banked)
        forget(ctx, saved.uid)
        return true
    }

    /** The person deletes the recording; its route goes too. False = the route file is still there. */
    fun delete(ctx: Context, uid: String): Boolean {
        val r = current.value?.takeIf { it.uid == uid }
        if (r != null && !RouteStore.delete(ctx, uid, r.id)) return false
        forget(ctx, uid)
        return true
    }

    private fun forget(ctx: Context, uid: String) {
        if (current.value?.uid == uid) { current.value = null; stopService(ctx) }
        prefs(ctx).edit().remove("t_$uid").remove("i_$uid").remove("ms_$uid").remove("run_$uid").remove("s_$uid").apply()
    }

    /** Not up yet: it sees by itself that nothing is running and ends. */
    private fun stopService(ctx: Context) { if (up) { up = false; ctx.stopService(Intent(ctx, RouteService::class.java)) } }

    internal fun fix(ctx: Context, l: Location) {
        val r = current.value ?: return
        val since = r.clock.since ?: return
        val at = l.elapsedRealtimeNanos / 1_000_000
        // A position from before the start is not part of the way.
        if (at < since || !l.hasAccuracy()) return
        val f = RouteFix(l.latitude, l.longitude, l.accuracy.toDouble(), at, if (l.hasSpeed()) l.speed.toDouble() else null, hpa(at))
        val active = r.clock.elapsed(at)
        val track = r.track.add(f, active)
        val place = track.place
        val fresh = r.keep && place != null && place != r.track.place
        val written = !fresh || RouteStore.add(ctx, r.uid, r.id, RoutePoint(place!!.lat, place.lng, active, track.meters > r.track.meters))
        current.value = r.copy(track = track, gpsOff = false, routeLost = r.routeLost || !written)
        // The totals keep up with the written places, also if the app is killed.
        if (fresh) save(ctx)
    }

    private var pressure = 0.0
    private var pressureAt = 0L
    internal fun pressure(hpa: Double, at: Long) { pressure = hpa; pressureAt = at }
    /** Only a reading from the same moment: the sensor is silent while the phone sleeps. */
    private fun hpa(at: Long): Double? = pressure.takeIf { it > 0 && kotlin.math.abs(at - pressureAt) <= 5_000L }

    internal fun gps(off: Boolean) { current.value = current.value?.copy(gpsOff = off) }

    /** Another person signed in, or this one signed out: their recording is paused and waits for them. */
    internal fun loginChanged() = FirebaseAuth.getInstance().currentUser?.uid != login

    internal fun save(ctx: Context) {
        val r = current.value ?: return
        prefs(ctx).edit().putString("t_${r.uid}", r.track.encode()).putLong("i_${r.uid}", r.id).putLong("ms_${r.uid}", r.clock.elapsed(now()))
            .putBoolean("run_${r.uid}", r.clock.running || r.stopped).apply()
    }
}

/** Reads the GPS while a recording runs, with a notification that stays visible and a Pause button. */
class RouteService : Service() {
    companion object {
        private const val NOTIFICATION_ID = 4411
        private const val ACTION_PAUSE = "com.familyhub.app.fitness.PAUSE_ROUTE"
        private const val EVERY_MS = 15_000L
    }

    private val handler = Handler(Looper.getMainLooper())
    private var listening = false
    private val listener = object : LocationListener {
        override fun onLocationChanged(location: Location) = RouteRecorder.fix(this@RouteService, location)
        override fun onProviderEnabled(provider: String) = RouteRecorder.gps(off = false)
        override fun onProviderDisabled(provider: String) = RouteRecorder.gps(off = true)
        @Deprecated("Deprecated in Java")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    }
    private val air = object : SensorEventListener {
        override fun onSensorChanged(e: SensorEvent) = RouteRecorder.pressure(e.values[0].toDouble(), e.timestamp / 1_000_000)
        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
    }
    private val tick = object : Runnable {
        override fun run() {
            val r = RouteRecorder.state.value
            if (r == null || !r.clock.running || RouteRecorder.loginChanged() || !RouteRecorder.precise(this@RouteService)) { RouteRecorder.pause(this@RouteService); stopSelf(); return }
            RouteRecorder.save(this@RouteService)
            getSystemService(android.app.NotificationManager::class.java)?.notify(NOTIFICATION_ID, build(r))
            handler.postDelayed(this, EVERY_MS)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val r = RouteRecorder.state.value
        // Enter the foreground first in every case: Android stops an app whose foreground service never does.
        try {
            val n = build(r)
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) else startForeground(NOTIFICATION_ID, n)
            RouteRecorder.up = true
        } catch (e: Exception) {
            Log.w("RouteService", "Foreground start refused", e)
            RouteRecorder.pause(this); stopSelf()
            return START_NOT_STICKY
        }
        if (intent?.action == ACTION_PAUSE || r == null || !r.clock.running || !listen()) {
            RouteRecorder.pause(this); stopSelf()
            return START_NOT_STICKY
        }
        handler.removeCallbacks(tick); handler.postDelayed(tick, EVERY_MS)
        return START_NOT_STICKY
    }

    @SuppressLint("MissingPermission")
    private fun listen(): Boolean {
        if (listening) return true
        if (!RouteRecorder.precise(this)) return false
        return try {
            // Only the GPS: positions from mobile masts and Wi-Fi are too rough to measure a way.
            getSystemService(LocationManager::class.java)!!.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1_000L, 0f, listener, Looper.getMainLooper())
            listening = true
            getSystemService(SensorManager::class.java)?.let { sm -> sm.getDefaultSensor(Sensor.TYPE_PRESSURE)?.let { sm.registerListener(air, it, 1_000_000) } }
            true
        } catch (e: Exception) { Log.w("RouteService", "No GPS on this phone", e); false }
    }

    override fun onDestroy() {
        handler.removeCallbacks(tick)
        try { getSystemService(LocationManager::class.java)?.removeUpdates(listener) } catch (_: Exception) { }
        getSystemService(SensorManager::class.java)?.unregisterListener(air)
        // Android stopped the service itself: the clock must not run on without a distance.
        // (After a pause it is already "not up"; a new start then belongs to the next service.)
        if (RouteRecorder.up) { RouteRecorder.up = false; RouteRecorder.pause(this, byPhone = true) }
        super.onDestroy()
    }

    private fun build(r: RouteRecording?): Notification {
        Notifier.ensureChannels(this)
        val pause = PendingIntent.getService(this, 4412, Intent(this, RouteService::class.java).setAction(ACTION_PAUSE), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val b = NotificationCompat.Builder(this, Notifier.CH_WORKOUT)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle(when (r?.track?.kind) { RouteKind.RUN -> "Recording your run"; RouteKind.RIDE -> "Recording your ride"; else -> "Recording your walk" })
            .setContentText(RouteTrack.km(r?.track?.meters ?: 0.0) + if (r?.gpsOff == true) ", location is switched off" else "")
            .setOngoing(true).setOnlyAlertOnce(true).setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(Notifier.openApp(this, "gym", 4413))
            .addAction(0, "Pause", pause)
        // Android counts the time in the notification itself.
        r?.clock?.takeIf { it.running }?.let { b.setUsesChronometer(true).setShowWhen(true).setWhen(System.currentTimeMillis() - it.elapsed(SystemClock.elapsedRealtime())) }
        return b.build()
    }
}
