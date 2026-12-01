package android.util
object Base64 {
    const val URL_SAFE = 8
    const val NO_WRAP = 2
    @Suppress("UNUSED_PARAMETER")
    fun decode(value: String, flags: Int): ByteArray = java.util.Base64.getUrlDecoder().decode(value)
}
