@file:Suppress("UNUSED_PARAMETER")
package androidx.credentials

import android.content.Context

open class Credential
class CustomCredential(val type: String, val data: Any) : Credential()
class GetCredentialResponse(val credential: Credential)
class ClearCredentialStateRequest
class GetCredentialRequest {
    class Builder {
        fun addCredentialOption(option: Any) = this
        fun build() = GetCredentialRequest()
    }
}

class CredentialManager {
    companion object {
        var clearCalls = 0
        var onClear: suspend () -> Unit = { }
        fun create(context: Context) = CredentialManager()
        fun reset() { clearCalls = 0; onClear = { } }
    }
    suspend fun clearCredentialState(request: ClearCredentialStateRequest) {
        clearCalls++
        onClear()
    }
    suspend fun getCredential(context: Context, request: GetCredentialRequest): GetCredentialResponse =
        error("The call-isolation harness never requests a real credential")
}
