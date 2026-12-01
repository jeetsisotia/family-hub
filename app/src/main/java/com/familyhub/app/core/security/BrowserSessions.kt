package com.familyhub.app.core.security

import android.content.Context
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewDatabase
import androidx.webkit.WebStorageCompat
import androidx.webkit.WebViewFeature
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.ai.GoogleLinks
import com.familyhub.app.core.connectors.GoogleWrite
import com.familyhub.app.core.connectors.MicrosoftLink
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import kotlin.coroutines.resume

/**
 * WebView has one shared profile on the supported platform APIs. Before a different Firebase account
 * can use it, destroy old views and clear its authentication/storage. No family records or files are erased.
 */
object BrowserSessions {
    data class Status(val generation: Long = 0, val ready: Boolean = false, val error: Boolean = false, val needsUpdate: Boolean = false)
    private val mutableStatus = MutableStateFlow(Status())
    val status = mutableStatus.asStateFlow()
    private val gate = AccountSessionGate()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val resetMutex = Mutex()
    private val liveViews = LinkedHashMap<WebView, () -> Unit>()
    private var installed = false
    private var browserStarted = false
    private var observedUid: String? = null
    private var desiredUid: String? = null
    private var resetJob: Job? = null
    private const val PREFS = "browser_session_owner"
    private const val OWNER = "sha256_uid"

    /** Install before activities; this does not initialize WebView until the browser is actually used. */
    fun install(context: Context) {
        if (installed) return
        installed = true
        val app = context.applicationContext
        val auth = FirebaseAuth.getInstance()
        observedUid = auth.currentUser?.uid
        auth.addAuthStateListener {
            val next = it.currentUser?.uid
            if (next != observedUid) {
                observedUid = next
                AiSession.signOut()
                if (next != null) AiSession.start(app, next)
                com.familyhub.app.core.platform.AuditLog.load(app)
                com.familyhub.app.ui.ai.AiDraft.open(null)
                GoogleLinks.Service.values().forEach(GoogleLinks::forget)
                GoogleWrite.forget()
                MicrosoftLink.signOut()
                // Removing the marker first makes an interrupted cleanup retry after process restart.
                app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(OWNER).commit()
                queueReset(app, next)
            }
        }
    }

    fun isReadyFor(uid: String): Boolean =
        FirebaseAuth.getInstance().currentUser?.uid == uid && gate.permits(uid)

    fun prepare(context: Context, uid: String) {
        install(context)
        if (uid.isBlank() || FirebaseAuth.getInstance().currentUser?.uid != uid) return
        if (isReadyFor(uid) || (desiredUid == uid && resetJob?.isActive == true)) return
        browserStarted = true
        queueReset(context.applicationContext, uid)
    }

    fun attach(view: WebView, uid: String, onClosed: () -> Unit): Boolean {
        liveViews[view] = onClosed
        return isReadyFor(uid)
    }

    fun release(view: WebView) {
        if (!close(view)) {
            val lease = gate.begin(FirebaseAuth.getInstance().currentUser?.uid)
            mutableStatus.value = Status(lease.generation, error = true)
        }
    }

    private fun close(view: WebView): Boolean {
        val closed = liveViews[view] ?: return true
        if (runCatching { destroy(view) }.isFailure) return false
        liveViews.remove(view)
        // UI callbacks must not interrupt teardown of the remaining views.
        runCatching { closed() }
        return true
    }

    private fun destroy(view: WebView) {
        view.stopLoading()
        view.settings.javaScriptEnabled = false
        (view.parent as? ViewGroup)?.removeView(view)
        view.destroy()
    }

    private fun queueReset(app: Context, uid: String?) {
        desiredUid = uid
        val lease = gate.begin(uid)
        mutableStatus.value = Status(lease.generation)
        // A view that could not be stopped remains tracked, and the next account stays blocked.
        val closed = liveViews.keys.toList().map(::close).all { it }
        if (!closed) {
            mutableStatus.value = Status(lease.generation, error = true)
            return
        }
        if (!browserStarted) return
        resetJob = scope.launch {
            resetMutex.withLock {
                if (!gate.isCurrent(lease)) return@withLock
                try {
                    val p = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    val owner = uid?.let(AccountScope::key)
                    if (owner == null || p.getString(OWNER, null) != owner) {
                        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA)) {
                            mutableStatus.value = Status(lease.generation, error = true, needsUpdate = true)
                            return@withLock
                        }
                        clearProfile(app)
                    }
                    if (!gate.isCurrent(lease) || FirebaseAuth.getInstance().currentUser?.uid != uid) return@withLock
                    check(p.edit().apply { if (owner == null) remove(OWNER) else putString(OWNER, owner) }.commit())
                    CookieManager.getInstance().setAcceptCookie(owner != null)
                    if (gate.complete(lease)) mutableStatus.value = Status(lease.generation, ready = true)
                } catch (_: Exception) {
                    if (gate.isCurrent(lease)) mutableStatus.value = Status(lease.generation, error = true)
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    private suspend fun clearProfile(app: Context) {
        val cookies = CookieManager.getInstance()
        cookies.setAcceptCookie(false)
        GeolocationPermissions.getInstance().clearAll()
        WebViewDatabase.getInstance(app).clearHttpAuthUsernamePassword()
        WebViewDatabase.getInstance(app).clearFormData()
        // Unlike legacy WebStorage.deleteAllData, this includes service workers/cache storage and
        // completes before the next account can create a page. Bookmarks and downloaded files remain.
        withTimeout(15_000L) {
            suspendCancellableCoroutine<Unit> { continuation ->
                WebStorageCompat.deleteBrowsingData(WebStorage.getInstance()) {
                    if (continuation.isActive) continuation.resume(Unit)
                }
            }
            suspendCancellableCoroutine<Unit> { continuation ->
                WebView.clearClientCertPreferences { if (continuation.isActive) continuation.resume(Unit) }
            }
        }
        cookies.flush()
    }
}
