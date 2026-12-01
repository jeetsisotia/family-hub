package com.familyhub.app.core.security

import android.content.Intent
import android.net.Uri

/** Never execute an action, component, selector, grant or extra supplied by an untrusted web page. */
object BrowserIntents {
    fun forAppLink(uri: Uri, ownPackage: String): Intent? {
        val parsed = if (uri.scheme.equals("intent", ignoreCase = true)) {
            runCatching { Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME) }.getOrNull() ?: return null
        } else Intent(Intent.ACTION_VIEW, uri)
        val data = parsed.data ?: return null
        if (!WebUrlPolicy.isExternalAppUrl(data.toString()) && !WebUrlPolicy.isWebUrl(data.toString())) return null
        if (parsed.`package` == ownPackage || data.scheme.equals(ownPackage, ignoreCase = true)) return null
        // Rebuild instead of editing the parsed Intent: no extras, ClipData, selector or URI grants survive.
        return Intent(Intent.ACTION_VIEW, data).apply {
            addCategory(Intent.CATEGORY_BROWSABLE)
            parsed.`package`?.let { setPackage(it) }
        }
    }
}
