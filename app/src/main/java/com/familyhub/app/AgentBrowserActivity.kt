package com.familyhub.app

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.OpenInNew
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.familyhub.app.core.security.BrowserIntents
import com.familyhub.app.core.security.BrowserSessions
import com.familyhub.app.core.security.WebUrlPolicy
import com.familyhub.app.core.theme.FamilyHubTheme
import com.google.firebase.auth.FirebaseAuth

/**
 * The official website of a service, opened inside Family Hub with the details the assistant prepared.
 * You sign in here yourself (the sign-in stays for next time) and you tap the final Book, Pay or Apply.
 * Family Hub never fills passwords, never taps those buttons and never reads the pages.
 */
class AgentBrowserActivity : ComponentActivity() {

    companion object {
        private const val EXTRA_URL = "url"
        private const val EXTRA_TITLE = "title"

        fun open(ctx: Context, url: String, title: String) {
            ctx.startActivity(
                Intent(ctx, AgentBrowserActivity::class.java)
                    .putExtra(EXTRA_URL, url)
                    .putExtra(EXTRA_TITLE, title)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val start = intent.getStringExtra(EXTRA_URL).orEmpty()
        val title = intent.getStringExtra(EXTRA_TITLE).orEmpty().ifBlank { "Website" }
        val uid = FirebaseAuth.getInstance().currentUser?.uid.orEmpty()
        if (uid.isBlank() || !WebUrlPolicy.isHttpsUrl(start)) {
            finish()
            return
        }
        setContent {
            FamilyHubTheme {
                val session by BrowserSessions.status.collectAsState()
                LaunchedEffect(uid) { BrowserSessions.prepare(this@AgentBrowserActivity, uid) }
                LaunchedEffect(session.generation) {
                    if (FirebaseAuth.getInstance().currentUser?.uid != uid) finish()
                }
                if (!session.ready || !BrowserSessions.isReadyFor(uid)) {
                    Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center) {
                        if (session.error) {
                            Text(if (session.needsUpdate) "Update Android System WebView to use the in-app browser. You can open the page in your device browser now."
                                else "The browser could not be prepared safely. Please retry.")
                            TextButton(onClick = { BrowserSessions.prepare(this@AgentBrowserActivity, uid) }) { Text("Retry") }
                            TextButton(onClick = {
                                runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(start)).addCategory(Intent.CATEGORY_BROWSABLE)) }
                            }) { Text("Open in device browser") }
                        } else {
                            CircularProgressIndicator()
                            Text("Preparing your browser…", Modifier.padding(top = 16.dp))
                        }
                        TextButton(onClick = { finish() }) { Text("Close") }
                    }
                    return@FamilyHubTheme
                }
                var web by remember { mutableStateOf<WebView?>(null) }
                var host by remember { mutableStateOf(Uri.parse(start).host.orEmpty()) }
                var progress by remember { mutableStateOf(0) }
                var canBack by remember { mutableStateOf(false) }
                var external by remember { mutableStateOf<Uri?>(null) }
                DisposableEffect(Unit) {
                    onDispose { web?.let(BrowserSessions::release); web = null }
                }
                BackHandler(enabled = canBack) { web?.goBack() }
                Column(modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding().navigationBarsPadding()) {
                    Row(modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { finish() }) { Icon(Icons.Outlined.Close, contentDescription = "Close") }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Outlined.Lock, contentDescription = null, modifier = Modifier.size(12.dp), tint = Color(0xFF34C759))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(host, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                        IconButton(onClick = {
                            val u = web?.url ?: start
                            if (!WebUrlPolicy.isHttpsUrl(u)) return@IconButton
                            try {
                                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u)).addCategory(Intent.CATEGORY_BROWSABLE))
                            } catch (e: Exception) {
                                // No other app can open it; stay here.
                            }
                        }) { Icon(Icons.Outlined.OpenInNew, contentDescription = "Open in the app or browser") }
                    }
                    if (progress in 1..99) LinearProgressIndicator(progress = { progress / 100f }, modifier = Modifier.fillMaxWidth())
                    Text(
                        "Check the website address before signing in. Review the details, then tap Book, Pay or Apply yourself. " +
                            "SARAH AI never taps those for you.",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
                        modifier = Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant).padding(horizontal = 12.dp, vertical = 6.dp)
                    )
                    key(session.generation) { AndroidView(
                        modifier = Modifier.fillMaxSize(),
                        factory = { ctx ->
                            WebView(ctx).apply {
                                web = this
                                if (!BrowserSessions.attach(this, uid) {
                                    web = null
                                    if (FirebaseAuth.getInstance().currentUser?.uid != uid) finish()
                                }) return@apply
                                settings.javaScriptEnabled = true
                                settings.domStorageEnabled = true
                                settings.allowFileAccess = false
                                settings.allowContentAccess = false
                                settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                                settings.safeBrowsingEnabled = true
                                settings.setSupportMultipleWindows(false)
                                CookieManager.getInstance().setAcceptCookie(true)
                                CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
                                webChromeClient = object : WebChromeClient() {
                                    override fun onProgressChanged(view: WebView?, newProgress: Int) {
                                        progress = newProgress
                                    }
                                }
                                webViewClient = object : WebViewClient() {
                                    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                                        if (!BrowserSessions.isReadyFor(uid)) return true
                                        val r = request ?: return true
                                        val u = r.url
                                        if (WebUrlPolicy.isHttpsUrl(u.toString())) return false
                                        // Never allow a redirect or subframe to launch an Android action.
                                        if (r.isForMainFrame && r.hasGesture() &&
                                            BrowserIntents.forAppLink(u, packageName) != null &&
                                            !WebUrlPolicy.isWebUrl(u.toString())) {
                                            external = u
                                        }
                                        return true
                                    }

                                    override fun onPageFinished(view: WebView?, url: String?) {
                                        if (!BrowserSessions.isReadyFor(uid)) return
                                        host = Uri.parse(url.orEmpty()).host.orEmpty()
                                        canBack = view?.canGoBack() == true
                                        CookieManager.getInstance().flush()
                                    }
                                }
                                loadUrl(start)
                            }
                        }
                    ) }
                }
                external?.let { uri ->
                    AlertDialog(
                        onDismissRequest = { external = null },
                        title = { Text("Open another app?") },
                        text = { Text("This website wants to open an app on your phone. Continue only if you intended to follow this link.") },
                        confirmButton = { TextButton(onClick = {
                            external = null
                            if (!BrowserSessions.isReadyFor(uid)) return@TextButton
                            BrowserIntents.forAppLink(uri, packageName)?.let { i ->
                                runCatching { startActivity(i) }
                            }
                        }) { Text("Open") } },
                        dismissButton = { TextButton(onClick = { external = null }) { Text("Stay here") } }
                    )
                }
            }
        }
    }
}
