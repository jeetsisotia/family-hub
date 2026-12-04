// Test doubles for the posthog-android 3.38.2 API that PosthogTelemetry uses. Names, signatures and
// DEFAULT VALUES mirror the real SDK (PostHogConfig.kt, PostHogAndroidConfig.kt, PostHogEvent.kt at tag
// android-v3.38.2), so the test proves the app overrides every risky default. The real SDK is compiled
// against in android-compile.yml. Deliberately absent: identify, alias, group, screen, register,
// captureException and flush, so app code calling them cannot compile here.

package com.posthog

import java.util.Date
import java.util.UUID

enum class PersonProfiles { NEVER, ALWAYS, IDENTIFIED_ONLY }

fun interface PostHogBeforeSend {
    fun run(event: PostHogEvent): PostHogEvent?
}

data class PostHogEvent(
    val event: String,
    val distinctId: String,
    val properties: MutableMap<String, Any>? = null,
    val timestamp: Date = Date(),
    val uuid: UUID? = UUID.randomUUID(),
    @Deprecated("Do not use") val type: String? = null,
    @Deprecated("Do not use it, prefer [uuid]") val messageId: UUID? = null,
    @Deprecated("Do not use it, prefer [properties]") val set: Map<String, Any>? = null,
    var apiKey: String? = null,
)

open class PostHogConfig(val apiKey: String, val host: String = "https://us.i.posthog.com") {
    var optOut: Boolean = false
    var sendFeatureFlagEvent: Boolean = true
    var preloadFeatureFlags: Boolean = true
    var setDefaultPersonProperties: Boolean = true
    var sessionReplay: Boolean = false
    var personProfiles: PersonProfiles = PersonProfiles.IDENTIFIED_ONLY
    var surveys: Boolean = false
    val errorTrackingConfig: com.posthog.errortracking.PostHogErrorTrackingConfig = com.posthog.errortracking.PostHogErrorTrackingConfig()

    val beforeSendList = mutableListOf<PostHogBeforeSend>()
    fun addBeforeSend(beforeSend: PostHogBeforeSend) {
        beforeSendList.add(beforeSend)
    }
}

/** Records every call so tests can prove nothing is captured or set up without consent. */
class PostHog {
    companion object {
        val captured = mutableListOf<Pair<String, Map<String, Any>?>>()
        var optOutCalls = 0
        var closeCalls = 0

        fun capture(
            event: String,
            distinctId: String? = null,
            properties: Map<String, Any>? = null,
            userProperties: Map<String, Any>? = null,
            userPropertiesSetOnce: Map<String, Any>? = null,
            groups: Map<String, String>? = null,
            @Suppress("UNUSED_PARAMETER") timestamp: Date? = null,
        ) {
            check(distinctId == null && userProperties == null && userPropertiesSetOnce == null && groups == null) {
                "PosthogTelemetry must never pass identity, person or group data"
            }
            captured += event to properties
        }

        fun optOut() { optOutCalls++ }
        fun close() { closeCalls++ }
    }
}
