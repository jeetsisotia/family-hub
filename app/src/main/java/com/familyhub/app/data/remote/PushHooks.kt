package com.familyhub.app.data.remote

/**
 * Lets the data layer ask for push wake-ups without depending on Firebase Messaging (so the repositories stay
 * testable on a plain JVM). FamilyHubApplication connects these to com.familyhub.app.push.Push.
 */
object PushHooks {
    /** familyId, kind ("chat", "call", "expense", "approval"), record id. */
    @Volatile var announce: (String, String, String) -> Unit = { _, _, _ -> }
    /** Removes this phone's push token for the signed-in account; runs before sign-out. */
    @Volatile var beforeSignOut: suspend () -> Unit = {}
}
