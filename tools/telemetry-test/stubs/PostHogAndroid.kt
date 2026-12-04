// posthog-android 3.38.2 test doubles, continued (see PostHog.kt). Defaults mirror PostHogAndroidConfig.kt.

package com.posthog.android

import android.content.Context
import com.posthog.PostHogConfig

open class PostHogAndroidConfig(
    apiKey: String,
    host: String = "https://us.i.posthog.com",
    var captureApplicationLifecycleEvents: Boolean = true,
    var captureDeepLinks: Boolean = true,
    var captureScreenViews: Boolean = true,
) : PostHogConfig(apiKey, host)

/** Records setup() calls: setup is the point where the real SDK starts making network requests. */
class PostHogAndroid {
    companion object {
        val setups = mutableListOf<PostHogAndroidConfig>()

        fun <T : PostHogAndroidConfig> setup(@Suppress("UNUSED_PARAMETER") context: Context, config: T) {
            setups.add(config)
        }
    }
}
