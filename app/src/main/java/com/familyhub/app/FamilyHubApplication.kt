package com.familyhub.app

import android.app.Application
import com.familyhub.app.core.CrashLog
import com.google.firebase.FirebaseApp
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings
import dagger.hilt.android.HiltAndroidApp

@HiltAndroidApp
class FamilyHubApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        // Instant notifications: the data layer announces new records; sign-out removes this phone's token.
        com.familyhub.app.data.remote.PushHooks.announce = { f, k, id -> com.familyhub.app.push.Push.announce(f, k, id) }
        com.familyhub.app.data.remote.PushHooks.beforeSignOut = { com.familyhub.app.push.Push.unregister(this) }
        CrashLog.install(this)
        FirebaseApp.initializeApp(this)
        com.familyhub.app.calling.CallSessions.installProofStore(com.familyhub.app.notify.ConfirmedScope(this))
        com.familyhub.app.calling.CallSessions.installNotificationRedactor {
            com.familyhub.app.work.Notifier.redactScopedTray(this)
        }
        com.familyhub.app.calling.CallSessions.installWidgetRefresher {
            com.familyhub.app.widget.HomeWidgets.refreshForScopeChange(this)
        }
        com.familyhub.app.core.security.BrowserSessions.install(this)
        val settings = FirebaseFirestoreSettings.Builder()
            .setLocalCacheSettings(com.google.firebase.firestore.PersistentCacheSettings.newBuilder().build())
            .build()
        FirebaseFirestore.getInstance().firestoreSettings = settings
        // Test edition only (never published): the SDK's own log shows every watch target it opens, which the SMS end-to-end
        // run counts to measure listener and read consumption. Synthetic data only.
        if (BuildConfig.BUILD_TYPE == "smsE2e") FirebaseFirestore.setLoggingEnabled(true)
        // The SMS end-to-end setup (DemoActivity route sms_e2e) marks this install; from then on every start of the
        // process (a cold start from a notification, a deep link, a reboot) uses the local Auth/Firestore emulators of the
        // test computer, never real data. Other test runs of this edition (the QA harness) never set the mark and keep
        // choosing their own database per launch.
        if (BuildConfig.BUILD_TYPE == "smsE2e" && getSharedPreferences(com.familyhub.app.money.SmsE2e.PREFS, MODE_PRIVATE).getBoolean(com.familyhub.app.money.SmsE2e.EMULATORS, false)) {
            try { FirebaseFirestore.getInstance().useEmulator("10.0.2.2", 8080) } catch (e: Exception) { android.util.Log.w("FamilyHubApp", "firestore emulator: ${e.message}") }
            try { com.google.firebase.auth.FirebaseAuth.getInstance().useEmulator("10.0.2.2", 9099) } catch (e: Exception) { android.util.Log.w("FamilyHubApp", "auth emulator: ${e.message}") }
        }
        // The QA harness ends the app and lets an alarm start it again: that new process must reach the local test database,
        // never the real one. Debug builds only, and only for ten minutes after the fixture asked for it.
        if (BuildConfig.DEBUG && System.currentTimeMillis() - getSharedPreferences("qa_restart", MODE_PRIVATE).getLong("at", 0L) in 0L..600_000L) {
            try { FirebaseFirestore.getInstance().useEmulator("10.0.2.2", 8080) } catch (e: Exception) { android.util.Log.w("FamilyHubApp", "qa firestore: ${e.message}") }
            try { com.google.firebase.auth.FirebaseAuth.getInstance().useEmulator("10.0.2.2", 9099) } catch (e: Exception) { android.util.Log.w("FamilyHubApp", "qa auth: ${e.message}") }
        }
        // Online or offline, for the sync notice (changes made offline are kept and sent later by Firestore).
        com.familyhub.app.data.remote.SyncStatus.watch(this)
    }
}
