package androidx.credentials.exceptions

open class GetCredentialException(val type: String = "inert-test") : Exception(type)
class GetCredentialCancellationException : GetCredentialException()
class NoCredentialException : GetCredentialException()
