package com.familyhub.app.calling

import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.familyhub.app.work.Notifier

/**
 * Keeps the microphone (and camera) allowed while a call is going on, with a visible "Call in progress"
 * notification (Android requires one). It runs only for the length of one call.
 */
class CallService : Service() {

    companion object {
        private const val NOTIFICATION_ID = 4301
        private const val EXTRA_NAME = "name"

        // Android ends the app (ForegroundServiceDidNotStartInTimeException) when a service started with
        // startForegroundService() is brought down before it has answered with startForeground(): a stopService() right
        // after a start does exactly that, because the service has not even been created yet. So a stop is held back
        // while any start command is still waiting to be delivered, and the service stops itself once it has promoted.
        private val lock = Any()
        private var waitingStarts = 0
        private var stopWanted = false

        fun start(ctx: Context, name: String) {
            // Without the microphone there is nothing to keep alive; starting would only risk a crash.
            if (ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.RECORD_AUDIO) !=
                android.content.pm.PackageManager.PERMISSION_GRANTED) return
            synchronized(lock) { waitingStarts++; stopWanted = false }
            try {
                ContextCompat.startForegroundService(
                    ctx, Intent(ctx, CallService::class.java).putExtra(EXTRA_NAME, name)
                )
            } catch (e: Exception) {
                synchronized(lock) { waitingStarts = (waitingStarts - 1).coerceAtLeast(0) }
                Log.w("CallService", "Could not start the call service", e)
            }
        }

        fun stop(ctx: Context) {
            synchronized(lock) {
                if (waitingStarts > 0) { stopWanted = true; return }
            }
            try { ctx.stopService(Intent(ctx, CallService::class.java)) } catch (_: Exception) { }
        }

        /** One start command has been delivered; true when a stop was asked for meanwhile and no other start is waiting. */
        private fun delivered(): Boolean = synchronized(lock) {
            waitingStarts = (waitingStarts - 1).coerceAtLeast(0)
            (stopWanted && waitingStarts == 0).also { if (it) stopWanted = false }
        }
    }

    private fun granted(permission: String) =
        ContextCompat.checkSelfPermission(this, permission) == android.content.pm.PackageManager.PERMISSION_GRANTED

    override fun onBind(intent: Intent?): IBinder? = null

    // Android kills the app if a service started with startForegroundService() is stopped or destroyed
    // before it calls startForeground() (a call that ends right after it starts, an account switch, a
    // missing permission). onCreate always runs before any such stop, so it promotes the service at once
    // with a notification that names nobody; onStartCommand then adds the peer name only if it is still valid.
    override fun onCreate() {
        super.onCreate()
        promote(build(""))
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Every startForegroundService() call, also one to a service that is already running, must be answered by a
        // startForeground() call, or Android ends the app with ForegroundServiceDidNotStartInTimeException. So promote
        // first, with the peer name only when the call is still valid (an old command after an account change must
        // neither expose its former peer nor keep a newer call alive), and only then decide whether to stop.
        val name = currentCallForegroundName()
        val inForeground = promote(build(name.orEmpty()))
        val stopAsked = delivered()
        // stopSelfResult only stops when no newer start command is waiting, so a later command is still answered.
        if (name == null || !inForeground || stopAsked) stopSelfResult(startId)
        return START_NOT_STICKY
    }

    /** Returns true when the service is in the foreground. Never throws. */
    private fun promote(n: Notification): Boolean = try {
        if (Build.VERSION.SDK_INT >= 30) {
            // Android 14+ refuses a foreground type whose permission is missing, so a voice call
            // without camera access must not ask for the camera type (AR-05).
            val type = callForegroundTypes(
                mic = granted(android.Manifest.permission.RECORD_AUDIO),
                camera = granted(android.Manifest.permission.CAMERA),
            )
            if (type == 0) {
                Log.w("CallService", "No microphone permission; not keeping the call in the background")
                false
            } else { startForeground(NOTIFICATION_ID, n, type); true }
        } else { startForeground(NOTIFICATION_ID, n); true }
    } catch (e: Exception) {
        // Without the foreground service the call still works while the app is on screen.
        Log.w("CallService", "Foreground start refused", e)
        false
    }

    override fun onDestroy() {
        try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) { }
        super.onDestroy()
    }

    private fun build(name: String): Notification {
        Notifier.ensureChannels(this)
        return NotificationCompat.Builder(this, Notifier.CH_CALLS)
            .setSmallIcon(android.R.drawable.sym_action_call)
            .setContentTitle("Call in progress")
            .setContentText(if (name.isBlank()) "SARAH AI call" else "Call with $name")
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(Notifier.openApp(this, "calls", 4302))
            .build()
    }
}

/** Foreground service types a call may claim: only those whose permission is granted. 0 means none. */
@androidx.annotation.RequiresApi(30)
internal fun callForegroundTypes(mic: Boolean, camera: Boolean): Int {
    if (!mic) return 0
    var type = ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
    if (camera) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
    return type
}
