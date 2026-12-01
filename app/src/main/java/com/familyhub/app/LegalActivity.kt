package com.familyhub.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity

/** Bundled legal documents: readable offline, including before Google sign-in. */
class LegalActivity : ComponentActivity() {
    companion object {
        private val allowed = setOf("index", "terms", "privacy", "disclaimer", "safety", "permissions", "deletion", "contact")
        fun intent(context: Context, page: String): Intent =
            Intent(context, LegalActivity::class.java).putExtra("page", page.takeIf { it in allowed } ?: "index")
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val page = intent.getStringExtra("page")?.takeIf { it in allowed } ?: "index"
        val web = WebView(this)
        web.settings.javaScriptEnabled = false
        web.settings.allowFileAccessFromFileURLs = false
        web.settings.allowUniversalAccessFromFileURLs = false
        web.settings.domStorageEnabled = false
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                val uri = Uri.parse(url ?: return true)
                if (uri.scheme == "file" && uri.path?.startsWith("/android_asset/legal/") == true) return false
                if (uri.scheme == "https") {
                    try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (_: Exception) {}
                }
                return true
            }
        }
        setContentView(web)
        web.loadUrl("file:///android_asset/legal/$page.html")
    }
}
