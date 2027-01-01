package com.familyhub.app.health

import android.app.Notification
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.content.Intent
import android.content.pm.ServiceInfo
import android.app.KeyguardManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.familyhub.app.work.Notifier
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions

/**
 * Keeps the step sensor registered while the phone is in use, so steps are counted all day.
 * Shows a quiet, low-priority notification with today's total (Android requires one).
 */
class StepService : Service(), SensorEventListener {

    companion object {
        private const val NOTIFICATION_ID = 4201
        private const val SYNC_EVERY_MS = 15 * 60_000L

        fun start(ctx: Context) {
            if (!StepTracker.isSupported(ctx) || !StepTracker.hasPermission(ctx)) return
            try {
                ContextCompat.startForegroundService(ctx, Intent(ctx, StepService::class.java))
            } catch (e: Exception) {
                Log.w("StepService", "Could not start step counting", e)
            }
        }

        fun stop(ctx: Context) {
            ctx.stopService(Intent(ctx, StepService::class.java))
        }

        /** Saves sensor totals. Manual water deltas sync separately, without overwriting web edits. */
        fun sync(ctx: Context) {
            val session = StepTracker.session(ctx) ?: return
            StepTracker.forSession(ctx, session) {
                StepTracker.refresh(ctx)
                val snapshot = StepTracker.activity.value
                val steps = snapshot.steps ?: return@forSession
                val db = FirebaseFirestore.getInstance()
                val now = System.currentTimeMillis()
                val week = StepTracker.lastDays(ctx, 7, now).sumOf { it.second }
                val uid = session.uid
                val day = snapshot.day
                val goal = StepTracker.goal(ctx)
                db.collection("users").document(uid).collection("activity").document(day).set(
                    mapOf("day" to day, "dailyStepCount" to steps, "dailyStepGoal" to goal, "stepsUpdatedAt" to now),
                    SetOptions.merge()
                )
                for (family in StepTracker.families(ctx)) {
                    if (!StepTracker.shareWithFamily(ctx, uid, family)) continue
                    db.collection("families").document(family).collection("members").document(uid)
                        .update(mapOf("dailyStepCount" to steps, "dailyStepDate" to day, "weeklyStepCount" to week))
                        .addOnFailureListener { Log.w("StepService", "member card update failed", it) }
                }
            }
        }
    }

    private var sensorManager: SensorManager? = null
    private var lastSync = 0L
    private var lastNotified = 0L
    private var clockReceiverRegistered = false
    private val clockReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            StepTracker.refresh(context)
            HealthNotification.refresh(context)
            if (intent.action == Intent.ACTION_TIME_TICK) PhoneSleepStore.remind(context)
        }
    }
    /** For the sleep estimate, if the person turned it on: only when the phone is unlocked and goes dark, never what is used. */
    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.action) {
                Intent.ACTION_USER_PRESENT -> PhoneSleepStore.note(context, PhoneSleep.Kind.USE)
                // Lit by a message the phone is still locked. Without a lock, or just after it went dark, this is the pickup itself.
                Intent.ACTION_SCREEN_ON -> if (!locked()) PhoneSleepStore.note(context, PhoneSleep.Kind.USE)
                Intent.ACTION_SCREEN_OFF, Intent.ACTION_SHUTDOWN -> PhoneSleepStore.note(context, PhoneSleep.Kind.OFF)
            }
        }
    }
    private fun locked() = (getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)?.isKeyguardLocked != false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        Notifier.ensureChannels(this)
        val n = buildNotification(StepTracker.today(this))
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
            } else {
                startForeground(NOTIFICATION_ID, n)
            }
        } catch (e: Exception) {
            Log.w("StepService", "Foreground start refused", e)
            stopSelf()
            return
        }
        val sm = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        val sensor = sm?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
        if (sm == null || sensor == null || !StepTracker.hasPermission(this)) {
            stopSelf()
            return
        }
        sensorManager = sm
        val clockChanges = IntentFilter().apply {
            addAction(Intent.ACTION_TIME_TICK)
            addAction(Intent.ACTION_TIME_CHANGED)
            addAction(Intent.ACTION_TIMEZONE_CHANGED)
            addAction(Intent.ACTION_DATE_CHANGED)
        }
        ContextCompat.registerReceiver(this, clockReceiver, clockChanges, ContextCompat.RECEIVER_NOT_EXPORTED)
        ContextCompat.registerReceiver(this, screenReceiver, IntentFilter().apply {
            addAction(Intent.ACTION_USER_PRESENT); addAction(Intent.ACTION_SCREEN_ON); addAction(Intent.ACTION_SCREEN_OFF); addAction(Intent.ACTION_SHUTDOWN)
        }, ContextCompat.RECEIVER_NOT_EXPORTED)
        clockReceiverRegistered = true
        PhoneSleepStore.note(this, PhoneSleep.Kind.START)
        if ((getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isInteractive == true && !locked()) PhoneSleepStore.note(this, PhoneSleep.Kind.USE)
        // Readings are batched for up to a minute to save battery.
        sm.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL, 60_000_000)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!StepTracker.isEnabled(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (event.sensor.type != Sensor.TYPE_STEP_COUNTER) return
        val count = event.values[0]
        if (!count.isFinite() || count < 0) return
        StepTracker.record(this, count.toLong(), event.timestamp)
        val now = System.currentTimeMillis()
        if (now - lastNotified > 60_000L) {
            lastNotified = now
            try {
                NotificationManagerCompat.from(this).notify(NOTIFICATION_ID, buildNotification(StepTracker.today(this)))
            } catch (e: SecurityException) {
                // Notifications are off; counting continues.
            }
        }
        if (now - lastSync > SYNC_EVERY_MS) {
            lastSync = now
            sync(this)
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    override fun onDestroy() {
        sensorManager?.unregisterListener(this)
        if (clockReceiverRegistered) { unregisterReceiver(clockReceiver); unregisterReceiver(screenReceiver) }
        super.onDestroy()
    }

    private fun buildNotification(steps: Long): Notification = HealthNotification.build(this, steps)
}
