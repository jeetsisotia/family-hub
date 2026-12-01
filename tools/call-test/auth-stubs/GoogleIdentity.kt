@file:Suppress("UNUSED_PARAMETER")
package com.google.android.libraries.identity.googleid

class GetGoogleIdOption
class GetSignInWithGoogleOption {
    class Builder(clientId: String) {
        fun build() = GetSignInWithGoogleOption()
    }
}
class GoogleIdTokenCredential(val idToken: String) {
    companion object {
        const val TYPE_GOOGLE_ID_TOKEN_CREDENTIAL = "inert-test-google-id-token"
        fun createFrom(data: Any): GoogleIdTokenCredential = error("Real credentials are not used in this harness")
    }
}
