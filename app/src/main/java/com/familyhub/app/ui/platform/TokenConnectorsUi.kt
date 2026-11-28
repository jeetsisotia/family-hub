package com.familyhub.app.ui.platform

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.connectors.TokenConnectors
import com.familyhub.app.core.platform.AuditLog
import com.familyhub.app.core.theme.GlassCard
import kotlinx.coroutines.launch

/** A free token connector: paste a token made in that app, check it, then see and search your items here. */
@Composable
fun TokenConnectorCard(d: TokenConnectors.Def) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var on by remember { mutableStateOf(TokenConnectors.connected(ctx, d.id)) }
    var token by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var msg by remember { mutableStateOf("") }
    var items by remember { mutableStateOf<List<TokenConnectors.Item>?>(null) }
    var newTask by remember { mutableStateOf("") }
    var confirmTask by remember { mutableStateOf(false) }
    fun load() { busy = true; scope.launch { items = runCatching { TokenConnectors.items(ctx, d.id) }.onFailure { msg = it.message.orEmpty() }.getOrNull(); busy = false } }
    GlassCard { Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(d.name + if (on) " · connected" else "", fontWeight = FontWeight.Bold)
        Text(d.can + ". Free, with a personal token kept encrypted on this phone and never shown to the AI.", style = MaterialTheme.typography.bodySmall)
        if (!on) {
            Text(d.howTo, style = MaterialTheme.typography.bodySmall)
            TextButton(onClick = { runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(d.tokenUrl)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } }) { Text("Open ${d.name} to make a token") }
            OutlinedTextField(token, { token = it }, Modifier.fillMaxWidth(), singleLine = true, label = { Text(if (d.twoPart) "key:token" else "Token") },
                visualTransformation = PasswordVisualTransformation())
            Button(enabled = token.isNotBlank() && !busy, onClick = {
                busy = true; msg = ""
                scope.launch {
                    try { val who = TokenConnectors.connect(ctx, d.id, token); on = true; token = ""; msg = "Connected as $who"
                        AuditLog.add(ctx, d.name, "Connected", "Token checked by ${d.name}"); load() }
                    catch (e: Exception) { msg = e.message ?: "Could not connect" }
                    busy = false
                }
            }) { Text("Connect") }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { load() }, enabled = !busy) { Text(if (items == null) "Show my items" else "Refresh") }
                TextButton(onClick = { TokenConnectors.disconnect(ctx, d.id); on = false; items = null; AuditLog.add(ctx, d.name, "Disconnected", "Token removed from this phone") }) { Text("Disconnect") }
            }
            if (d.id == "todoist") Row {
                OutlinedTextField(newTask, { newTask = it }, Modifier.weight(1f), singleLine = true, label = { Text("New Todoist task (\"call mom tomorrow 6pm\")") })
                TextButton(enabled = newTask.isNotBlank(), onClick = { confirmTask = true }) { Text("Add") }
            }
        }
        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        if (msg.isNotBlank()) Text(msg, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
        items?.let { l ->
            if (l.isEmpty()) Text("Nothing open right now.", style = MaterialTheme.typography.bodySmall)
            l.take(10).forEach { i -> Column(Modifier.fillMaxWidth().clickable { if (i.url.startsWith("https://")) runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(i.url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } }.padding(vertical = 4.dp)) {
                Text(i.title, style = MaterialTheme.typography.bodyMedium); Text(i.detail, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            } }
        }
    } }
    if (confirmTask) AlertDialog(onDismissRequest = { confirmTask = false }, title = { Text("Add to Todoist?") },
        text = { Text("\"${newTask.trim()}\" will be added to your Todoist Inbox.") },
        confirmButton = { TextButton(onClick = {
            confirmTask = false; busy = true
            scope.launch {
                try { TokenConnectors.addTodoist(ctx, newTask.trim()); AuditLog.add(ctx, "Todoist", "Added: ${newTask.trim()}", "Todoist confirmed it")
                    Toast.makeText(ctx, "Added to Todoist", Toast.LENGTH_SHORT).show(); newTask = ""; load() }
                catch (e: Exception) { msg = e.message ?: "Failed" }
                busy = false
            }
        }) { Text("Yes, add it") } }, dismissButton = { TextButton(onClick = { confirmTask = false }) { Text("Cancel") } })
}
