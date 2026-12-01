package com.google.android.gms.auth.api.identity

import android.accounts.Account
import android.content.Context
import android.content.Intent
import com.google.android.gms.common.api.Scope
import java.util.concurrent.CopyOnWriteArrayList

class AuthorizationRequest(val account: Account?, val scopes: List<Scope>) {
    companion object { fun builder() = Builder() }
    class Builder {
        private var account: Account? = null
        private var scopes = emptyList<Scope>()
        fun setAccount(value: Account): Builder { account = value; return this }
        fun setRequestedScopes(value: List<Scope>): Builder { scopes = value; return this }
        fun build() = AuthorizationRequest(account, scopes)
    }
}
class AuthorizationResult(val accessToken: String?, private val resolution: Boolean = false) {
    fun hasResolution() = resolution
}
class PendingAuthorization(val resolve: suspend () -> AuthorizationResult)
class AuthorizationClient {
    val requests = CopyOnWriteArrayList<AuthorizationRequest>()
    var onAuthorize: suspend (AuthorizationRequest) -> AuthorizationResult = { AuthorizationResult("synthetic-token") }
    var onConsent: () -> AuthorizationResult = { AuthorizationResult("synthetic-consent-token") }
    fun authorize(request: AuthorizationRequest): PendingAuthorization {
        requests += request
        return PendingAuthorization { onAuthorize(request) }
    }
    @Suppress("UNUSED_PARAMETER")
    fun getAuthorizationResultFromIntent(data: Intent?): AuthorizationResult = onConsent()
    fun reset() {
        requests.clear()
        onAuthorize = { AuthorizationResult("synthetic-token") }
        onConsent = { AuthorizationResult("synthetic-consent-token") }
    }
}
object Identity {
    val client = AuthorizationClient()
    @Suppress("UNUSED_PARAMETER") fun getAuthorizationClient(context: Context) = client
}
