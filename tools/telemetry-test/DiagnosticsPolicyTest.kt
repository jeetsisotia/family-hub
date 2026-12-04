import com.familyhub.app.core.analytics.DiagnosticsPolicy as Policy
import com.familyhub.app.core.analytics.DiagnosticsPolicy.Consent

// Privacy and consent rules for the optional PostHog diagnostics (PR #117). Plain Kotlin, offline.

private var failures = 0
private var checks = 0
private fun check(name: String, ok: Boolean) {
    checks++
    if (!ok) { failures++; println("FAIL: $name") }
}

private const val TOKEN = "phc_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg"
private const val ANON = "019393a2-7c1e-7d5e-9f3a-2b6c8d0e1f2a" // a UUIDv7, as the SDK generates
private const val A = "a3f1c9e0b7d24c6a8e5f1b2d3c4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a"
private const val B = "0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c"

/** What posthog-android adds to an event on a phone (PostHogAndroidContext, PostHog.kt; 3.38.2 and 4.x). */
private fun sdkEnriched(custom: Map<String, Any?>): Map<String, Any?> = custom + mapOf(
    "\$lib" to "posthog-android", "\$lib_version" to "3.38.2",
    "\$app_version" to "2.1.228", "\$app_build" to 228, "\$app_name" to "SARAH AI", "\$app_namespace" to "com.familyhub.app",
    "\$os_name" to "Android", "\$os_version" to "9",
    "\$device_manufacturer" to "samsung", "\$device_model" to "SM-N950F", "\$device_name" to "greatlte", "\$device_type" to "Mobile",
    "\$network_carrier" to "Jio 4G", "\$locale" to "en-IN", "\$app_language" to "hi-IN", "\$timezone" to "Asia/Kolkata",
    "\$screen_width" to 1440, "\$screen_height" to 2960, "\$screen_density" to 3.5f,
    "\$user_agent" to "Dalvik/2.1.0 (Linux; U; Android 9; SM-N950F)", "\$raw_user_agent" to "Dalvik/2.1.0",
    "\$is_emulator" to false, "\$is_sideloaded" to true, "\$screen_name" to "FamilyChatScreen",
    "\$session_id" to "019393a2-0000-7000-8000-000000000001", "\$window_id" to "019393a2-0000-7000-8000-000000000002",
    "\$device_id" to "019393a2-0000-7000-8000-000000000003", "\$active_feature_flags" to listOf("beta"), "\$feature/beta" to true,
    "\$ip" to "203.0.113.7", "\$process_person_profile" to true,
)

private val VALID = mapOf("provider" to "gemini", "succeeded" to true, "latency_bucket_ms" to "1_to_5s")

fun main() {
    // --- Build configuration -----------------------------------------------------------
    check("no token: disabled", !Policy.isConfigured("", "https://eu.i.posthog.com"))
    check("EU project token: enabled", Policy.isConfigured(TOKEN, "https://eu.i.posthog.com"))
    check("US project token: enabled", Policy.isConfigured(TOKEN, "https://us.i.posthog.com"))
    check("personal API key (phx_) refused", !Policy.isConfigured("phx_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789", "https://eu.i.posthog.com"))
    check("short or malformed token refused", !Policy.isConfigured("phc_short", "https://eu.i.posthog.com"))
    check("token with spaces refused", !Policy.isConfigured("$TOKEN ", "https://eu.i.posthog.com"))
    listOf("", "https://app.posthog.com", "http://eu.i.posthog.com", "https://eu.i.posthog.com/", "https://eu.i.posthog.com.evil.example", "https://analytics.example.com")
        .forEach { check("ingestion host refused: '$it'", !Policy.isConfigured(TOKEN, it)) }

    // --- Consent: opt-in only, per signed-in account ---------------------------------------
    check("no consent record (default): never start", !Policy.mayStart(true, null, A))
    check("refused consent: never start", !Policy.mayStart(true, Consent(false, A), A))
    check("opted-in account signed in: start", Policy.mayStart(true, Consent(true, A), A))
    check("consent without a token build: never start", !Policy.mayStart(false, Consent(true, A), A))
    check("another account signed in: never start", !Policy.mayStart(true, Consent(true, A), B))
    check("signed out: never start", !Policy.mayStart(true, Consent(true, A), null))
    check("consent with no account scope: never start", !Policy.mayStart(true, Consent(true, null), null))
    check("consent with blank account scope: never start", !Policy.mayStart(true, Consent(true, ""), ""))
    check("cannot opt in while signed out", !Policy.mayGrant(null) && !Policy.mayGrant(" "))
    check("signed-in account can opt in", Policy.mayGrant(A))

    // --- The one allowlisted event -------------------------------------------------------
    check("latency 0 ms", Policy.latencyBucket(0) == "under_1s")
    check("latency 999 ms", Policy.latencyBucket(999) == "under_1s")
    check("latency 1000 ms", Policy.latencyBucket(1_000) == "1_to_5s")
    check("latency 4999 ms", Policy.latencyBucket(4_999) == "1_to_5s")
    check("latency 5000 ms", Policy.latencyBucket(5_000) == "5_to_15s")
    check("latency 15000 ms", Policy.latencyBucket(15_000) == "over_15s")
    val ai = Policy.aiRequestCompleted("groq", false, 7_200)
    check("AI event has exactly provider, success and latency bucket",
        ai == mapOf("provider" to "groq", "succeeded" to false, "latency_bucket_ms" to "5_to_15s"))
    listOf("anthropic", "Gemini", "gemini ", "gemini: summarise my bank SMS", "").forEach {
        check("unknown provider not sent: '$it'", Policy.aiRequestCompleted(it, true, 10) == null)
    }
    check("negative latency not sent", Policy.aiRequestCompleted("gemini", true, -1) == null)
    check("only the AI metadata event is allowlisted", Policy.ALLOWED_EVENTS == setOf(Policy.AI_REQUEST_COMPLETED))

    // --- beforeSend: what may leave the phone -------------------------------------------
    val clean = Policy.sanitize(Policy.AI_REQUEST_COMPLETED, ANON, sdkEnriched(VALID), carriesPersonProperties = false)
    check("allowlisted anonymous event is kept", clean != null)
    check("only allowlisted keys leave the phone", clean?.keys == setOf(
        "provider", "succeeded", "latency_bucket_ms",
        "\$lib", "\$lib_version", "\$app_version", "\$app_build", "\$os_name", "\$os_version", "\$geoip_disable",
        "\$process_person_profile",
    ))
    check("GeoIP lookup disabled on every event", clean?.get("\$geoip_disable") == true)
    check("person processing off on every event, even if the SDK said otherwise", clean?.get("\$process_person_profile") == false)
    listOf("\$device_model", "\$device_name", "\$device_manufacturer", "\$network_carrier", "\$locale", "\$app_language",
        "\$timezone", "\$screen_name", "\$session_id", "\$device_id", "\$user_agent", "\$ip", "\$app_namespace", "\$feature/beta")
        .forEach { check("SDK property removed: $it", clean?.containsKey(it) == false) }

    listOf(
        "\$identify", "\$create_alias", "\$merge_dangerously", "\$groupidentify", "\$set", "\$screen", "\$exception",
        "\$feature_flag_called", "\$snapshot", "\$ai_generation", "\$ai_span", "\$ai_trace", "\$autocapture", "\$rageclick",
        "\$pageview", "Application Opened", "Application Installed", "Application Backgrounded", "Deep Link Opened",
        "\$push_notification_opened", "survey shown", "chat_message_sent", "ai_prompt", "family_member_added",
    ).forEach { name ->
        check("event dropped (not allowlisted): $name", Policy.sanitize(name, ANON, sdkEnriched(VALID), false) == null)
    }

    // Private content smuggled next to allowed properties drops the whole event.
    mapOf(
        "prompt" to "What did Riya spend on medicines?", "reply" to "Rs 4,200", "message" to "Call me at 9876543210",
        "text" to "hello", "email" to "jeet@example.com", "uid" to "Xq81AbCdEfGh", "family_id" to "fam_123",
        "amount" to 4200, "medicine" to "x", "location" to "28.45,77.02", "api_key" to "AIzaSyA-1234567890abcdef",
        "error_message" to "401 for key gsk_abcdefghijklmn", "name" to "Riya", "contact" to "+91 98765 43210",
    ).forEach { (key, value) ->
        check("extra property '$key' drops the event", Policy.sanitize(Policy.AI_REQUEST_COMPLETED, ANON, sdkEnriched(VALID + (key to value)), false) == null)
    }
    listOf(
        VALID + ("provider" to "gemini: my prompt"), VALID + ("provider" to "openai"), VALID + ("succeeded" to "true"),
        VALID + ("latency_bucket_ms" to 1234L), VALID + ("latency_bucket_ms" to "1234 ms"), VALID - "provider",
        VALID - "succeeded", VALID - "latency_bucket_ms", VALID + ("provider" to null),
    ).forEachIndexed { i, props ->
        check("invalid or missing allowlisted value drops the event (#$i)", Policy.sanitize(Policy.AI_REQUEST_COMPLETED, ANON, sdkEnriched(props), false) == null)
    }

    // Anonymous only: identified or person-profile events never leave the phone.
    listOf("jeet@example.com", "Xq81AbCdEfGhIjKlMnOpQrSt", "jeet", "", "+919876543210", "$ANON-1").forEach {
        check("identified distinct ID drops the event: '$it'", Policy.sanitize(Policy.AI_REQUEST_COMPLETED, it, sdkEnriched(VALID), false) == null)
    }
    check("event carrying \$set person data dropped", Policy.sanitize(Policy.AI_REQUEST_COMPLETED, ANON, sdkEnriched(VALID), carriesPersonProperties = true) == null)
    listOf("\$set", "\$set_once", "\$unset", "\$groups", "\$group_set").forEach {
        check("event with $it property dropped", Policy.sanitize(Policy.AI_REQUEST_COMPLETED, ANON, sdkEnriched(VALID) + (it to mapOf("email" to "jeet@example.com")), false) == null)
    }

    // Technical values that look personal are removed even from allowed SDK keys.
    val odd = Policy.sanitize(Policy.AI_REQUEST_COMPLETED, ANON, sdkEnriched(VALID) + mapOf(
        "\$app_version" to "jeet@example.com", "\$os_name" to "Bearer abc", "\$lib_version" to "x".repeat(70),
        "\$os_version" to listOf("9"),
    ), false)
    check("event kept when only SDK values look sensitive", odd != null)
    check("sensitive-looking SDK values removed", odd != null && listOf("\$app_version", "\$os_name", "\$lib_version", "\$os_version").none { it in odd })

    // --- Sensitive-text detector (defence in depth) --------------------------------------
    listOf("jeet@example.com", "+91 98765 43210", "9876543210", "4111 1111 1111 1111", "AIzaSyA-1234567890abcdef",
        "gsk_abcdefghijklmnop", "sk-or-v1-abcdefghijkl", "phx_abcdefghijklmnop", "ghp_abcdefghijklmnop",
        "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig", "password=hunter2", "token expired", "https://example.com/?q=1",
        "y".repeat(65)).forEach { check("detected as sensitive: ${it.take(30)}", Policy.looksSensitive(it)) }
    listOf("Android", "9", "14", "2.1.228", "posthog-android", "3.38.2", "4.2.4", "Mobile").forEach {
        check("technical value allowed: $it", !Policy.looksSensitive(it))
    }

    // --- Local storage wiped on withdrawal (posthog-android 3.38.2 paths, plus 4.x queue names) ---
    check("SDK ID file named after the token", Policy.sdkPreferencesName(TOKEN) == "posthog-android-$TOKEN")
    check("all four SDK queues wiped", Policy.SDK_CACHE_DIRS.toSet() == setOf("posthog-disk-queue", "posthog-disk-replay-queue", "posthog-disk-logs-queue", "posthog-disk-ai-queue"))
    check("legacy SDK queue wiped", Policy.SDK_LEGACY_DIR == "app_posthog-disk-queue")

    println(if (failures == 0) "ALL PASSED ($checks diagnostics privacy and consent checks)" else "$failures FAILED")
    if (failures > 0) kotlin.system.exitProcess(1)
}
