package com.familyhub.app.ui.modules

import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.family.TickList
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** The tick list of one entry: how far it is, and the page to tick, add and remove. [onChange] changes one line of the field [key]; null = may only look. */
@Composable
internal fun TickListLine(name: String, title: String, list: String, key: String, onChange: (suspend (String, TickList.Change) -> Unit)?) {
    val count = TickList.count(list)
    if (count.isEmpty() && onChange == null) return
    var open by remember { mutableStateOf(false) }
    TextButton(onClick = { open = true }, contentPadding = PaddingValues(0.dp)) { Text(if (count.isEmpty()) "Add $name" else "${name.replaceFirstChar { it.uppercase() }}: $count") }
    if (!open) return
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var typed by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    fun change(c: TickList.Change) {
        if (busy || onChange == null) return
        busy = true
        scope.launch {
            try { onChange(key, c); if (c is TickList.Add) typed = "" }
            catch (e: CancellationException) { throw e }
            catch (e: IllegalStateException) { Toast.makeText(context, e.message, Toast.LENGTH_LONG).show() }
            catch (_: Exception) { Toast.makeText(context, "Not saved. A list shared with the family needs the internet.", Toast.LENGTH_LONG).show() }
            finally { busy = false }
        }
    }
    fun add() { if (TickList.clean(typed).isNotEmpty()) change(TickList.Add(typed)) }
    GlassDialog(onDismissRequest = { open = false }, title = { Text(title) }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(if (count.isEmpty()) "Nothing on this list yet." else "$count done", style = MaterialTheme.typography.bodyMedium)
            LazyColumn(Modifier.heightIn(max = 340.dp)) {
                items(TickList.items(list), key = { it.line }) { i ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Row(Modifier.weight(1f).heightIn(min = 48.dp).toggleable(value = i.done, enabled = onChange != null && !busy, role = Role.Checkbox) { change(TickList.Tick(i, it)) },
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Checkbox(checked = i.done, onCheckedChange = null)
                            Text(i.text, textDecoration = if (i.done) TextDecoration.LineThrough else null)
                        }
                        if (onChange != null) IconButton(onClick = { change(TickList.Remove(i)) }, enabled = !busy) { Icon(Icons.Outlined.Close, contentDescription = "Remove ${i.text}") }
                    }
                }
            }
            if (onChange != null) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GlassInputField(typed, { typed = it.take(TickList.MAX_TEXT) }, label = { Text("Add to the list") }, singleLine = true, modifier = Modifier.weight(1f),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { add() }))
                TextButton(onClick = { add() }, enabled = !busy && TickList.clean(typed).isNotEmpty()) { Text("Add") }
            }
        }
    }, confirmButton = { TextButton(onClick = { open = false }) { Text("Close") } })
}
