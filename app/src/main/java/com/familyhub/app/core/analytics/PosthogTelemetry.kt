package com.familyhub.app.core.analytics

import android.content.Context
import com.familyhub.app.BuildConfig
import com.posthog.PostHog
import com.posthog.android.PostHogAndroid
import com.posthog.android.PostHogAndroidConfig

/**
 * Privacy-first PostHog initialization. This is intentionally inert unless a
 * PostHog project token is provided at build time AND the person opts in.
 *
 * Never send prompts, replies, chat messages, family IDs, health or money
 * records, email addresses, access tokens, or any other personal content.
 */
object PosthogTelemetry {
    private var configured = false

    fun initialize(context: Context) {
        val token = BuildConfig.POSTHOG_PROJECT_TOKEN
        val host = BuildConfig.POSTHOG_HOST
        if (token.isBlank() || host !in setOf("https://eu.i.posthog.com", "https://us.i.posthog.com")) return

        val config = PostHogAndroidConfig(token, host = host).apply {
            optOut = true
            captureApplicationLifecycleEvents = false
            captureScreenViews = false
            captureDeepLinks = false
            capturePushNotificationOpened = false
            capturePushNotificationSubscriptions = false
            sessionReplay = false
            preloadFeatureFlags = false
            surveys = false
            setDefaultPersonProperties = false
        }
        PostHogAndroid.setup(context, config)
        configured = true
    }

    /** Call only after the user explicitly agrees to anonymous diagnostics. */
    fun setDiagnosticsConsent(enabled: Boolean) {
        if (!configured) return
        if (enabled) PostHog.optIn() else PostHog.optOut()
    }

    /** Allowlisted event; no user inputs or free-form properties. */
    fun aiRequestCompleted(provider: String, succeeded: Boolean, latencyMs: Long) {
        if (!configured || PostHog.isOptOut()) return
        if (provider !in setOf("gemini", "groq", "openrouter")) return
        PostHog.capture(
            "sarah_ai_request_completed",
            properties = mapOf(
                "provider" to provider,
                "succeeded" to succeeded,
                "latency_bucket_ms" to when {
                    latencyMs < 1000 -> "under_1s"
                    latencyMs < 5000 -> "1_to_5s"
                    latencyMs < 15000 -> "5_to_15s"
                    else -> "over_15s"
                }
            )
        )
    }
}
