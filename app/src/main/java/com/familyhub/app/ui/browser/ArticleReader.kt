package com.familyhub.app.ui.browser

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.familyhub.app.core.security.WebUrlPolicy
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.json.JSONTokener

/**
 * Collects headings and paragraphs of the page's main part. Menus, forms, hidden text and what was typed are left out, and the
 * page itself is not changed. Nothing of the page can run here: only plain text comes back.
 */
const val ARTICLE_JS = """(function(){var best=null,most=0;var c=document.querySelectorAll('article,main,[role=main]');
function len(e){var n=0,p=e.querySelectorAll('p');for(var i=0;i<p.length;i++)n+=(p[i].innerText||'').length;return n;}
for(var i=0;i<c.length&&i<50;i++){var n=len(c[i]);if(n>most){most=n;best=c[i];}}
if(!best||most<200)best=document.body;if(!best)return JSON.stringify({u:location.href,t:'',p:[]});
var out=[],total=0,els=best.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,pre');
for(var j=0;j<els.length&&out.length<3000&&total<400000;j++){var e=els[j];
if(e.closest('nav,aside,footer,form,button,dialog,[role=navigation],[aria-hidden=true],[contenteditable=true]'))continue;
if(e.offsetParent===null)continue;if(e.querySelector('p,li,blockquote'))continue;
var t=(e.innerText||'').trim();if(!t)continue;total+=t.length;out.push([e.tagName.toLowerCase(),t]);}
var o=document.querySelector('meta[property="og:title"]');
return JSON.stringify({u:location.href,t:(o&&o.content)||document.title||'',p:out});})()"""

/** The answer of [ARTICLE_JS], or null when the page has hardly any text to read. */
fun articleFrom(raw: String?, now: Long): Articles.Article? = runCatching {
    val o = JSONObject(JSONTokener(raw).nextValue() as String)
    val url = o.optString("u")
    if (!WebUrlPolicy.isWebUrl(url)) return null
    val p = o.getJSONArray("p")
    Articles.make(url, o.optString("t"), (0 until p.length()).map { val a = p.getJSONArray(it); a.getString(0) to a.getString(1) }, now)
}.getOrNull()

/** One article, as plain text in the phone's own text size. [onSave] is null when it is already kept or may not be (a private tab). */
@Composable
fun ArticleReader(a: Articles.Article, saved: Boolean, onSave: (() -> Unit)?, onRead: ((Boolean) -> Unit)?, onRemove: (() -> Unit)?, onOpenPage: (() -> Unit)?, onClose: () -> Unit) {
    var removing by remember { mutableStateOf(false) }
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        // The theme's ordinary surface is see-through; a page to read needs the solid page colour.
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            Column(Modifier.fillMaxSize().safeDrawingPadding()) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp)) {
                    TextButton(onClick = onClose) { Text("Close") }
                    Spacer(Modifier.weight(1f))
                    if (onSave != null) TextButton(onClick = onSave) { Text("Save for later") }
                    if (onRead != null) TextButton(onClick = { onRead(!a.head.read) }) { Text(if (a.head.read) "Mark as unread" else "Mark as read") }
                }
                SelectionContainer(Modifier.weight(1f)) {
                    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 120.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        item {
                            Text(a.head.title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                            Text("${WebUrlPolicy.host(a.head.url)} · about ${Articles.minutes(a)} min" + if (saved) " · kept on this phone" else "",
                                style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 4.dp))
                            // Not at the lower edge: on some Android versions a full-screen window is shorter than its content is told.
                            if (onOpenPage != null || onRemove != null) Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                                if (onOpenPage != null) TextButton(onClick = onOpenPage, contentPadding = PaddingValues(0.dp)) { Text("Open the page") }
                                if (onRemove != null) TextButton(onClick = { if (removing) onRemove() else removing = true }, contentPadding = PaddingValues(0.dp)) { Text(if (removing) "Tap again to remove it" else "Remove") }
                            }
                        }
                        items(a.parts) { p ->
                            if (p.heading) Text(p.text, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                            else Text(p.text, style = MaterialTheme.typography.bodyLarge, lineHeight = 1.6.em)
                        }
                        item { Text("Text only. Pictures, tables and videos are on the page itself.", style = MaterialTheme.typography.bodySmall) }
                    }
                }
            }
        }
    }
}

/** Saved articles; an opened one needs no connection. */
@Composable
fun ArticlesSheet(store: ArticleStore, onOpenPage: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var all by remember { mutableStateOf<List<Articles.Head>?>(null) }
    var typed by remember { mutableStateOf("") }
    var open by remember { mutableStateOf<Articles.Article?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(store) { all = withContext(Dispatchers.IO) { store.list() } }
    /** Every change is read back from the phone, so the list shows what is really there. */
    fun change(failed: String, block: () -> Boolean) {
        scope.launch {
            val (ok, now) = withContext(Dispatchers.IO) { block() to store.list() }
            all = now; problem = if (ok) null else failed
        }
    }

    Text("Saved articles", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
    Text("Kept on this phone only. You can read them without internet.", style = MaterialTheme.typography.bodySmall)
    problem?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    val list = all
    if (list == null) return
    if (list.isEmpty()) { Text("Nothing yet. Open a page and choose Save to read later in the menu.", modifier = Modifier.padding(vertical = 16.dp)); return }
    if (list.size > 5) OutlinedTextField(typed, { typed = it.take(60) }, Modifier.fillMaxWidth(), singleLine = true, placeholder = { Text("Search saved articles") })
    val shown = Articles.search(list, typed)
    if (shown.isEmpty()) Text("Nothing found.", modifier = Modifier.padding(vertical = 16.dp))
    LazyColumn {
        items(shown, key = { it.url }) { h ->
            ListItem(
                headlineContent = { Text(h.title, maxLines = 2, overflow = TextOverflow.Ellipsis, fontWeight = if (h.read) FontWeight.Normal else FontWeight.SemiBold) },
                supportingContent = { Text(WebUrlPolicy.host(h.url) + if (h.read) " · read" else "", maxLines = 1) },
                modifier = Modifier.clickable {
                    scope.launch {
                        val a = withContext(Dispatchers.IO) { store.open(h.url) }
                        if (a == null) problem = "This article could not be opened." else { problem = null; open = a }
                    }
                }
            )
        }
    }
    open?.let { a ->
        ArticleReader(a, saved = true, onSave = null,
            onRead = { read -> val b = a.copy(head = a.head.copy(read = read)); open = null; change("This could not be changed on the phone.") { store.save(b) } },
            onRemove = { open = null; change("This could not be removed.") { store.remove(a.head.url) } },
            onOpenPage = { open = null; onOpenPage(a.head.url) }, onClose = { open = null })
    }
}
