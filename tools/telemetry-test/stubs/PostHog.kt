// Test doubles for the posthog-android 4.2.4 API that PosthogTelemetry uses. Names, signatures and
// DEFAULT VALUES mirror the real SDK (PostHogConfig.kt, PostHogAndroidConfig.kt at tag android-v4.2.4),
// so the test proves the app overrides every risky default. The real SDK is compiled against in
// android-compile.yml. Deliberately absent: identify, alias, group, screen, register, captureAi and
// captureException, so app code calling them cannot compile here.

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
) {
    var options: MutableMap<String, Any?>? = null
}

open class PostHogConfig(val projectToken: String, val host: String) {
    var optOut: Boolean = false
    var persistOptOut: Boolean = true
    var personProfiles: PersonProfiles = PersonProfiles.IDENTIFIED_ONLY
    var setDefaultPersonProperties: Boolean = true
    var disableGeoIp: Boolean = false
    var sessionReplay: Boolean = false
    var surveys: Boolean = true
    var preloadFeatureFlags: Boolean = true
    var sendFeatureFlagEvent: Boolean = true
    val errorTrackingConfig: com.posthog.errortracking.PostHogErrorTrackingConfig = com.posthog.errortracking.PostHogErrorTrackingConfig()
    var logs: com.posthog.logs.PostHogLogsConfig = com.posthog.logs.PostHogLogsConfig()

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
            timestamp: Date? = null,
            options: Map<String, Any?>? = null,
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
