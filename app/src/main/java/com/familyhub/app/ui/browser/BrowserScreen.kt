package com.familyhub.app.ui.browser

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Environment
import android.webkit.*
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.familyhub.app.core.agent.AgentLogic
import com.familyhub.app.core.agent.AgentStore
import com.familyhub.app.core.security.BrowserIntents
import com.familyhub.app.core.security.BrowserSessions
import com.familyhub.app.core.security.WebUrlPolicy
import com.familyhub.app.ui.AppEnv
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray

/** One open tab. Private tabs keep no history, cache or form data. */
class BrowserTab(val id: Long, val private: Boolean, startUrl: String) {
    var url by mutableStateOf(startUrl)
    var title by mutableStateOf("")
    var progress by mutableIntStateOf(0)
    var canBack by mutableStateOf(false)
    var canForward by mutableStateOf(false)
    var desktop by mutableStateOf(false)
    var secure by mutableStateOf(WebUrlPolicy.isHttpsUrl(startUrl))
    var view: WebView? = null
}

private const val MOBILE_UA_MARK = "FamilyHub"
/** Default home page and search engine. */
const val GOOGLE = "https://www.google.com"
private const val DESKTOP_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"

/**
 * Family Hub's own web browser: tabs, address and search bar, back and forward, reload, bookmarks, history,
 * downloads, find on page, desktop or mobile sites, full screen, private tabs, per-site camera, microphone and
 * location permissions, clearing data, and opening a page in another app.
 *
 * Safety: no JavaScript bridge is added to pages, file access is off, mixed content is blocked and Safe Browsing
 * stays on. Page text is only read when you tap "Read this page", and password, OTP, card and ID fields are never
 * read or filled.
 */
@SuppressLint("SetJavaScriptEnabled")
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BrowserScreen(env: AppEnv, startUrl: String = "", initialGoal: String? = null) {
    val ctx = LocalContext.current
    val session by BrowserSessions.status.collectAsState()
    LaunchedEffect(env.uid) { BrowserSessions.prepare(ctx, env.uid) }
    if (!session.ready || !BrowserSessions.isReadyFor(env.uid)) {
        BackHandler(onBack = env.onBack)
        Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center) {
            if (session.error) {
                Text(if (session.needsUpdate) "Update Android System WebView to use the in-app browser. You can open the page in your device browser now."
                    else "The browser could not be prepared safely. Please retry.")
                TextButton(onClick = { BrowserSessions.prepare(ctx, env.uid) }) { Text("Retry") }
                TextButton(onClick = {
                    val url = BrowserStore.toUrl(startUrl.ifBlank { GOOGLE }).takeIf(WebUrlPolicy::isWebUrl) ?: GOOGLE
                    runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)) }
                }) { Text("Open in device browser") }
            } else {
                CircularProgressIndicator()
                Text("Preparing your browser…", Modifier.padding(top = 16.dp))
            }
            TextButton(onClick = env.onBack) { Text("Back") }
        }
        return
    }
    key(env.uid, session.generation) { BrowserContent(env, startUrl, initialGoal) }
}

@SuppressLint("SetJavaScriptEnabled")
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BrowserContent(env: AppEnv, startUrl: String, initialGoal: String?) {
    val ctx = LocalContext.current
    val store = remember(env.uid) { BrowserStore(ctx, env.uid) }
    val engine = remember { store.searchEngine }  // Google unless changed
    val tabs = remember { mutableStateListOf(BrowserTab(1L, false, BrowserStore.toUrl(startUrl.ifBlank { GOOGLE }, engine))) }
    var active by remember { mutableLongStateOf(1L) }
    val tab = tabs.firstOrNull { it.id == active } ?: tabs.first()
    var address by remember(tab.id) { mutableStateOf(tab.url) }
    var editing by remember { mutableStateOf(false) }
    var sheet by remember { mutableStateOf<String?>(null) }
    var menu by remember { mutableStateOf(false) }
    var fullScreen by remember { mutableStateOf(false) }
    var finding by remember { mutableStateOf(false) }
    var findText by remember { mutableStateOf("") }
    var findCount by remember { mutableStateOf("") }
    var pendingDownload by remember { mutableStateOf<Triple<String, String, String>?>(null) }
    var pendingPermission by remember { mutableStateOf<Triple<String, String, (Boolean, Boolean) -> Unit>?>(null) }
    var external by remember { mutableStateOf<Uri?>(null) }
    var bookmarked by remember(tab.url) { mutableStateOf(store.isBookmarked(tab.url)) }
    var agentGoal by remember(env.uid) { mutableStateOf(initialGoal) }
    var askGoal by remember { mutableStateOf(false) }

    val articles = remember(env.uid) { ArticleStore(ctx, env.uid) }
    val focus = androidx.compose.ui.platform.LocalFocusManager.current
    val scope = rememberCoroutineScope()
    /** The page as plain text, and whether its tab was private. */
    var reading by remember { mutableStateOf<Pair<Articles.Article, Boolean>?>(null) }
    fun say(t: String) = Toast.makeText(ctx, t, Toast.LENGTH_LONG).show()
    fun keep(a: Articles.Article) {
        scope.launch {
            val answer = withContext(Dispatchers.IO) {
                Articles.refusal(a, articles.list()) ?: if (articles.save(a)) "Saved. Find it in the menu under Saved articles." else "This could not be kept on the phone."
            }
            say(answer)
        }
    }
    fun withText(t: BrowserTab, then: (Articles.Article) -> Unit) {
        val view = t.view ?: return
        view.evaluateJavascript(ARTICLE_JS) { raw ->
            if (!BrowserSessions.isReadyFor(env.uid)) return@evaluateJavascript
            val a = articleFrom(raw, System.currentTimeMillis())
            if (a == null) say("There is not enough text to read on this page.") else then(a)
        }
    }

    fun load(t: BrowserTab, typed: String) {
        if (!BrowserSessions.isReadyFor(env.uid)) return
        val u = BrowserStore.toUrl(typed, engine)
        t.url = u
        t.view?.loadUrl(u)
    }

    /** Opens what stands in the address bar and leaves the bar, which also closes the keyboard. */
    fun go() { load(tab, address); focus.clearFocus(); editing = false }

    fun newTab(private: Boolean, url: String = GOOGLE) {
        val safeUrl = BrowserStore.toUrl(url, engine)
        val t = BrowserTab(System.currentTimeMillis(), private, safeUrl)
        tabs.add(t); active = t.id; address = safeUrl
    }

    fun closeTab(t: BrowserTab) {
        t.view?.let { view ->
            if (t.private) { view.clearHistory(); view.clearCache(true); view.clearFormData() }
            BrowserSessions.release(view)
        }
        tabs.remove(t)
        if (tabs.isEmpty()) tabs.add(BrowserTab(System.currentTimeMillis(), false, GOOGLE))
        if (tabs.none { it.id == active }) active = tabs.last().id
    }

    DisposableEffect(Unit) { onDispose {
        pendingPermission?.third?.invoke(false, false)
        tabs.forEach { t -> t.view?.let(BrowserSessions::release); t.view = null }
    } }

    BackHandler {
        when {
            fullScreen -> fullScreen = false
            finding -> { finding = false; tab.view?.clearMatches() }
            tab.canBack -> tab.view?.goBack()
            else -> env.onBack()
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        if (!fullScreen) {
            // UAT build 244: one compact toolbar (back, address, reload, tabs, menu) instead of two rows with Home and
            // App Hub repeated; forward, start page and shortcuts are in the menu, so the page gets the space.
            Row(Modifier.fillMaxWidth().padding(horizontal = 2.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { if (tab.canBack) tab.view?.goBack() else env.onBack() }) {
                    Icon(Icons.Outlined.ArrowBack, if (tab.canBack) "Back" else "Close browser")
                }
                OutlinedTextField(
                    value = if (editing) address else displayUrl(tab.url),
                    // Typing always counts as editing, also when the field never lost its focus after the last address.
                    onValueChange = { address = it; editing = true },
                    modifier = Modifier.weight(1f).onPreviewKeyEvent { e ->
                        // A real Enter key opens the address when it is let go. On the way down the focus would move on to the
                        // Back button, and letting go would press that.
                        if (e.key != Key.Enter && e.key != Key.NumPadEnter) false else { if (e.type == KeyEventType.KeyUp) go(); true }
                    }.onFocusChanged { editing = it.isFocused; if (it.isFocused) address = tab.url },
                    singleLine = true,
                    placeholder = { Text("Search or type a web address") },
                    leadingIcon = {
                        Icon(
                            when { tab.private -> Icons.Outlined.VisibilityOff; tab.secure -> Icons.Outlined.Lock; tab.url.isBlank() -> Icons.Outlined.Search; else -> Icons.Outlined.Language },
                            if (tab.private) "Private tab" else if (tab.secure) "Secure connection" else "Web address"
                        )
                    },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go),
                    keyboardActions = KeyboardActions(onGo = { go() }),
                    shape = RoundedCornerShape(24.dp)
                )
                IconButton(onClick = { if (tab.progress in 1..99) tab.view?.stopLoading() else tab.view?.reload() }) {
                    Icon(if (tab.progress in 1..99) Icons.Outlined.Close else Icons.Outlined.Refresh, if (tab.progress in 1..99) "Stop" else "Reload")
                }
                TextButton(onClick = { sheet = "tabs" }, contentPadding = PaddingValues(horizontal = 8.dp)) { Text("${tabs.size}", fontWeight = FontWeight.Bold) }
                Box {
                    IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreVert, "Browser menu") }
                    DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        DropdownMenuItem(text = { Text("Forward") }, leadingIcon = { Icon(Icons.Outlined.ArrowForward, null) }, enabled = tab.canForward,
                            onClick = { menu = false; tab.view?.goForward() })
                        DropdownMenuItem(text = { Text("Start page") }, leadingIcon = { Icon(Icons.Outlined.Home, null) }, onClick = { menu = false; load(tab, GOOGLE) })
                        DropdownMenuItem(text = { Text("Shortcuts and services") }, leadingIcon = { Icon(Icons.Outlined.Apps, null) }, onClick = { menu = false; sheet = "start" })
                        DropdownMenuItem(text = { Text("New tab") }, leadingIcon = { Icon(Icons.Outlined.Add, null) }, onClick = { menu = false; newTab(false) })
                        DropdownMenuItem(text = { Text("New private tab") }, leadingIcon = { Icon(Icons.Outlined.VisibilityOff, null) }, onClick = { menu = false; newTab(true) })
                        DropdownMenuItem(text = { Text(if (bookmarked) "Remove bookmark" else "Bookmark this page") },
                            leadingIcon = { Icon(if (bookmarked) Icons.Outlined.Bookmark else Icons.Outlined.BookmarkBorder, null) },
                            enabled = tab.url.startsWith("http"),
                            onClick = { menu = false; bookmarked = store.toggleBookmark(tab.url, tab.title.ifBlank { tab.url }) })
                        DropdownMenuItem(text = { Text("Bookmarks") }, leadingIcon = { Icon(Icons.Outlined.Bookmarks, null) }, onClick = { menu = false; sheet = "bookmarks" })
                        DropdownMenuItem(text = { Text("Reader view") }, leadingIcon = { Icon(Icons.Outlined.Article, null) }, enabled = tab.url.startsWith("http"),
                            onClick = { menu = false; val private = tab.private; withText(tab) { reading = it to private } })
                        // A private tab leaves nothing behind, so nothing can be kept from it.
                        if (!tab.private) DropdownMenuItem(text = { Text("Save to read later") }, leadingIcon = { Icon(Icons.Outlined.BookmarkAdd, null) }, enabled = tab.url.startsWith("http"),
                            onClick = { menu = false; withText(tab) { keep(it) } })
                        DropdownMenuItem(text = { Text("Saved articles") }, leadingIcon = { Icon(Icons.Outlined.LibraryBooks, null) }, onClick = { menu = false; sheet = "articles" })
                        DropdownMenuItem(text = { Text("History") }, leadingIcon = { Icon(Icons.Outlined.History, null) }, onClick = { menu = false; sheet = "history" })
                        DropdownMenuItem(text = { Text("Downloads") }, leadingIcon = { Icon(Icons.Outlined.Download, null) }, onClick = { menu = false; sheet = "downloads" })
                        DropdownMenuItem(text = { Text("Find on page") }, leadingIcon = { Icon(Icons.Outlined.Search, null) }, onClick = { menu = false; finding = true })
                        DropdownMenuItem(text = { Text(if (tab.desktop) "Mobile site" else "Desktop site") },
                            leadingIcon = { Icon(if (tab.desktop) Icons.Outlined.PhoneAndroid else Icons.Outlined.DesktopWindows, null) },
                            onClick = {
                                menu = false; tab.desktop = !tab.desktop
                                tab.view?.let { applyDesktop(it, tab.desktop); it.reload() }
                            })
                        DropdownMenuItem(text = { Text("Full screen") }, leadingIcon = { Icon(Icons.Outlined.Fullscreen, null) }, onClick = { menu = false; fullScreen = true })
                        // Google blocks signing in with a Google account inside apps; Chrome keeps that sign-in.
                        DropdownMenuItem(text = { Text("Open in Chrome") }, leadingIcon = { Icon(Icons.Outlined.OpenInNew, null) }, enabled = tab.url.startsWith("http"),
                            onClick = { menu = false; if (WebUrlPolicy.isWebUrl(tab.url)) runCatching {
                                ctx.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(tab.url)).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                            } })
                        DropdownMenuItem(text = { Text("AI agent: do a task here") }, leadingIcon = { Icon(Icons.Outlined.SmartToy, null) },
                            enabled = tab.url.startsWith("http") && com.familyhub.app.core.platform.Plugins.enabled(ctx, "browser_agent") &&
                                !com.familyhub.app.core.platform.EmergencyStop.on.collectAsState().value, onClick = { menu = false; askGoal = true })
                        DropdownMenuItem(text = { Text("Assistant on this page") }, leadingIcon = { Icon(Icons.Outlined.AutoAwesome, null) },
                            enabled = tab.url.startsWith("http") && com.familyhub.app.core.platform.Plugins.enabled(ctx, "browser_agent") &&
                                !com.familyhub.app.core.platform.EmergencyStop.on.collectAsState().value, onClick = { menu = false; sheet = "agent" })
                        DropdownMenuItem(text = { Text("Share link") }, leadingIcon = { Icon(Icons.Outlined.Share, null) }, enabled = tab.url.startsWith("http"), onClick = {
                            menu = false
                            ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, tab.url), "Share link"))
                        })
                        DropdownMenuItem(text = { Text("Open in another app") }, leadingIcon = { Icon(Icons.Outlined.OpenInNew, null) }, enabled = tab.url.startsWith("http"),
                            onClick = { menu = false; external = Uri.parse(tab.url) })
                        DropdownMenuItem(text = { Text("Site permissions") }, leadingIcon = { Icon(Icons.Outlined.Security, null) }, onClick = { menu = false; sheet = "perms" })
                        DropdownMenuItem(text = { Text("Clear browsing data") }, leadingIcon = { Icon(Icons.Outlined.DeleteSweep, null) }, onClick = { menu = false; sheet = "clear" })
                    }
                }
            }
            if (tab.private || tab.desktop) Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (tab.private) AssistChip(onClick = {}, label = { Text("Private") }, leadingIcon = { Icon(Icons.Outlined.VisibilityOff, null) })
                if (tab.desktop) AssistChip(onClick = {}, label = { Text("Desktop") })
            }
            if (tab.progress in 1..99) LinearProgressIndicator(progress = { tab.progress / 100f }, modifier = Modifier.fillMaxWidth())
        }
        if (finding) {
            Row(Modifier.fillMaxWidth().padding(6.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(findText, { findText = it; tab.view?.findAllAsync(it) }, Modifier.weight(1f), singleLine = true,
                    placeholder = { Text("Find on page") }, trailingIcon = { Text(findCount) })
                IconButton(onClick = { tab.view?.findNext(false) }) { Icon(Icons.Outlined.KeyboardArrowUp, "Previous match") }
                IconButton(onClick = { tab.view?.findNext(true) }) { Icon(Icons.Outlined.KeyboardArrowDown, "Next match") }
                IconButton(onClick = { finding = false; findText = ""; tab.view?.clearMatches() }) { Icon(Icons.Outlined.Close, "Close find") }
            }
        }

        Box(Modifier.weight(1f).fillMaxWidth()) {
            if (tab.url.isBlank() || tab.url == "about:blank") {
                StartPage(store, onOpen = { load(tab, it) }, onServices = { env.navigate("services") })
            }
            key(tab.id) {
                AndroidView(
                    modifier = if (tab.url.isBlank() || tab.url == "about:blank") Modifier.size(0.dp) else Modifier.fillMaxSize(),
                    factory = { c ->
                        (tab.view ?: WebView(c).also { wv ->
                            tab.view = wv
                            if (!BrowserSessions.attach(wv, env.uid) { tab.view = null }) return@also
                            setup(wv, tab, env.uid,
                                onPage = { t, u -> if (!tab.private && BrowserSessions.isReadyFor(env.uid)) store.addHistory(u, t) },
                                onDownload = { url, name, mime -> pendingDownload = Triple(url, name, mime) },
                                onPermission = { origin, what, cb ->
                                    pendingPermission?.third?.invoke(false, false)
                                    pendingPermission = Triple(origin, what, cb)
                                },
                                onExternal = { external = it },
                                onFind = { n, cur -> findCount = if (n == 0) "0" else "${cur + 1}/$n" })
                            if (tab.url.isNotBlank()) wv.loadUrl(tab.url)
                        }).also { (it.parent as? android.view.ViewGroup)?.removeView(it) }
                    }
                )
            }
            agentGoal?.let { g ->
                Box(Modifier.align(Alignment.BottomCenter).padding(10.dp)) { key(env.uid, g) { BrowserAgentPanel(tab, g, env.uid) { agentGoal = null } } }
            }
            if (fullScreen) SmallFloatingActionButton(onClick = { fullScreen = false }, modifier = Modifier.align(Alignment.TopEnd).padding(12.dp)) {
                Icon(Icons.Outlined.FullscreenExit, "Exit full screen")
            }
        }
    }

    // ---------- Dialogs and sheets ----------

    if (askGoal) {
        var goal by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { askGoal = false },
            title = { Text("What should the agent do?") },
            text = {
                Column {
                    OutlinedTextField(goal, { goal = it }, Modifier.fillMaxWidth(), minLines = 2,
                        placeholder = { Text("Find the cheapest Delhi to Goa flight next Friday") })
                    Text("It works step by step on this page and stops before paying, booking, submitting, sending or signing in. It never types passwords or codes.",
                        style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 8.dp))
                }
            },
            confirmButton = { TextButton(enabled = goal.isNotBlank(), onClick = { askGoal = false; agentGoal = goal.trim() }) { Text("Start") } },
            dismissButton = { TextButton(onClick = { askGoal = false }) { Text("Cancel") } }
        )
    }

    pendingDownload?.let { (url, name, mime) ->
        AlertDialog(
            onDismissRequest = { pendingDownload = null },
            title = { Text("Download this file?") },
            text = { Text("$name\nfrom ${BrowserStore.origin(url)}\n\nIt is saved in Sarah AI's downloads folder. Only open files from sites you trust.") },
            confirmButton = { TextButton(onClick = {
                pendingDownload = null
                if (BrowserSessions.isReadyFor(env.uid)) startDownload(ctx, store, url, name, mime, tab.private)
            }) { Text("Download") } },
            dismissButton = { TextButton(onClick = { pendingDownload = null }) { Text("Cancel") } }
        )
    }
    pendingPermission?.let { (origin, what, cb) ->
        AlertDialog(
            onDismissRequest = { pendingPermission = null; cb(false, false) },
            title = { Text("Allow ${origin.removePrefix("https://")}?") },
            text = { Text("This site wants to use your $what.") },
            confirmButton = {
                Row {
                    TextButton(onClick = { pendingPermission = null; cb(true, false) }) { Text("Allow once") }
                    TextButton(onClick = { pendingPermission = null; cb(true, true) }) { Text("Always") }
                }
            },
            dismissButton = { TextButton(onClick = { pendingPermission = null; cb(false, true) }) { Text("Block") } }
        )
    }
    external?.let { uri ->
        AlertDialog(
            onDismissRequest = { external = null },
            title = { Text("Open outside Sarah AI?") },
            text = { Text(externalLabel(uri)) },
            confirmButton = {
                TextButton(onClick = {
                    external = null
                    if (!BrowserSessions.isReadyFor(env.uid)) return@TextButton
                    val i = BrowserIntents.forAppLink(uri, ctx.packageName)
                    try { i?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)?.let { ctx.startActivity(it) } }
                    catch (e: Exception) { Toast.makeText(ctx, "No app can open this", Toast.LENGTH_SHORT).show() }
                }) { Text("Open") }
            },
            dismissButton = { TextButton(onClick = { external = null }) { Text("Stay here") } }
        )
    }

    reading?.let { (a, private) ->
        ArticleReader(a, saved = false, onSave = if (private) null else ({ keep(a); reading = null }), onRead = null, onRemove = null, onOpenPage = null, onClose = { reading = null })
    }

    if (sheet != null) {
        ModalBottomSheet(onDismissRequest = { sheet = null }) {
            Column(Modifier.fillMaxWidth().heightIn(max = 560.dp).padding(horizontal = 16.dp).padding(bottom = 24.dp)) {
                when (sheet) {
                    "tabs" -> TabsSheet(tabs, active, onPick = { active = it.id; sheet = null }, onClose = { closeTab(it) },
                        onNew = { newTab(it); sheet = null })
                    "bookmarks" -> EntrySheet("Bookmarks", store.bookmarks(), "No bookmarks yet. Use the menu on any page.",
                        onOpen = { load(tab, it); sheet = null }, onRemove = { store.removeBookmark(it) })
                    "history" -> EntrySheet("History", store.history(), "Nothing yet. Private tabs are never saved here.",
                        onOpen = { load(tab, it); sheet = null }, onRemove = null, onClearAll = { store.clearHistory() })
                    "articles" -> ArticlesSheet(articles) { load(tab, it); sheet = null }
                    "downloads" -> DownloadsSheet(ctx, store)
                    "perms" -> PermsSheet(store)
                    "clear" -> ClearSheet(ctx, store, articles, tabs) { sheet = null }
                    "agent" -> PageAgentSheet(env, tab) { sheet = null }
                    "start" -> StartPage(store, onOpen = { load(tab, it); sheet = null }, onServices = { sheet = null; env.navigate("services") })
                }
            }
        }
    }
}

private fun displayUrl(u: String) = u.removePrefix("https://").removePrefix("http://").removePrefix("www.").trimEnd('/')

private fun externalLabel(uri: Uri): String = when (uri.scheme) {
    "tel" -> "Call ${uri.schemeSpecificPart} with your phone app."
    "mailto" -> "Write an email to ${uri.schemeSpecificPart}."
    "upi" -> "Open your UPI app. You check the amount and enter your PIN there; Sarah AI never pays."
    "intent" -> "Open the app this page links to."
    "whatsapp" -> "Open WhatsApp."
    else -> "Open ${uri.host ?: uri} in another app or browser."
}

@SuppressLint("SetJavaScriptEnabled")
private fun setup(
    wv: WebView,
    tab: BrowserTab,
    ownerUid: String,
    onPage: (String, String) -> Unit,
    onDownload: (String, String, String) -> Unit,
    onPermission: (String, String, (Boolean, Boolean) -> Unit) -> Unit,
    onExternal: (Uri) -> Unit,
    onFind: (Int, Int) -> Unit
) {
    val ctx = wv.context
    val store = BrowserStore(ctx, ownerUid)
    fun active() = tab.view === wv && BrowserSessions.isReadyFor(ownerUid)
    wv.settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = !tab.private
        databaseEnabled = !tab.private
        allowFileAccess = false
        allowContentAccess = false
        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        safeBrowsingEnabled = true
        setSupportZoom(true); builtInZoomControls = true; displayZoomControls = false
        loadWithOverviewMode = true; useWideViewPort = true
        setGeolocationEnabled(true)
        if (tab.private) cacheMode = WebSettings.LOAD_NO_CACHE
        userAgentString = userAgentString + " " + MOBILE_UA_MARK
    }
    if (tab.private) noFormData(wv.settings)
    CookieManager.getInstance().setAcceptThirdPartyCookies(wv, false)
    wv.webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
            if (!active()) return true
            val u = req.url
            if (WebUrlPolicy.isBrowserUrl(u.toString())) return false
            if (req.isForMainFrame && req.hasGesture() && BrowserIntents.forAppLink(u, ctx.packageName) != null) {
                onExternal(u)
            }
            return true
        }
        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            if (!active()) return
            tab.url = url; tab.secure = WebUrlPolicy.isHttpsUrl(url); tab.progress = 5
        }
        override fun onPageFinished(view: WebView, url: String) {
            if (!active()) return
            tab.url = url; tab.title = view.title.orEmpty(); tab.canBack = view.canGoBack(); tab.canForward = view.canGoForward()
            tab.progress = 100
            onPage(tab.title, url)
        }
        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: android.net.http.SslError) {
            handler.cancel() // never proceed past a certificate error
            Toast.makeText(ctx, "This site's security certificate is not valid, so it was not opened.", Toast.LENGTH_LONG).show()
        }
    }
    wv.webChromeClient = object : WebChromeClient() {
        override fun onProgressChanged(view: WebView, p: Int) { if (active()) { tab.progress = p; tab.canBack = view.canGoBack(); tab.canForward = view.canGoForward() } }
        override fun onReceivedTitle(view: WebView, title: String?) { if (active()) tab.title = title.orEmpty() }
        override fun onPermissionRequest(request: PermissionRequest) {
            val origin = request.origin.toString().trimEnd('/')
            if (!active() || !WebUrlPolicy.mayRequestPermission(origin, wv.url.orEmpty())) { request.deny(); return }
            val wanted = request.resources.filter { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }
            if (wanted.isEmpty()) { request.deny(); return }
            val kinds = wanted.map { if (it == PermissionRequest.RESOURCE_VIDEO_CAPTURE) "camera" else "microphone" }
            val appHas = wanted.all {
                val perm = if (it == PermissionRequest.RESOURCE_VIDEO_CAPTURE) Manifest.permission.CAMERA else Manifest.permission.RECORD_AUDIO
                ContextCompat.checkSelfPermission(ctx, perm) == PackageManager.PERMISSION_GRANTED
            }
            if (!appHas) { request.deny(); Toast.makeText(ctx, "Allow Sarah AI to use the ${kinds.joinToString(" and ")} in Android settings first.", Toast.LENGTH_LONG).show(); return }
            val saved = kinds.map { if (tab.private) null else store.sitePermission(origin, it) }
            when {
                saved.all { it == "allow" } -> request.grant(wanted.toTypedArray())
                saved.any { it == "block" } -> request.deny()
                else -> onPermission(origin, kinds.joinToString(" and ")) { ok, remember ->
                    val samePage = active() && WebUrlPolicy.mayRequestPermission(origin, wv.url.orEmpty())
                    if (remember && !tab.private && samePage) kinds.forEach { store.setSitePermission(origin, it, if (ok) "allow" else "block") }
                    if (ok && samePage) request.grant(wanted.toTypedArray()) else request.deny()
                }
            }
        }
        override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
            val o = origin.trimEnd('/')
            if (!active() || !WebUrlPolicy.mayRequestPermission(o, wv.url.orEmpty())) { callback.invoke(origin, false, false); return }
            val appHas = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            if (!appHas) { callback.invoke(origin, false, false); return }
            when (if (tab.private) null else store.sitePermission(o, "location")) {
                "allow" -> callback.invoke(origin, true, false)
                "block" -> callback.invoke(origin, false, false)
                else -> onPermission(o, "location") { ok, remember ->
                    val samePage = active() && WebUrlPolicy.mayRequestPermission(o, wv.url.orEmpty())
                    if (remember && !tab.private && samePage) store.setSitePermission(o, "location", if (ok) "allow" else "block")
                    callback.invoke(origin, ok && samePage, false)
                }
            }
        }
    }
    wv.setDownloadListener { url, _, disposition, mime, _ ->
        if (active()) onDownload(url, URLUtil.guessFileName(url, disposition, mime), mime ?: "application/octet-stream")
    }
    wv.setFindListener { cur, n, _ -> onFind(n, cur) }
    applyDesktop(wv, tab.desktop)
}

@Suppress("DEPRECATION")
private fun noFormData(s: WebSettings) { s.saveFormData = false }

private fun applyDesktop(wv: WebView, desktop: Boolean) {
    val base = WebSettings.getDefaultUserAgent(wv.context) + " " + MOBILE_UA_MARK
    wv.settings.userAgentString = if (desktop) DESKTOP_UA else base
    wv.settings.useWideViewPort = true
    wv.settings.loadWithOverviewMode = true
}

private fun startDownload(ctx: Context, store: BrowserStore, url: String, name: String, mime: String, private: Boolean) {
    if (!WebUrlPolicy.isWebUrl(url)) { Toast.makeText(ctx, "This file can't be downloaded from here", Toast.LENGTH_SHORT).show(); return }
    try {
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val req = DownloadManager.Request(Uri.parse(url))
            .setMimeType(mime)
            .setTitle(name)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalFilesDir(ctx, Environment.DIRECTORY_DOWNLOADS, name)
        if (!private) CookieManager.getInstance().getCookie(url)?.let { req.addRequestHeader("Cookie", it) }
        val id = dm.enqueue(req)
        if (!private) store.addDownload(BrowserStore.Download(id, name, url, System.currentTimeMillis()))
        Toast.makeText(ctx, "Downloading $name", Toast.LENGTH_SHORT).show()
    } catch (e: Exception) {
        Toast.makeText(ctx, "Download failed: ${e.message}", Toast.LENGTH_LONG).show()
    }
}

// ---------- Start page ----------

private val QUICK = listOf(
    "Google" to "google.com", "YouTube" to "m.youtube.com", "Gmail" to "mail.google.com", "Maps" to "maps.google.com",
    "WhatsApp Web" to "web.whatsapp.com", "Amazon" to "amazon.in", "Flipkart" to "flipkart.com", "Wikipedia" to "wikipedia.org"
)

@Composable
private fun StartPage(store: BrowserStore, onOpen: (String) -> Unit, onServices: () -> Unit) {
    val marks = remember { store.bookmarks().take(8) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Shortcuts", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Text("Google is your home page. Search or type a web address above.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text("Quick sites", style = MaterialTheme.typography.titleMedium)
        QUICK.chunked(2).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { (n, u) -> OutlinedButton(onClick = { onOpen(u) }, modifier = Modifier.weight(1f)) { Text(n, maxLines = 1) } }
            }
        }
        if (marks.isNotEmpty()) {
            Text("Bookmarks", style = MaterialTheme.typography.titleMedium)
            marks.forEach { b -> ListItem(headlineContent = { Text(b.title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                supportingContent = { Text(displayUrl(b.url), maxLines = 1) }, leadingContent = { Icon(Icons.Outlined.Bookmark, null) },
                modifier = Modifier.clickable { onOpen(b.url) }) }
        }
        FilledTonalButton(onClick = onServices, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.Apps, null); Spacer(Modifier.width(8.dp)); Text("All services (cabs, shopping, bills, travel…)") }
    }
}

// ---------- Sheets ----------

@Composable
private fun TabsSheet(tabs: List<BrowserTab>, active: Long, onPick: (BrowserTab) -> Unit, onClose: (BrowserTab) -> Unit, onNew: (Boolean) -> Unit) {
    Text("Tabs", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 8.dp)) {
        FilledTonalButton(onClick = { onNew(false) }) { Text("New tab") }
        OutlinedButton(onClick = { onNew(true) }) { Text("New private tab") }
    }
    LazyColumn {
        items(tabs.toList(), key = { it.id }) { t ->
            ListItem(
                headlineContent = { Text(t.title.ifBlank { if (t.url.isBlank()) "Start" else displayUrl(t.url) }, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    fontWeight = if (t.id == active) FontWeight.Bold else FontWeight.Normal) },
                supportingContent = { Text((if (t.private) "Private · " else "") + displayUrl(t.url), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                leadingContent = { Icon(if (t.private) Icons.Outlined.VisibilityOff else Icons.Outlined.Tab, null) },
                trailingContent = { IconButton(onClick = { onClose(t) }) { Icon(Icons.Outlined.Close, "Close tab") } },
                modifier = Modifier.clickable { onPick(t) }
            )
        }
    }
}

@Composable
private fun EntrySheet(title: String, entries0: List<BrowserStore.Entry>, empty: String, onOpen: (String) -> Unit, onRemove: ((String) -> Unit)?, onClearAll: (() -> Unit)? = null) {
    var entries by remember { mutableStateOf(entries0) }
    var q by remember { mutableStateOf("") }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
        if (onClearAll != null && entries.isNotEmpty()) TextButton(onClick = { onClearAll(); entries = emptyList() }) { Text("Clear all") }
    }
    OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth(), singleLine = true, placeholder = { Text("Search $title".lowercase().replaceFirstChar { it.uppercase() }) })
    val shown = entries.filter { q.isBlank() || it.title.contains(q, true) || it.url.contains(q, true) }
    if (shown.isEmpty()) Text(empty, modifier = Modifier.padding(vertical = 16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
    LazyColumn {
        items(shown, key = { it.url + it.at }) { e ->
            ListItem(
                headlineContent = { Text(e.title.ifBlank { e.url }, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                supportingContent = { Text(displayUrl(e.url), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                trailingContent = if (onRemove != null) ({ IconButton(onClick = { onRemove(e.url); entries = entries.filterNot { it.url == e.url } }) { Icon(Icons.Outlined.Delete, "Remove") } }) else null,
                modifier = Modifier.clickable { onOpen(e.url) }
            )
        }
    }
}

@Composable
private fun DownloadsSheet(ctx: Context, store: BrowserStore) {
    var list by remember { mutableStateOf(store.downloads()) }
    val dm = remember { ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text("Downloads", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
        if (list.isNotEmpty()) TextButton(onClick = { store.clearDownloads(); list = emptyList() }) { Text("Clear list") }
    }
    if (list.isEmpty()) Text("Files you download appear here.", modifier = Modifier.padding(vertical = 16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
    LazyColumn {
        items(list, key = { it.id }) { d ->
            val status = remember(d.id) { downloadStatus(dm, d.id) }
            ListItem(
                headlineContent = { Text(d.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                supportingContent = { Text(status + " · " + BrowserStore.origin(d.url).removePrefix("https://")) },
                leadingContent = { Icon(Icons.Outlined.InsertDriveFile, null) },
                modifier = Modifier.clickable {
                    val uri = runCatching { dm.getUriForDownloadedFile(d.id) }.getOrNull()
                    if (uri == null) Toast.makeText(ctx, "Not downloaded yet", Toast.LENGTH_SHORT).show()
                    else try {
                        ctx.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, dm.getMimeTypeForDownloadedFile(d.id)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
                    } catch (e: ActivityNotFoundException) { Toast.makeText(ctx, "No app can open this file", Toast.LENGTH_SHORT).show() }
                }
            )
        }
    }
}

private fun downloadStatus(dm: DownloadManager, id: Long): String = runCatching {
    dm.query(DownloadManager.Query().setFilterById(id)).use { c ->
        if (!c.moveToFirst()) "Removed" else when (c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))) {
            DownloadManager.STATUS_SUCCESSFUL -> "Done"; DownloadManager.STATUS_FAILED -> "Failed"
            DownloadManager.STATUS_PAUSED -> "Paused"; DownloadManager.STATUS_PENDING -> "Waiting"; else -> "Downloading"
        }
    }
}.getOrDefault("Unknown")

@Composable
private fun PermsSheet(store: BrowserStore) {
    var list by remember { mutableStateOf(store.sitePermissions()) }
    Text("Site permissions", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
    Text("Sites ask before using your camera, microphone or location. Choices you saved are listed here.", color = MaterialTheme.colorScheme.onSurfaceVariant)
    if (list.isEmpty()) Text("No saved choices.", modifier = Modifier.padding(vertical = 16.dp))
    LazyColumn {
        items(list, key = { it.first + it.second }) { (o, k, v) ->
            ListItem(headlineContent = { Text(o.removePrefix("https://")) }, supportingContent = { Text("$k: ${if (v == "allow") "Allowed" else "Blocked"}") },
                trailingContent = { TextButton(onClick = { store.setSitePermission(o, k, null); list = store.sitePermissions() }) { Text("Reset") } })
        }
    }
}

@Composable
private fun ClearSheet(ctx: Context, store: BrowserStore, articles: ArticleStore, tabs: List<BrowserTab>, done: () -> Unit) {
    var history by remember { mutableStateOf(true) }
    var cookies by remember { mutableStateOf(false) }
    var cache by remember { mutableStateOf(true) }
    var perms by remember { mutableStateOf(false) }
    var saved by remember { mutableStateOf(false) }
    Text("Clear browsing data", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
    @Composable fun row(label: String, sub: String, v: Boolean, set: (Boolean) -> Unit) =
        ListItem(headlineContent = { Text(label) }, supportingContent = { Text(sub) }, trailingContent = { Checkbox(v, set) }, modifier = Modifier.clickable { set(!v) })
    row("History", "Pages you visited", history) { history = it }
    row("Cache", "Saved copies of pages and images", cache) { cache = it }
    row("Cookies and site data", "Signs you out of sites in this browser", cookies) { cookies = it }
    row("Site permissions", "Camera, microphone and location choices", perms) { perms = it }
    row("Saved articles", "The pages you kept to read later", saved) { saved = it }
    Button(onClick = {
        if (history) { store.clearHistory(); tabs.forEach { it.view?.clearHistory() } }
        if (cache) tabs.firstOrNull { it.view != null }?.view?.clearCache(true)
        if (cookies) { CookieManager.getInstance().removeAllCookies(null); WebStorage.getInstance().deleteAllData() }
        if (perms) { store.clearSitePermissions(); GeolocationPermissions.getInstance().clearAll() }
        val all = !saved || articles.clear()
        Toast.makeText(ctx, if (all) "Cleared" else "The saved articles could not all be removed. Try again.", Toast.LENGTH_SHORT).show()
        done()
    }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) { Text("Clear") }
}

// ---------- Assistant on the page (browser agent) ----------

private data class PageField(val ref: String, val label: String, val type: String, val value: String)

private const val READ_JS = "(function(){var t=(document.body&&document.body.innerText)||'';return JSON.stringify({u:location.href,t:t.slice(0,6000)});})()"

/** Lists fillable fields, skipping hidden, password and payment fields. Gives each one a data-fh ref. */
private const val FIELDS_JS = """(function(){var out=[];var els=document.querySelectorAll('input,textarea,select');var n=0;
for(var i=0;i<els.length&&out.length<40;i++){var e=els[i];var ty=(e.type||e.tagName).toLowerCase();
if(['hidden','password','submit','button','file','image','reset','checkbox','radio'].indexOf(ty)>=0)continue;
if(e.offsetParent===null)continue;var lab='';if(e.id){var l=document.querySelector('label[for="'+e.id+'"]');if(l)lab=l.innerText;}
if(!lab)lab=e.getAttribute('aria-label')||e.placeholder||e.name||e.id||ty;var r='f'+(n++);e.setAttribute('data-fh',r);
out.push({r:r,l:lab.trim().slice(0,60),t:ty,a:(e.autocomplete||'')});}return JSON.stringify(out);})()"""

@Composable
private fun PageAgentSheet(env: AppEnv, tab: BrowserTab, close: () -> Unit) {
    val ctx = LocalContext.current
    var text by remember(env.uid) { mutableStateOf<String?>(null) }
    var fields by remember(env.uid) { mutableStateOf<List<PageField>?>(null) }
    var stop by remember(env.uid) { mutableStateOf<String?>(null) }
    val mode = remember(env.uid) { AgentStore.mode(ctx, env.uid) }
    Text("Assistant on this page", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
    Text("Mode: ${mode.label}. The assistant reads this page only when you tap Read, never reads or fills passwords, codes or card details, and never taps Submit, Pay, Book or Send.",
        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 8.dp)) {
        FilledTonalButton(onClick = {
            tab.view?.evaluateJavascript(READ_JS) { raw ->
                val s = runCatching { org.json.JSONObject(org.json.JSONTokener(raw).nextValue() as String) }.getOrNull()
                val body = s?.optString("t").orEmpty()
                text = body
                stop = AgentLogic.handOver(s?.optString("u").orEmpty(), body)
            }
        }) { Text("Read this page") }
        OutlinedButton(onClick = {
            tab.view?.evaluateJavascript(FIELDS_JS) { raw ->
                val arr = runCatching { JSONArray(org.json.JSONTokener(raw).nextValue() as String) }.getOrNull()
                fields = arr?.let { a -> (0 until a.length()).map { a.getJSONObject(it) }
                    .filterNot { AgentLogic.isSecretField(it.optString("l") + " " + it.optString("a"), it.optString("t")) }
                    .map { PageField(it.optString("r"), it.optString("l"), it.optString("t"), "") } } ?: emptyList()
            }
        }) { Text("Fill a form") }
    }
    stop?.let { Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) { Text(it, Modifier.padding(12.dp)) } }
    val body = text
    if (body != null) {
        Column(Modifier.heightIn(max = 260.dp).verticalScroll(rememberScrollState())) {
            Text(if (body.isBlank()) "This page has no readable text." else summarise(body), style = MaterialTheme.typography.bodyMedium)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TextButton(onClick = {
                val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                cm.setPrimaryClip(android.content.ClipData.newPlainText("Page", body.take(4000)))
                Toast.makeText(ctx, "Copied. Paste it into the AI chat to ask about it.", Toast.LENGTH_LONG).show()
            }) { Text("Copy for AI chat") }
            TextButton(onClick = { close(); env.navigate("assistant") }) { Text("Open AI chat") }
        }
    }
    val fs = fields
    if (fs != null) {
        if (fs.isEmpty()) Text("No fields here that the assistant may fill.", modifier = Modifier.padding(vertical = 8.dp))
        else {
            val values = remember(env.uid, fs) { mutableStateMapOf<String, String>() }
            val profile = remember(env.uid) { AgentStore.profile(ctx, env.uid) }
            Text("Type or pick values. Nothing is filled until you tap Approve and fill.", style = MaterialTheme.typography.bodySmall)
            LazyColumn(Modifier.heightIn(max = 300.dp)) {
                items(fs, key = { it.ref }) { f ->
                    val guess = guessFromProfile(f.label, profile)
                    OutlinedTextField(values[f.ref] ?: "", { values[f.ref] = it }, Modifier.fillMaxWidth().padding(vertical = 2.dp), label = { Text(f.label) }, singleLine = f.type != "textarea",
                        trailingIcon = if (guess != null && values[f.ref].isNullOrBlank()) ({ TextButton(onClick = { values[f.ref] = guess }) { Text("Use profile") } }) else null)
                }
            }
            Button(onClick = {
                val chosen = values.filterValues { it.isNotBlank() }
                if (chosen.isEmpty()) return@Button
                val js = buildString {
                    append("(function(){var n=0;")
                    chosen.forEach { (r, v) ->
                        append("var e=document.querySelector('[data-fh=\"$r\"]');if(e&&e.type!=='password'){var p=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value');if(p&&p.set)p.set.call(e,${org.json.JSONObject.quote(v)});else e.value=${org.json.JSONObject.quote(v)};")
                        append("e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));n++;}")
                    }
                    append("return n;})()")
                }
                tab.view?.evaluateJavascript(js) { n ->
                    AgentStore.upsert(ctx, AgentLogic.Task("t" + System.currentTimeMillis(), "Filled a form on ${BrowserStore.origin(tab.url).removePrefix("https://")}", "browser",
                        listOf(AgentLogic.Step(AgentLogic.StepKind.FILL_FORM, "Filled $n field(s) you approved", state = AgentLogic.StepState.DONE),
                            AgentLogic.Step(AgentLogic.StepKind.CONFIRM_RESULT, "You check the page and submit it yourself", state = AgentLogic.StepState.DONE)),
                        AgentLogic.TaskState.DONE, System.currentTimeMillis(), System.currentTimeMillis(), "Filled $n field(s). Not submitted."), env.uid)
                    Toast.makeText(ctx, "Filled $n field(s). Check them and submit on the page yourself.", Toast.LENGTH_LONG).show()
                    close()
                }
            }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) { Text("Approve and fill") }
        }
    }
}

private fun guessFromProfile(label: String, p: Map<String, String>): String? {
    val l = label.lowercase()
    val key = when {
        "email" in l -> "email"; "phone" in l || "mobile" in l -> "phone"
        "first name" in l -> null; "name" in l -> "name"; "city" in l || "location" in l -> "location"
        "headline" in l || "title" in l -> "headline"; "skill" in l -> "skills"; "linkedin" in l || "website" in l || "portfolio" in l -> "links"
        "notice" in l -> "notice"; else -> null
    } ?: return if ("first name" in l) p["name"]?.substringBefore(' ') else null
    return p[key]?.takeIf { it.isNotBlank() }
}

/** A short, honest digest without AI: the first lines and the page's length. The AI chat can go deeper. */
private fun summarise(t: String): String {
    val lines = t.lines().map { it.trim() }.filter { it.length > 2 }
    val words = t.split(Regex("\\s+")).size
    return "About $words words.\n\n" + lines.take(25).joinToString("\n")
}

