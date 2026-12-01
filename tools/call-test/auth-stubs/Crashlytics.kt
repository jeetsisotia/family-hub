@file:Suppress("UNUSED_PARAMETER")
package com.google.firebase.crashlytics

class FirebaseCrashlytics {
    companion object { fun getInstance() = FirebaseCrashlytics() }
    fun recordException(error: Exception) = Unit
}
