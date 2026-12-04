// posthog-android 4.2.4 test doubles, continued (see PostHog.kt). Defaults mirror the real SDK.

package com.posthog.errortracking

class PostHogErrorTrackingConfig {
    var autoCapture: Boolean = false
    var captureNativeCrashes: Boolean = false
}
