import android.content.Context
import android.content.SharedPreferences
import com.familyhub.app.BuildConfig
import com.familyhub.app.core.analytics.DiagnosticsPolicy
import com.familyhub.app.core.analytics.PosthogTelemetry
import com.familyhub.app.core.security.AccountScope
import com.posthog.PersonProfiles
import com.posthog.PostHog
import com.posthog.PostHogEvent
import com.posthog.android.PostHogAndroid
import com.posthog.logs.PostHogLogRecord
import java.io.File
import java.nio.file.Files

// Consent flow of the real PosthogTelemetry against posthog-android 4.2.4 test doubles (stubs/).
// setup() is where the real SDK starts making network requests, so "no setup" means "nothing sent".

private var failures = 0
private var checks = 0
private fun check(name: String, ok: Boolean) {
    checks++
    if (!ok) { failures++; println("FAIL: $name") }
}

private const val TOKEN = "phc_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg"
private const val UID_A = "uidJeetA1b2C3d4E5f6G7h8"
private const val UID_B = "uidRiyaZ9y8X7w6V5u4T3s2"
private const val ANON = "019393a2-7c1e-7d5e-9f3a-2b6c8d0e1f2a"

private class MemoryPreferences : SharedPreferences {
    val values = mutableMapOf<String, Any?>()
    override fun getBoolean(key: String, defValue: Boolean) = values[key] as? Boolean ?: defValue
    override fun getString(key: String, defValue: String?) = values[key] as? String ?: defValue
    override fun edit(): SharedPreferences.Editor = object : SharedPreferences.Editor {
        val pending = mutableMapOf<String, Any?>()
        var clear = false
        override fun putBoolean(key: String, value: Boolean) = apply { pending[key] = value }
        override fun putString(key: String, value: String?) = apply { pending[key] = value }
        override fun clear() = apply { clear = true }
        override fun commit(): Boolean {
            if (clear) values.clear()
            values.putAll(pending)
            return true
        }
    }
}

private class Phone(val root: File) : Context() {
    val preferences = mutableMapOf<String, MemoryPreferences>()
    val deletedPreferences = mutableListOf<String>()
    override val cacheDir: File = File(root, "cache").apply { mkdirs() }
    override fun getSharedPreferences(name: String, mode: Int): SharedPreferences = preferences.getOrPut(name) { MemoryPreferences() }
    override fun deleteSharedPreferences(name: String): Boolean {
        deletedPreferences += name
        return preferences.remove(name) != null
    }
    override fun getDir(name: String, mode: Int): File = File(root, "app_$name").apply { mkdirs() }

    /** What the real SDK leaves on the phone once it has run. */
    fun simulateSdkStorage() {
        getSharedPreferences(DiagnosticsPolicy.sdkPreferencesName(TOKEN), 0).edit().putString("anonymousId", ANON).commit()
        DiagnosticsPolicy.SDK_CACHE_DIRS.forEach { File(File(cacheDir, it).apply { mkdirs() }, "event-1.json").writeText("{}") }
        File(getDir(DiagnosticsPolicy.SDK_LEGACY_DIR, 0), "old.json").writeText("{}")
    }

    fun sdkStorageGone(): Boolean =
        DiagnosticsPolicy.sdkPreferencesName(TOKEN) !in preferences &&
            DiagnosticsPolicy.SDK_CACHE_DIRS.none { File(cacheDir, it).exists() } &&
            !File(root, "app_${DiagnosticsPolicy.SDK_LEGACY_DIR}").exists()
}

private fun resetRecorders() {
    PostHogAndroid.setups.clear(); PostHog.captured.clear(); PostHog.optOutCalls = 0; PostHog.closeCalls = 0
}

private fun freshPhone(token: String = TOKEN): Phone {
    BuildConfig.POSTHOG_PROJECT_TOKEN = token
    BuildConfig.POSTHOG_HOST = if (token.isEmpty()) "" else "https://eu.i.posthog.com"
    val phone = Phone(Files.createTempDirectory("sarah-telemetry").toFile())
    PosthogTelemetry.setDiagnosticsConsent(phone, null, false) // stop anything left by a previous scenario
    resetRecorders()
    return phone
}

fun main() {
    // 1. Production-like build: no token. Nothing is ever set up, even with consent.
    freshPhone(token = "").let { phone ->
        PosthogTelemetry.setDiagnosticsConsent(phone, UID_A, true)
        PosthogTelemetry.initialize(phone) { UID_A }
        PosthogTelemetry.aiRequestCompleted(phone, UID_A, "gemini", true, 900)
        check("no-token build: SDK never set up", PostHogAndroid.setups.isEmpty())
        check("no-token build: nothing captured", PostHog.captured.isEmpty())
    }

    // 2. Token build, fresh install: off by default; the account is not even read.
    freshPhone().let { phone ->
        var accountRead = false
        PosthogTelemetry.initialize(phone) { accountRead = true; UID_A }
        PosthogTelemetry.aiRequestCompleted(phone, UID_A, "gemini", true, 900)
        check("default (no opt-in): SDK never set up, so no request to PostHog", PostHogAndroid.setups.isEmpty())
        check("default: nothing captured", PostHog.captured.isEmpty())
        check("default: signed-in account not read", !accountRead)
        check("default: switch shows off", !PosthogTelemetry.hasConsent(phone, UID_A))
    }

    // 3. Signed out: cannot opt in.
    freshPhone().let { phone ->
        PosthogTelemetry.setDiagnosticsConsent(phone, null, true)
        check("signed out: opt-in refused", PostHogAndroid.setups.isEmpty() && !PosthogTelemetry.hasConsent(phone, null))
    }

    // 4. Opt in, privacy configuration, one metadata event, beforeSend.
    freshPhone().let { phone ->
        PosthogTelemetry.setDiagnosticsConsent(phone, UID_A, true)
        check("opt-in: SDK set up exactly once", PostHogAndroid.setups.size == 1)
        check("opt-in: switch shows on for that account", PosthogTelemetry.hasConsent(phone, UID_A))
        val stored = phone.preferences[DiagnosticsPolicy.CONSENT_PREFERENCES]?.values.orEmpty()
        check("consent stores a local account hash, not the account ID", UID_A !in stored.values && stored["account"] == AccountScope.key(UID_A))

        val c = PostHogAndroid.setups.single()
        check("token and EU host passed through", c.projectToken == TOKEN && c.host == "https://eu.i.posthog.com")
        check("not opted out once consent is given", !c.optOut)
        check("SDK does not keep its own opt-out state", !c.persistOptOut)
        check("anonymous: no person profiles", c.personProfiles == PersonProfiles.NEVER && !c.setDefaultPersonProperties)
        check("no GeoIP location lookup", c.disableGeoIp)
        check("no lifecycle, screen, deep-link or interaction capture", !c.captureApplicationLifecycleEvents && !c.captureScreenViews &&
            !c.captureDeepLinks && !c.captureElementInteractions && !c.captureRageClicks && !c.captureDeadClicks)
        check("no push token or push-open capture", !c.capturePushNotificationSubscriptions && !c.capturePushNotificationOpened)
        check("no app-language detection", !c.detectAppLanguage)
        check("no session replay, surveys or feature flags", !c.sessionReplay && !c.surveys && !c.preloadFeatureFlags && !c.sendFeatureFlagEvent)
        check("no exception or native crash capture", !c.errorTrackingConfig.autoCapture && !c.errorTrackingConfig.captureNativeCrashes)
        check("every log record dropped", c.logs.hooks.size == 1 && c.logs.hooks.all { it.run(PostHogLogRecord("Riya's OTP is 123456")) == null })
        check("one beforeSend filter installed", c.beforeSendList.size == 1)

        PosthogTelemetry.setDiagnosticsConsent(phone, UID_A, true)
        PosthogTelemetry.initialize(phone) { UID_A }
        check("repeat opt-in or start: still one setup", PostHogAndroid.setups.size == 1)

        PosthogTelemetry.aiRequestCompleted(phone, UID_A, "gemini", true, 1_200)
        check("AI metadata event captured with only allowlisted fields", PostHog.captured == listOf(
            DiagnosticsPolicy.AI_REQUEST_COMPLETED to mapOf("provider" to "gemini", "succeeded" to true, "latency_bucket_ms" to "1_to_5s")))
        PosthogTelemetry.aiRequestCompleted(phone, UID_A, "my-private-proxy", true, 1_200)
        check("unknown provider not captured", PostHog.captured.size == 1)

        val filter = c.beforeSendList.single()
        val sdkEvent = PostHogEvent(DiagnosticsPolicy.AI_REQUEST_COMPLETED, ANON, mutableMapOf(
            "provider" to "gemini", "succeeded" to true, "latency_bucket_ms" to "1_to_5s",
            "\$lib" to "posthog-android", "\$lib_version" to "4.2.4", "\$os_name" to "Android", "\$os_version" to "9",
            "\$device_model" to "SM-N950F", "\$network_carrier" to "Jio", "\$timezone" to "Asia/Kolkata", "\$screen_name" to "FamilyChat",
        )).also { it.options = mutableMapOf("process_person_profile" to true) }
        val out = filter.run(sdkEvent)
        check("beforeSend keeps the allowlisted event", out != null)
        check("beforeSend strips device, carrier, time zone and screen", out?.properties?.keys == setOf(
            "provider", "succeeded", "latency_bucket_ms", "\$lib", "\$lib_version", "\$os_name", "\$os_version", "\$geoip_disable"))
        check("beforeSend forces person processing off", out?.options?.get("process_person_profile") == false)
        @Suppress("DEPRECATION")
        check("beforeSend sends no person data", out?.set == null)

        val blocked = listOf(
            PostHogEvent("\$exception", ANON, mutableMapOf("\$exception_message" to "No such family: fam_123")),
            PostHogEvent("\$identify", "jeet@example.com", mutableMapOf("email" to "jeet@example.com")),
            PostHogEvent("\$screen", ANON, mutableMapOf("\$screen_name" to "Health")),
            PostHogEvent("\$ai_generation", ANON, mutableMapOf("\$ai_input" to "What did Riya spend?")),
            PostHogEvent("Application Opened", ANON, mutableMapOf()),
            PostHogEvent(DiagnosticsPolicy.AI_REQUEST_COMPLETED, ANON, (sdkEvent.properties!! + ("prompt" to "my bank SMS")).toMutableMap()),
            PostHogEvent(DiagnosticsPolicy.AI_REQUEST_COMPLETED, "jeet@example.com", sdkEvent.properties.orEmpty().toMutableMap()),
            @Suppress("DEPRECATION")
            PostHogEvent(DiagnosticsPolicy.AI_REQUEST_COMPLETED, ANON, sdkEvent.properties.orEmpty().toMutableMap(), set = mapOf("name" to "Jeet")),
        )
        blocked.forEach { check("beforeSend drops ${it.event} (${it.distinctId.take(8)})", filter.run(it) == null) }
    }

    // 5. Another account signs in on the same phone: stop, wipe, send nothing for them.
    freshPhone().let { phone ->
        PosthogTelemetry.setDiagnosticsConsent(phone, UID_A, true)
        phone.simulateSdkStorage()
        PosthogTelemetry.aiRequestCompleted(phone, UID_B, "gemini", true, 500)
        check("other account: nothing captured", PostHog.captured.isEmpty())
        check("other account: SDK opted out and closed", PostHog.optOutCalls == 1 && PostHog.closeCalls == 1)
        check("other account: SDK IDs and queued events deleted", phone.sdkStorageGone())
        PosthogTelemetry.aiRequestCompleted(phone, UID_A, "gemini", true, 500)
        check("after stop: nothing captured until restarted", PostHog.captured.isEmpty())
        PosthogTelemetry.initialize(phone) { UID_B }
        check("next launch as other account: no setup", PostHogAndroid.setups.size == 1)
        check("other account sees the switch off", !PosthogTelemetry.hasConsent(phone, UID_B))
        PosthogTelemetry.initialize(phone) { null }
        check("next launch signed out: no setup", PostHogAndroid.setups.size == 1)
        PosthogTelemetry.initialize(phone) { UID_A }
        check("next launch as the opted-in account: set up again with fresh storage", PostHogAndroid.setups.size == 2)
    }

    // 6. Withdraw consent: stop, wipe everything, never start again.
    freshPhone().let { phone ->
        PosthogTelemetry.setDiagnosticsConsent(phone, UID_A, true)
        phone.simulateSdkStorage()
        PosthogTelemetry.setDiagnosticsConsent(phone, UID_A, false)
        check("withdraw: SDK opted out and closed", PostHog.optOutCalls == 1 && PostHog.closeCalls == 1)
        check("withdraw: anonymous ID, device ID and queued events deleted", phone.sdkStorageGone())
        check("withdraw: consent record removed", phone.preferences[DiagnosticsPolicy.CONSENT_PREFERENCES]?.values.isNullOrEmpty())
        check("withdraw: switch shows off", !PosthogTelemetry.hasConsent(phone, UID_A))
        PosthogTelemetry.aiRequestCompleted(phone, UID_A, "gemini", true, 500)
        PosthogTelemetry.initialize(phone) { UID_A }
        check("after withdrawal: nothing captured and no setup on next launch", PostHog.captured.isEmpty() && PostHogAndroid.setups.size == 1)
    }

    // 7. Withdrawing also wipes SDK data left from an earlier run that was not set up in this process.
    freshPhone().let { phone ->
        phone.simulateSdkStorage()
        PosthogTelemetry.setDiagnosticsConsent(phone, UID_A, false)
        check("withdraw without a running SDK still deletes its stored data", phone.sdkStorageGone())
    }

    println(if (failures == 0) "ALL PASSED ($checks diagnostics consent-flow checks)" else "$failures FAILED")
    if (failures > 0) kotlin.system.exitProcess(1)
}
