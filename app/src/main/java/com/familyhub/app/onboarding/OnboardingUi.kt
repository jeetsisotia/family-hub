package com.familyhub.app.onboarding

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.familyhub.app.BuildConfig
import org.json.JSONObject

/** Reads assets/whats-new.json once. A broken file shows nothing rather than crashing the app. */
object WhatsNewContent {
    @Volatile private var cached: WhatsNew.Content? = null
    fun get(ctx: Context): WhatsNew.Content = cached ?: runCatching {
        val o = JSONObject(ctx.assets.open("whats-new.json").bufferedReader().use { it.readText() })
        val tour = o.optJSONArray("tour")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) }.map {
            WhatsNew.TourPage(it.optString("id"), it.optString("emoji"), it.optString("title"), it.optString("text")) } }.orEmpty()
        val rel = o.optJSONArray("releases")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) }.map { r ->
            val items = r.optJSONArray("items")?.let { ia -> (0 until ia.length()).map { ia.getJSONObject(it) }
                .map { WhatsNew.Item(it.optString("emoji"), it.optString("text")) } }.orEmpty()
            WhatsNew.Release(r.optInt("id"), r.optInt("build"), r.optBoolean("web"), r.optString("date"), r.optString("title"), items) } }.orEmpty()
        WhatsNew.Content(tour, rel)
    }.getOrDefault(WhatsNew.Content(emptyList(), emptyList())).also { cached = it }
}

/** Per account on this phone: whether the tour was seen and the last update notes shown. */
private object OnboardingPrefs {
    private fun p(ctx: Context, uid: String) = ctx.applicationContext.getSharedPreferences(
        "sarah_onboarding_" + com.familyhub.app.ui.chat.ChatCacheNamespace.folder(uid, "onboarding", "v1"), Context.MODE_PRIVATE)
    fun tourSeen(ctx: Context, uid: String) = p(ctx, uid).getBoolean("tour", false)
    fun lastRelease(ctx: Context, uid: String) = p(ctx, uid).getInt("release", 0)
    fun markSeen(ctx: Context, uid: String, release: Int) = p(ctx, uid).edit().putBoolean("tour", true).putInt("release", release).apply()
}

/** "Take the tour again" from the App version section. */
object OnboardingState { var replayTour by mutableStateOf(false) }

private val currentBuild: Int get() = BuildConfig.VERSION_CODE

/** Shows the tour to someone new, or the update notes after an update, once per account on this phone. */
@Composable
fun OnboardingHost(uid: String) {
    if (uid.isBlank()) return
    val ctx = LocalContext.current
    val content = remember { WhatsNewContent.get(ctx) }
    var show by remember(uid) {
        mutableStateOf(WhatsNew.decide(content, OnboardingPrefs.tourSeen(ctx, uid), OnboardingPrefs.lastRelease(ctx, uid), currentBuild))
    }
    if (OnboardingState.replayTour) show = WhatsNew.Show.Tour
    fun done() { OnboardingState.replayTour = false; OnboardingPrefs.markSeen(ctx, uid, WhatsNew.seenUpTo(content, currentBuild)); show = WhatsNew.Show.Nothing }
    when (val s = show) {
        WhatsNew.Show.Tour -> TourDialog(content.tour, ::done)
        is WhatsNew.Show.News -> WhatsNewDialog(s.releases, ::done)
        else -> {}
    }
}

@Composable
private fun TourDialog(pages: List<WhatsNew.TourPage>, onDone: () -> Unit) {
    var i by remember { mutableIntStateOf(0) }
    val page = pages.getOrNull(i) ?: return onDone()
    Dialog(onDismissRequest = onDone, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh, tonalElevation = 6.dp, modifier = Modifier.fillMaxWidth(0.92f)) {
            Column(Modifier.padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("${i + 1} of ${pages.size}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Box(Modifier.size(88.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
                    Text(page.emoji, fontSize = 44.sp)
                }
                Text(page.title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                Text(page.text, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.semantics { contentDescription = "Page ${i + 1} of ${pages.size}" }) {
                    pages.indices.forEach { k -> Box(Modifier.size(if (k == i) 10.dp else 8.dp).clip(CircleShape)
                        .background(if (k == i) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant)) }
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    if (i < pages.lastIndex) TextButton(onClick = onDone) { Text("Skip") }
                    else if (i > 0) TextButton(onClick = { i-- }) { Text("Back") }
                    Spacer(Modifier.weight(1f))
                    Button(onClick = { if (i < pages.lastIndex) i++ else onDone() }) { Text(if (i < pages.lastIndex) "Next" else "Start using SARAH") }
                }
            }
        }
    }
}

@Composable
private fun WhatsNewDialog(releases: List<WhatsNew.Release>, onDone: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDone,
        title = { Text("What's new in SARAH AI") },
        text = { Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) { releases.forEach { ReleaseNotes(it) } } },
        confirmButton = { Button(onClick = onDone) { Text("Got it") } }
    )
}

/** One release's notes. With [collapseAfter], a long list shows its first items and a "Show all" button. */
@Composable
fun ReleaseNotes(r: WhatsNew.Release, collapseAfter: Int? = null) {
    var all by remember(r.build) { mutableStateOf(false) }
    val shown = if (collapseAfter == null || all) r.items else r.items.take(collapseAfter)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(r.title, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleSmall)
        shown.forEach { item ->
            Row(verticalAlignment = Alignment.Top) {
                Text(item.emoji, modifier = Modifier.width(28.dp))
                Text(item.text, style = MaterialTheme.typography.bodyMedium)
            }
        }
        if (collapseAfter != null && r.items.size > collapseAfter)
            TextButton(onClick = { all = !all }) { Text(if (all) "Show fewer" else "Show all ${r.items.size} changes") }
    }
}

/** For You → App version: what this version added, earlier updates, and the tour again. */
@Composable
fun VersionWhatsNew() {
    val ctx = LocalContext.current
    val list = remember { WhatsNew.inThisVersion(WhatsNewContent.get(ctx).releases, currentBuild) }
    var showAll by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // The tour stays in reach however long a release's notes are; long lists start collapsed.
        OutlinedButton(onClick = { OnboardingState.replayTour = true }) { Text("Take the app tour again") }
        list.firstOrNull()?.let { Text("New in this version", fontWeight = FontWeight.Bold); ReleaseNotes(it, collapseAfter = 5) }
        if (list.size > 1) {
            TextButton(onClick = { showAll = !showAll }) { Text(if (showAll) "Hide earlier updates" else "Earlier updates (${list.size - 1})") }
            if (showAll) list.drop(1).forEach { ReleaseNotes(it, collapseAfter = 5) }
        }
    }
}
