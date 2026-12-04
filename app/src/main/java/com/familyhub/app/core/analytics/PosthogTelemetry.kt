package com.familyhub.app.core.analytics

import android.content.Context
import com.familyhub.app.BuildConfig
import com.familyhub.app.core.security.AccountScope
import com.posthog.PersonProfiles
import com.posthog.PostHog
import com.posthog.PostHogEvent
import com.posthog.android.PostHogAndroid
import com.posthog.android.PostHogAndroidConfig
import java.io.File

/**
 * Optional anonymous technical diagnostics through PostHog (PR #117: ON HOLD, in no release).
 *
 * Inert by default. The SDK is never set up, so it makes no network request at all (not even
 * PostHog's remote-config call, which setup() makes even while opted out), unless this build
 * carries a project token AND the account signed in now has opted in on this phone. Withdrawing
 * consent shuts the SDK down and deletes its anonymous ID, device ID and queued events.
 *
 * The rules are in [DiagnosticsPolicy]; both are tested offline in tools/telemetry-test.
 * Never call PostHog directly from anywhere else (tools/telemetry-test/test_static_guards.py).
 */
object PosthogTelemetry {
    private const val KEY_GRANTED = "granted"
    private const val KEY_ACCOUNT = "account"

    private val lock = Any()

    /** Local account scope the running SDK belongs to; null when it is not set up. */
    @Volatile
    private var startedFor: String? = null

    private val token: String get() = BuildConfig.POSTHOG_PROJECT_TOKEN
    private val host: String get() = BuildConfig.POSTHOG_HOST
    private fun configured(): Boolean = DiagnosticsPolicy.isConfigured(token, host)

    /** App start. Sets nothing up unless the signed-in account opted in earlier on this phone. */
    fun initialize(context: Context, currentUid: () -> String?) {
        runCatching {
            if (!configured()) return
            val consent = readConsent(context) ?: return
            val accountKey = currentUid()?.let(AccountScope::key)
            if (DiagnosticsPolicy.mayStart(true, consent, accountKey)) start(context, accountKey!!)
        }
    }

    /** Whether the signed-in account has opted in on this phone (for a Settings switch). */
    fun hasConsent(context: Context, uid: String?): Boolean =
        DiagnosticsPolicy.mayStart(true, readConsent(context), uid?.let(AccountScope::key))

    /**
     * The Settings switch. On needs a signed-in account. Off, or no account, removes the consent
     * record, shuts the SDK down and deletes everything it stored on this phone.
     */
    fun setDiagnosticsConsent(context: Context, uid: String?, enabled: Boolean) {
        val accountKey = uid?.let(AccountScope::key)
        if (enabled && DiagnosticsPolicy.mayGrant(accountKey)) {
            writeConsent(context, accountKey!!)
            if (configured()) start(context, accountKey)
        } else {
            clearConsent(context)
            stop(context)
        }
    }

    /**
     * Metadata only: provider, success and a coarse latency bucket. Never pass a prompt, reply,
     * key or error text. Does nothing unless the SDK runs for the account signed in now; if the
     * account changed or signed out, the SDK is shut down and its local data deleted instead.
     */
    fun aiRequestCompleted(context: Context, uid: String?, provider: String, succeeded: Boolean, latencyMs: Long) {
        val running = startedFor ?: return
        if (running != uid?.let(AccountScope::key)) {
            stop(context)
            return
        }
        val properties = DiagnosticsPolicy.aiRequestCompleted(provider, succeeded, latencyMs) ?: return
        PostHog.capture(DiagnosticsPolicy.AI_REQUEST_COMPLETED, properties = properties)
    }

    private fun start(context: Context, accountKey: String) {
        synchronized(lock) {
            if (startedFor == accountKey) return
            if (startedFor != null) stopLocked(context)
            PostHogAndroid.setup(context.applicationContext, privacyConfig())
            startedFor = accountKey
        }
    }

    /**
     * Everything automatic is off; only allowlisted, anonymous events pass [filter].
     * posthog-android 3.38.2 has no push-token registration, log capture, interaction capture or
     * language detection; GeoIP is turned off per event by DiagnosticsPolicy ($geoip_disable).
     * Moving to 4.x needs the 4.x switches too: capturePushNotificationSubscriptions = false (it
     * would send the Firebase messaging token), capturePushNotificationOpened, captureElementInteractions,
     * captureRageClicks, captureDeadClicks and detectAppLanguage = false, persistOptOut = false,
     * disableGeoIp = true, errorTrackingConfig.captureNativeCrashes = false and logs.addBeforeSend { null }.
     */
    internal fun privacyConfig(): PostHogAndroidConfig = PostHogAndroidConfig(token, host).apply {
        optOut = false // set up only after explicit opt-in
        personProfiles = PersonProfiles.NEVER
        setDefaultPersonProperties = false
        captureApplicationLifecycleEvents = false
        captureScreenViews = false
        captureDeepLinks = false
        sessionReplay = false
        surveys = false
        preloadFeatureFlags = false
        sendFeatureFlagEvent = false
        errorTrackingConfig.autoCapture = false // crash reports can contain personal text
        addBeforeSend { event -> filter(event) }
    }

    /** beforeSend: the last check before an event is queued. Returns null to drop it. */
    @Suppress("DEPRECATION")
    internal fun filter(event: PostHogEvent): PostHogEvent? {
        val clean = DiagnosticsPolicy.sanitize(
            event.event,
            event.distinctId,
            event.properties.orEmpty(),
            carriesPersonProperties = event.set != null,
        ) ?: return null
        return event.copy(properties = clean.toMutableMap(), set = null)
    }

    private fun stop(context: Context) {
        synchronized(lock) { stopLocked(context) }
    }

    private fun stopLocked(context: Context) {
        if (startedFor != null) {
            runCatching { PostHog.optOut() } // 3.38.2 stores this in its own preferences, deleted below
            runCatching { PostHog.close() }
            startedFor = null
        }
        wipeSdkStorage(context)
    }

    /** Deletes the SDK's anonymous and device IDs and any queued events (posthog-android 3.38.2 paths, plus the 4.x queue names). */
    private fun wipeSdkStorage(context: Context) {
        val app = context.applicationContext
        if (token.isNotBlank()) runCatching { app.deleteSharedPreferences(DiagnosticsPolicy.sdkPreferencesName(token)) }
        DiagnosticsPolicy.SDK_CACHE_DIRS.forEach { runCatching { File(app.cacheDir, it).deleteRecursively() } }
        runCatching { app.getDir(DiagnosticsPolicy.SDK_LEGACY_DIR, Context.MODE_PRIVATE).deleteRecursively() }
    }

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(DiagnosticsPolicy.CONSENT_PREFERENCES, Context.MODE_PRIVATE)

    private fun readConsent(context: Context): DiagnosticsPolicy.Consent? {
        val preferences = prefs(context)
        if (!preferences.getBoolean(KEY_GRANTED, false)) return null
        return DiagnosticsPolicy.Consent(true, preferences.getString(KEY_ACCOUNT, null))
    }

    private fun writeConsent(context: Context, accountKey: String) {
        prefs(context).edit().putBoolean(KEY_GRANTED, true).putString(KEY_ACCOUNT, accountKey).commit()
    }

    private fun clearConsent(context: Context) {
        prefs(context).edit().clear().commit()
    }
}
