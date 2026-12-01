package com.familyhub.app

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import com.familyhub.app.core.connectors.MicrosoftLink

/** Receives the answer from Microsoft's sign-in page (com.familyhub.app://oauth/microsoft), then returns to the app. */
class OAuthRedirectActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        intent?.data?.let { if (it.scheme == "com.familyhub.app" && it.host == "oauth" && it.path == "/microsoft") MicrosoftLink.complete(it) }
        startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        finish()
    }
}
