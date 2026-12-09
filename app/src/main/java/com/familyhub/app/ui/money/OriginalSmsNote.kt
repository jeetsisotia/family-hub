package com.familyhub.app.ui.money

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.PersistableBundle
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.money.SmsOriginals
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@Composable
internal fun OriginalSmsNote(uid: String, familyId: String, personal: Boolean, source: String) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var expanded by remember(uid, familyId, personal, source) { mutableStateOf(false) }
    var confirm by remember(uid, familyId, personal, source) { mutableStateOf(false) }
    var available by remember(uid, familyId, personal, source) { mutableStateOf(false) }
    var note by remember(uid, familyId, personal, source) { mutableStateOf<SmsOriginals.Original?>(null) }
    var message by remember(uid, familyId, personal, source) { mutableStateOf("") }

    LaunchedEffect(uid, familyId, personal, source, expanded) {
        note = null
        available = false
        if (expanded) {
            val lease = AiSession.leaseFor(uid)
            if (lease != null) note = withContext(Dispatchers.IO) { SmsOriginals.load(context, lease, familyId, personal, source) }
                ?.takeIf { AiSession.leaseFor(uid) == lease }
            available = true
        }
    }
    TextButton(onClick = { expanded = !expanded; message = "" }) {
        Text(if (expanded) "Hide original SMS" else "Original SMS")
    }
    if (!expanded || !available) return
    val original = note
    if (original == null) {
        Text(message.ifBlank { "No original message is stored for this account on this phone." }, style = MaterialTheme.typography.bodySmall)
        return
    }
    val dateText = remember(original) {
        val zone = runCatching { ZoneId.of(original.importZone) }.getOrDefault(ZoneId.systemDefault())
        val formatted = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM).withZone(zone)
        listOf(formatted.format(Instant.ofEpochMilli(original.receivedAt)), formatted.format(Instant.ofEpochMilli(original.importedAt)), zone.id)
    }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("From ${original.sender}", style = MaterialTheme.typography.labelMedium)
        Text("Received ${dateText[0]} · Imported ${dateText[1]} · ${dateText[2]}", style = MaterialTheme.typography.labelSmall)
        Text(original.body, style = MaterialTheme.typography.bodySmall)
        Row {
            TextButton(onClick = {
                if (AiSession.leaseFor(uid) != null) {
                    val clip = ClipData.newPlainText("Original bank SMS", original.body)
                    clip.description.extras = PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) }
                    (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(clip)
                }
            }) { Text("Copy SMS") }
            TextButton(onClick = { confirm = true }) { Text("Delete local copy") }
        }
        if (message.isNotBlank()) Text(message, style = MaterialTheme.typography.labelSmall)
    }
    if (confirm) GlassDialog(
        onDismissRequest = { confirm = false },
        title = { Text("Delete the local SMS copy?") },
        text = { Text("The transaction and the phone's Messages inbox will stay as they are.") },
        confirmButton = {
            TextButton(onClick = {
                confirm = false
                val lease = AiSession.leaseFor(uid) ?: return@TextButton
                scope.launch {
                    val removed = withContext(Dispatchers.IO) { SmsOriginals.remove(context, lease, familyId, personal, source) }
                    if (AiSession.leaseFor(uid) != lease) return@launch
                    if (removed) note = null
                    message = if (removed) "Local SMS copy deleted." else "Could not delete the local copy."
                }
            }) { Text("Delete copy") }
        },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } }
    )
}
