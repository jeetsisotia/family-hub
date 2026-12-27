package com.familyhub.app.ui.settings

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.BugReport
import androidx.compose.material.icons.outlined.CloudDone
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Share
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.familyhub.app.BuildConfig
import com.familyhub.app.core.CrashLog
import com.familyhub.app.core.theme.GroupedRow
import com.familyhub.app.core.theme.GroupedSection
import com.familyhub.app.data.remote.SyncStatus
import com.familyhub.app.notify.NotificationDiagnostics
import com.familyhub.app.storage.AppHealth
import com.familyhub.app.storage.StorageHealth
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/** One place that says whether the app is healthy on this phone. It reads and explains; it never deletes or repairs anything. */
@Composable
fun AppHealthScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val sync by SyncStatus.flow.collectAsState()
    var refresh by remember { mutableIntStateOf(0) }
    var server by remember(env.uid) { mutableStateOf(AppHealth.CheckAttempt()) }
    val requested = server
    // Resetting or changing account cancels this effect. Generation checking also prevents an old
    // completion from publishing after a reset or newer request.
    LaunchedEffect(env.uid, requested.generation) {
        if (requested.status != AppHealth.ServerCheck.RUNNING) return@LaunchedEffect
        val result = try {
            // Refusal is also a server answer: this is not evidence that all writes were accepted.
            val answered = withTimeoutOrNull(15_000L) { FirebaseFirestore.getInstance().waitForPendingWrites().await(); true }
            if (answered == true) AppHealth.ServerCheck.ALL_SENT else AppHealth.ServerCheck.STILL_WAITING
        } catch (_: CancellationException) {
            // Firestore may cancel its task on an auth change. A still-active effect must finish
            // as failed, not stay "Checking"; a cancelled effect must never publish anything.
            currentCoroutineContext().ensureActive()
            AppHealth.ServerCheck.FAILED
        } catch (_: Exception) {
            AppHealth.ServerCheck.FAILED
        }
        server = server.finish(requested.generation, result)
    }
    val storage by produceState<List<AppHealth.Line>>(emptyList(), refresh) {
        value = withContext(Dispatchers.IO) {
            listOf(
                // Some phones refuse the file-store question; StatFs asks the same thing the way Android documents it.
                AppHealth.space(StorageHealth.readVolume(ctx.filesDir.toPath()).takeIf { it.available }
                    ?: runCatching { android.os.StatFs(ctx.filesDir.path).let { StorageHealth.volume(it.totalBytes, it.availableBytes) } }.getOrDefault(StorageHealth.volume(0, 0))),
                AppHealth.cache(StorageHealth.readCache(ctx.cacheDir.toPath()))
            )
        }
    }
    val crash by produceState<String?>(null, refresh) { value = withContext(Dispatchers.IO) { CrashLog.read(ctx) } }
    val alerts = remember(refresh) { runCatching { NotificationDiagnostics.read(ctx) }.getOrNull() }
    // Coming back from the phone's settings shows what was changed there.
    androidx.lifecycle.compose.LifecycleResumeEffect(Unit) { refresh++; onPauseOrDispose { } }
    val syncLine = AppHealth.sync(sync.online, sync.pending, server.status)
    val crashLine = AppHealth.crash(crash)
    val alertLine = AppHealth.alerts(alerts?.notices?.map { it.text }, alerts?.turnedOff?.map { it.label }.orEmpty())
    val lines = listOf(syncLine) + storage + alertLine + crashLine
    val version = "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
    val phone = "${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE}"
    fun tile(l: AppHealth.Line) = when (l.level) { AppHealth.Level.OK -> 6; AppHealth.Level.CHECK -> 1; AppHealth.Level.UNKNOWN -> 3 }
    fun open(i: Intent) { runCatching { ctx.startActivity(i) } }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("App health", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 100.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            item {
                GroupedSection(title = "On this phone", footer = "This page only checks and explains. It never deletes anything.") {
                    GroupedRow(if (storage.isEmpty()) "Checking…" else AppHealth.headline(lines), icon = Icons.Outlined.Info, tile = 5)
                    GroupedRow(syncLine.title, note = syncLine.note, icon = Icons.Outlined.CloudDone, tile = tile(syncLine)) {
                        server = server.start(SyncStatus.flow.value.online)
                    }
                    storage.forEach { l -> GroupedRow(l.title, note = l.note, icon = Icons.Outlined.Folder, tile = tile(l)) }
                    GroupedRow(alertLine.title, note = alertLine.note, icon = Icons.Outlined.Notifications, tile = tile(alertLine)) {
                        // Straight to the setting that needs attention: a switched-off category first, then the first notice.
                        open(alerts?.turnedOff?.firstOrNull()?.let { NotificationDiagnostics.channelSettingsIntent(ctx, it.channelId) }
                            ?: alerts?.notices?.firstOrNull()?.intent ?: NotificationDiagnostics.appSettingsIntent(ctx))
                    }
                    GroupedRow(crashLine.title, note = crashLine.note, icon = Icons.Outlined.BugReport, tile = tile(crashLine), divider = false)
                }
            }
            item {
                GroupedSection(title = "Help", footer = "The summary holds the app version, the phone model and the lines above. It leaves out names, records and crash details.") {
                    GroupedRow("Check again", icon = Icons.Outlined.Refresh, tile = 4) { server = server.reset(); refresh++ }
                    GroupedRow("Phone settings for this app", icon = Icons.Outlined.Settings, tile = 3) {
                        open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", ctx.packageName, null)))
                    }
                    GroupedRow("Share a summary", icon = Icons.Outlined.Share, tile = 5) {
                        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, AppHealth.report(version, phone, lines))
                        open(Intent.createChooser(send, "Share summary"))
                    }
                    GroupedRow("App version", value = version, icon = Icons.Outlined.Info, tile = 2, divider = false)
                }
            }
        }
    }
}
