package com.familyhub.app.core.analytics

/**
 * Rules for SARAH's optional, anonymous, opt-in technical diagnostics (PR #117, on hold).
 *
 * Plain Kotlin with no Android or PostHog types, so every rule is tested offline
 * (tools/telemetry-test). PosthogTelemetry only applies these rules.
 *
 * Never sent, in any event: family records, chat or private messages, AI prompts or replies,
 * names, emails, phone numbers, account or family IDs, locations, health or money data,
 * API keys, tokens or other credentials. Only the allowlisted events below may leave the
 * phone, each with a fixed set of properties whose values come from small enumerations.
 */
object DiagnosticsPolicy {
    val ALLOWED_HOSTS = setOf("https://eu.i.posthog.com", "https://us.i.posthog.com")

    /** A PostHog project token (public ingestion ID). Personal API keys (phx_) are refused. */
    val PROJECT_TOKEN = Regex("phc_[A-Za-z0-9]{20,100}")

    fun isConfigured(token: String, host: String): Boolean =
        PROJECT_TOKEN.matches(token) && host in ALLOWED_HOSTS

    /**
     * Consent kept on this phone only (never synced or backed up). [accountKey] is the local
     * AccountScope SHA-256 of the signed-in UID; it is used to compare accounts and is never sent.
     */
    data class Consent(val granted: Boolean, val accountKey: String?)

    /**
     * The SDK may be set up only when this build carries a valid token AND the account that is
     * signed in now opted in. Default (no record), refusal, sign-out and another account: no.
     */
    fun mayStart(configured: Boolean, consent: Consent?, currentAccountKey: String?): Boolean =
        configured && consent != null && consent.granted &&
            !consent.accountKey.isNullOrBlank() && consent.accountKey == currentAccountKey

    /** Opting in needs a signed-in account, so consent always belongs to one person. */
    fun mayGrant(currentAccountKey: String?): Boolean = !currentAccountKey.isNullOrBlank()

    // ---- Events -------------------------------------------------------------------------

    const val AI_REQUEST_COMPLETED = "sarah_ai_request_completed"
    val PROVIDERS = setOf("gemini", "groq", "openrouter")
    val LATENCY_BUCKETS = listOf("under_1s", "1_to_5s", "5_to_15s", "over_15s")

    fun latencyBucket(latencyMs: Long): String = when {
        latencyMs < 1_000 -> "under_1s"
        latencyMs < 5_000 -> "1_to_5s"
        latencyMs < 15_000 -> "5_to_15s"
        else -> "over_15s"
    }

    /** Metadata only: which provider, whether it worked, a coarse duration. Never the prompt or reply. */
    fun aiRequestCompleted(provider: String, succeeded: Boolean, latencyMs: Long): Map<String, Any>? {
        if (provider !in PROVIDERS || latencyMs < 0) return null
        return linkedMapOf(
            "provider" to provider,
            "succeeded" to succeeded,
            "latency_bucket_ms" to latencyBucket(latencyMs),
        )
    }

    private val EVENT_PROPERTIES: Map<String, Map<String, (Any) -> Boolean>> = mapOf(
        AI_REQUEST_COMPLETED to mapOf(
            "provider" to { value: Any -> value is String && value in PROVIDERS },
            "succeeded" to { value: Any -> value is Boolean },
            "latency_bucket_ms" to { value: Any -> value is String && value in LATENCY_BUCKETS },
        ),
    )

    val ALLOWED_EVENTS: Set<String> get() = EVENT_PROPERTIES.keys

    /**
     * Technical properties the SDK adds that may stay. Everything else it adds is removed:
     * device model, manufacturer and name, carrier, locale, app language, time zone, screen
     * size, user agent, screen name, session and window IDs, device ID, groups and flags.
     */
    val SDK_PROPERTIES = setOf("\$lib", "\$lib_version", "\$app_version", "\$app_build", "\$os_name", "\$os_version")

    /** Person-profile and group properties: an event carrying any of them is dropped. */
    private val PERSON_KEYS = setOf("\$set", "\$set_once", "\$unset", "\$groups", "\$group_set")

    /** Tells PostHog not to look up a location from the connection. Always set. */
    const val GEOIP_DISABLE = "\$geoip_disable"

    /** Tells PostHog not to create or update a person profile. Always set (an option in 4.x, read from here too). */
    const val NO_PERSON_PROFILE = "\$process_person_profile"

    /** The SDK's own random anonymous ID (a UUID). An email, UID or name here means identify() was used. */
    private val ANONYMOUS_ID = Regex("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")

    fun isAnonymousId(distinctId: String): Boolean = ANONYMOUS_ID.matches(distinctId)

    private val SENSITIVE = listOf(
        Regex("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}"), // email
        Regex("\\+?\\d[\\d\\s-]{8,}\\d"), // phone, account or card numbers
        Regex("(?i)\\b(AIza[0-9A-Za-z_-]{10,}|gsk_[0-9A-Za-z]{10,}|sk-[0-9A-Za-z_-]{10,}|phx_[0-9A-Za-z]{10,}|gh[pousr]_[0-9A-Za-z]{10,}|github_pat_[0-9A-Za-z_]{10,}|ya29\\.[0-9A-Za-z_-]+)"),
        Regex("eyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}"), // JWT / Firebase ID token
        Regex("(?i)\\b(bearer|password|passwd|secret|token)\\b"),
        Regex("(?i)https?://"),
    )

    /** Defence in depth for the few free-text technical values the SDK sends (versions, OS name). */
    fun looksSensitive(text: String): Boolean = text.length > 64 || SENSITIVE.any { it.containsMatchIn(text) }

    private fun safeTechnicalValue(value: Any?): Any? = when (value) {
        is String -> value.takeIf { it.isNotBlank() && !looksSensitive(it) }
        is Int, is Long -> value
        else -> null
    }

    /**
     * Applied to every event in the SDK's beforeSend hook, after the SDK has added its own
     * properties. Returns the only properties that may leave the phone, or null to drop the
     * whole event. Fails closed: an unknown event, an identified or person-profile event, a
     * missing or invalid allowlisted value, or any extra non-SDK property drops the event.
     */
    fun sanitize(
        event: String,
        distinctId: String,
        properties: Map<String, Any?>,
        carriesPersonProperties: Boolean,
    ): Map<String, Any>? {
        val rules = EVENT_PROPERTIES[event] ?: return null
        if (carriesPersonProperties || !isAnonymousId(distinctId)) return null
        if (PERSON_KEYS.any { it in properties }) return null
        if (properties.keys.any { !it.startsWith("$") && it !in rules }) return null

        val out = linkedMapOf<String, Any>()
        for ((key, valid) in rules) {
            val value = properties[key] ?: return null
            if (!valid(value)) return null
            out[key] = value
        }
        for (key in SDK_PROPERTIES) safeTechnicalValue(properties[key])?.let { out[key] = it }
        out[GEOIP_DISABLE] = true
        out[NO_PERSON_PROFILE] = false
        return out
    }

    // ---- Local storage the SDK creates (wiped when consent is withdrawn) ------------------

    /** posthog-android 3.38.2 (and 4.x): PostHogSharedPreferences file holding the anonymous ID and opt-out state. */
    fun sdkPreferencesName(token: String): String = "posthog-android-$token"

    /** posthog-android 3.38.2 PostHogAndroid.setup(): event and replay queues under cacheDir; 4.x adds logs and AI. */
    val SDK_CACHE_DIRS = listOf("posthog-disk-queue", "posthog-disk-replay-queue", "posthog-disk-logs-queue", "posthog-disk-ai-queue")

    /** posthog-android 3.38.2 (and 4.x) legacy queue: context.getDir(this). */
    const val SDK_LEGACY_DIR = "app_posthog-disk-queue"

    /** This app's consent record. Not listed in backup_rules.xml or data_extraction_rules.xml. */
    const val CONSENT_PREFERENCES = "sarah_diagnostics"
}
