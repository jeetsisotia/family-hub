// posthog-android 4.2.4 test doubles, continued (see PostHog.kt).

package com.posthog.logs

data class PostHogLogRecord(val body: String)

fun interface PostHogBeforeSendLog {
    fun run(record: PostHogLogRecord): PostHogLogRecord?
}

class PostHogLogsConfig {
    val hooks = mutableListOf<PostHogBeforeSendLog>()
    fun addBeforeSend(hook: PostHogBeforeSendLog) {
        hooks.add(hook)
    }
}
