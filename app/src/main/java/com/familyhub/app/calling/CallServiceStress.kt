package com.familyhub.app.calling

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log

/**
 * Emulator check for the call foreground service (opened only by the sample-data test screen, never by the app itself).
 * It starts and stops CallService in the patterns that used to crash it with ForegroundServiceDidNotStartInTimeException:
 * back-to-back start/stop, a stop a few milliseconds after start, repeated starts with no live call (the service then
 * stops itself, as after an account switch), and an overlapping start/stop. Each pattern logs "CALLSTRESS <name>: DONE";
 * the smoke test fails on a crash in the log or when the app is no longer running afterwards. With the microphone
 * permission revoked, CallService.start must do nothing at all.
 */
object CallServiceStress {
    private const val TAG = "CALLSTRESS"

    fun run(ctx: Context) {
        val app = ctx.applicationContext
        val h = Handler(Looper.getMainLooper())
        var t = 0L
        fun at(delay: Long, block: () -> Unit) { t += delay; h.postDelayed(block, t) }
        Log.i(TAG, "permission mic=${androidx.core.content.ContextCompat.checkSelfPermission(app, android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED}")
        at(200) { repeat(30) { CallService.start(app, "Asha"); CallService.stop(app) }; Log.i(TAG, "rapid start-stop: DONE") }
        at(500) { repeat(20) { i -> h.postDelayed({ CallService.start(app, "Ravi"); h.postDelayed({ CallService.stop(app) }, 5) }, i * 40L) }; Log.i(TAG, "stop 5 ms after start: DONE") }
        at(1500) { repeat(5) { CallService.start(app, "Asha") }; Log.i(TAG, "repeated start with no live call: DONE") }
        at(3000) { CallService.start(app, "Asha"); CallService.start(app, "Group call"); CallService.stop(app); CallService.start(app, "Ravi"); Log.i(TAG, "overlapping start/stop: DONE") }
        at(2000) { CallService.stop(app); Log.i(TAG, "ALL DONE") }
    }
}
