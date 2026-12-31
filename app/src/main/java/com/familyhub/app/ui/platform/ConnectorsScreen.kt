package com.familyhub.app.ui.platform

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.ai.GoogleLinks
import com.familyhub.app.core.connectors.ConnectorRegistry
import com.familyhub.app.core.connectors.GoogleWrite
import com.familyhub.app.core.connectors.MicrosoftLink
import com.familyhub.app.core.platform.AuditLog
import com.familyhub.app.core.platform.EmergencyStop
import com.familyhub.app.core.platform.PermissionEngine
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.launch
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private tailrec fun Context.activity(): Activity? = when (this) { is Activity -> this; is ContextWrapper -> baseContext.activity(); else -> null }

private sealed class Pending {
    data class Event(val title: String, val start: Long, val end: Long, val details: String) : Pending()
    data class Upload(val file: File, val mime: String) : Pending()
}

/** App Hub → Connected apps: what each connection can do, connecting, and the writes you confirm one by one. */
@Composable
fun ConnectorsScreen(env: AppEnv) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val ms by MicrosoftLink.state.collectAsState()
    var clientId by remember { mutableStateOf(MicrosoftLink.clientId(ctx)) }
    var msList by remember { mutableStateOf<Pair<String, List<String>>?>(null) }
    var confirm by remember { mutableStateOf<Pending?>(null) }
    var busy by remember { mutableStateOf("") }
    var afterConsent by remember { mutableStateOf<Triple<GoogleWrite.Kind, AiSession.Lease, suspend (AiSession.Lease, String) -> Unit>?>(null) }
    val consent = rememberLauncherForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { res ->
        val a = afterConsent; afterConsent = null
        if (a != null) {
            val t = GoogleWrite.tokenFromConsent(ctx, a.first, res.data, a.second)
            if (t == null) { busy = ""; Toast.makeText(ctx, "Google access was not given.", Toast.LENGTH_SHORT).show() } else scope.launch { a.third(a.second, t) }
        }
    }
    val df = remember { SimpleDateFormat("EEE d MMM, h:mm a", Locale.getDefault()) }

    fun withGoogle(kind: GoogleWrite.Kind, run: suspend (AiSession.Lease, String) -> Unit) {
        val act = ctx.activity() ?: return
        val lease = runCatching { AiSession.lease() }.getOrNull()?.takeIf { it.uid == env.uid } ?: return
        busy = kind.label
        scope.launch {
            try {
                when (val a = GoogleWrite.authorize(act, kind, lease)) {
                    is GoogleLinks.Auth.Token -> run(lease, a.token)
                    is GoogleLinks.Auth.NeedsConsent -> {
                        val pi = a.result.pendingIntent
                        if (pi == null) { busy = ""; Toast.makeText(ctx, "Google could not ask for access.", Toast.LENGTH_SHORT).show() }
                        else { afterConsent = Triple(kind, lease, run); consent.launch(IntentSenderRequest.Builder(pi.intentSender).build()) }
                    }
                }
            } catch (e: Exception) { busy = ""; Toast.makeText(ctx, "Google access failed: ${e.message?.take(80)}", Toast.LENGTH_LONG).show() }
        }
    }

    fun doPending(p: Pending) {
        if (!com.familyhub.app.core.platform.Plugins.enabled(ctx, "google_write")) { Toast.makeText(ctx, "Google (add events, save files) is turned off in Optional features.", Toast.LENGTH_LONG).show(); return }
        val d = PermissionEngine.decide(actorFor(env), familySpace(env), null, PermissionEngine.Op.SHARE, EmergencyStop.on.value)
        if (!d.allowed) { Toast.makeText(ctx, d.reason, Toast.LENGTH_LONG).show(); return }
        if (d.approver == PermissionEngine.Approver.GUARDIAN) {
            askGuardian(ctx, env, when (p) { is Pending.Event -> "Add \"${p.title}\" to Google Calendar"; is Pending.Upload -> "Save ${p.file.name} to Google Drive" }, "", "connector", emptyMap()); return
        }
        when (p) {
            is Pending.Event -> withGoogle(GoogleWrite.Kind.CALENDAR_EVENTS) { lease, t ->
                try { GoogleWrite.addEvent(lease, t, p.title, p.start, p.end, p.details); AuditLog.add(ctx, "Google Calendar", "Added \"${p.title}\"", "Google confirmed it")
                    Toast.makeText(ctx, "Added to Google Calendar", Toast.LENGTH_SHORT).show() }
                catch (e: Exception) { if (AiSession.uid != env.uid) return@withGoogle; AuditLog.add(ctx, "Google Calendar", p.title, "Failed: ${e.message?.take(80)}"); Toast.makeText(ctx, e.message, Toast.LENGTH_LONG).show() }
                busy = ""
            }
            is Pending.Upload -> withGoogle(GoogleWrite.Kind.DRIVE_FILE) { lease, t ->
                try { val n = GoogleWrite.saveFile(lease, t, p.file, p.mime); AuditLog.add(ctx, "Google Drive", "Saved $n", "Google confirmed it")
                    Toast.makeText(ctx, "Saved to Google Drive", Toast.LENGTH_SHORT).show() }
                catch (e: Exception) { if (AiSession.uid != env.uid) return@withGoogle; AuditLog.add(ctx, "Google Drive", p.file.name, "Failed: ${e.message?.take(80)}"); Toast.makeText(ctx, e.message, Toast.LENGTH_LONG).show() }
                busy = ""
            }
        }
    }

    val now = System.currentTimeMillis()
    val events = env.data["events"].orEmpty().filter { !it.bool("isDeleted") && (it.lng("startTimeMillis") ?: 0L) >= now - 86_400_000L }
        .sortedBy { it.lng("startTimeMillis") }.take(10)
    val files = remember {
        (listOf(File(ctx.filesDir, "tools")) + listOfNotNull(ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)))
            .flatMap { d -> d.walkTopDown().filter { it.isFile && !it.path.contains("/pages/") }.toList() }.sortedByDescending { it.lastModified() }.take(10)
    }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Connected apps", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item { Text("Each app is connected only when you use it, with the smallest permission, on its own sign-in page. Reading and writing are asked for separately, and every write waits for your confirmation.",
                style = MaterialTheme.typography.bodySmall) }
            if (busy.isNotBlank()) item { LinearProgressIndicator(Modifier.fillMaxWidth()); Text("Working with $busy…") }
            items(ConnectorRegistry.all(ctx), key = { it.id }) { c ->
                GlassCard { Column(Modifier.padding(14.dp)) {
                    Text(c.name, fontWeight = FontWeight.SemiBold)
                    Text(c.can, style = MaterialTheme.typography.bodySmall)
                    Text("Permission: " + c.scope + " · " + c.status, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                } }
            }
            item { Text("Free apps you connect with a token", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
            items(com.familyhub.app.core.connectors.TokenConnectors.ALL, key = { "tok_" + it.id }) { d -> TokenConnectorCard(d) }
            item { Text("Add to Google Calendar", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
            if (events.isEmpty()) item { Text("No upcoming FamilyHub events.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            items(events, key = { "e" + it.str("id") }) { e ->
                val s = e.lng("startTimeMillis") ?: now
                ListItem(headlineContent = { Text(e.str("title")) }, supportingContent = { Text(df.format(Date(s))) },
                    trailingContent = { TextButton(onClick = { confirm = Pending.Event(e.str("title"), s, e.lng("endTimeMillis")?.takeIf { it > s } ?: (s + 3_600_000L), e.str("description").ifBlank { e.str("notes") }) }) { Text("Add") } })
            }
            item { Text("Save to Google Drive", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
            if (files.isEmpty()) item { Text("No SARAH AI files yet (scans, voice notes, downloads).", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            items(files, key = { "f" + it.path }) { f ->
                val mime = when (f.extension.lowercase()) { "pdf" -> "application/pdf"; "m4a" -> "audio/mp4"; "jpg", "jpeg" -> "image/jpeg"; "png" -> "image/png"; else -> "application/octet-stream" }
                ListItem(headlineContent = { Text(f.name) }, supportingContent = { Text("${f.length() / 1024} KB") },
                    trailingContent = { TextButton(onClick = { confirm = Pending.Upload(f, mime) }) { Text("Save") } })
            }
            item {
                GlassCard { Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Microsoft 365", fontWeight = FontWeight.Bold)
                    Text("Register a free app in Microsoft Entra (portal.azure.com → App registrations): supported accounts \"any organisation and personal accounts\", platform \"Mobile and desktop applications\", redirect URI ${MicrosoftLink.REDIRECT}, and the delegated permissions Mail.Read, Calendars.Read and Files.Read. Paste its Application (client) ID below. No secret is needed or stored.",
                        style = MaterialTheme.typography.bodySmall)
                    OutlinedTextField(clientId, { clientId = it }, Modifier.fillMaxWidth(), label = { Text("Application (client) ID") }, singleLine = true)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(enabled = clientId.isNotBlank() && !EmergencyStop.on.collectAsState().value && com.familyhub.app.core.platform.Plugins.enabled(ctx, "microsoft365"), onClick = {
                            MicrosoftLink.setClientId(ctx, clientId)
                            MicrosoftLink.signInUrl(ctx)?.let { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(it)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                        }) { Text(if (ms is MicrosoftLink.State.On) "Reconnect" else "Connect") }
                        if (ms is MicrosoftLink.State.On) OutlinedButton(onClick = { MicrosoftLink.signOut(); msList = null }) { Text("Disconnect") }
                    }
                    Text(when (val s = ms) { is MicrosoftLink.State.On -> "Connected as ${s.who} (until the app closes)"; is MicrosoftLink.State.Waiting -> "Waiting for Microsoft sign-in…"
                        is MicrosoftLink.State.Failed -> "Not connected: ${s.why}"; else -> "Not connected" }, style = MaterialTheme.typography.bodySmall)
                    if (ms is MicrosoftLink.State.On) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("Mail" to suspend { MicrosoftLink.recentMail() }, "Calendar" to suspend { MicrosoftLink.nextEvents() }, "OneDrive" to suspend { MicrosoftLink.recentFiles() }).forEach { (n, f) ->
                            OutlinedButton(onClick = { scope.launch { msList = n to try { f().ifEmpty { listOf("Nothing found.") } } catch (e: Exception) { listOf(e.message ?: "Failed") } } }) { Text(n) }
                        }
                    }
                    msList?.let { (n, l) -> Text(n, fontWeight = FontWeight.SemiBold); l.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall) } }
                } }
            }
        }
    }

    confirm?.let { p ->
        AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text(when (p) { is Pending.Event -> "Add to Google Calendar?"; is Pending.Upload -> "Save to Google Drive?" }) },
            text = { Text(when (p) { is Pending.Event -> "\"${p.title}\" on ${df.format(Date(p.start))} will be added to your own primary Google Calendar."
                is Pending.Upload -> "${p.file.name} (${p.file.length() / 1024} KB) will be uploaded to your own Google Drive." }) },
            confirmButton = { TextButton(onClick = { confirm = null; doPending(p) }) { Text("Yes, do it") } },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("Cancel") } }
        )
    }
}
