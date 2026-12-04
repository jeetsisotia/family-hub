// posthog-android 4.2.4 test doubles, continued (see PostHog.kt). Defaults mirror PostHogAndroidConfig.kt.

package com.posthog.android

import android.content.Context
import com.posthog.PostHogConfig

open class PostHogAndroidConfig(projectToken: String, host: String = "https://us.i.posthog.com") : PostHogConfig(projectToken, host) {
    var captureApplicationLifecycleEvents: Boolean = true
    var captureDeepLinks: Boolean = true
    var captureScreenViews: Boolean = true
    var capturePushNotificationSubscriptions: Boolean = true
    var capturePushNotificationOpened: Boolean = true
    var captureElementInteractions: Boolean = false
    var captureRageClicks: Boolean = false
    var captureDeadClicks: Boolean = false
    var detectAppLanguage: Boolean = true
}

/** Records setup() calls: setup is the point where the real SDK starts making network requests. */
class PostHogAndroid {
    companion object {
        val setups = mutableListOf<PostHogAndroidConfig>()

        fun <T : PostHogAndroidConfig> setup(context: Context, config: T) {
            setups.add(config)
        }
    }
}
