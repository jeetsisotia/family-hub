package com.familyhub.app.core.security

import java.net.URI
import java.util.Locale

/** URL checks shared by the browser's navigation, permission and external-app boundaries. */
object WebUrlPolicy {
    private val internalSchemes = setOf("http", "https", "file", "content", "android.resource", "javascript", "data", "blob", "about", "intent", "android-app")

    private fun parse(raw: String): URI? {
        if (raw.isBlank() || raw.length > 16_384 || raw.any { it.isISOControl() || it == '\\' }) return null
        return runCatching { URI(raw) }.getOrNull()
    }

    private fun webUri(raw: String): URI? = parse(raw)?.takeIf {
        !it.isOpaque && it.scheme?.lowercase(Locale.ROOT) in setOf("http", "https") &&
            !it.host.isNullOrBlank() && it.rawUserInfo == null && (it.port == -1 || it.port in 1..65535)
    }

    fun isWebUrl(raw: String): Boolean = webUri(raw) != null
    fun isHttpsUrl(raw: String): Boolean = webUri(raw)?.scheme.equals("https", ignoreCase = true)
    fun isBrowserUrl(raw: String): Boolean = isWebUrl(raw) || raw == "about:blank"

    /** Rejected addresses may contain credentials or private file data; never turn them into a web search. */
    fun isRejectedAddress(raw: String): Boolean {
        if (isBrowserUrl(raw)) return false
        val scheme = raw.substringBefore(':', "").lowercase(Locale.ROOT)
        return scheme in internalSchemes || scheme in setOf("tel", "sms", "mailto", "upi") || raw.contains("://")
    }

    fun host(raw: String): String = webUri(raw)?.host?.lowercase(Locale.ROOT).orEmpty()

    /** Keep the port: permission for one origin must not silently grant access to another. */
    fun origin(raw: String): String {
        val u = webUri(raw) ?: return ""
        val scheme = u.scheme.lowercase(Locale.ROOT)
        val port = u.port.takeUnless { it == -1 || (scheme == "https" && it == 443) || (scheme == "http" && it == 80) }
        return "$scheme://${u.host.lowercase(Locale.ROOT)}" + (port?.let { ":$it" } ?: "")
    }

    /** Only the current HTTPS top-level origin may ask for camera, microphone or location. */
    fun mayRequestPermission(requestOrigin: String, pageUrl: String): Boolean =
        isHttpsUrl(requestOrigin) && isHttpsUrl(pageUrl) && origin(requestOrigin) == origin(pageUrl)

    /** App links are handed to Android only after a user gesture and an explicit confirmation. */
    fun isExternalAppUrl(raw: String): Boolean {
        val u = parse(raw) ?: return false
        val scheme = u.scheme?.lowercase(Locale.ROOT) ?: return false
        return scheme !in internalSchemes && !u.rawSchemeSpecificPart.isNullOrBlank() && u.rawUserInfo == null
    }
}
