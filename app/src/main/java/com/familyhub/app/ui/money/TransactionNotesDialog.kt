package com.familyhub.app.ui.money

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.data.remote.RecordRepository.TransactionNotes
import com.familyhub.app.money.Ledger
import com.familyhub.app.ui.AppEnv
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
internal fun TransactionNotesDialog(env: AppEnv, entry: Rec, onDismiss: () -> Unit) {
    val context = rememberCoroutineScope()
    val entryKey = Ledger.scopedKey(entry)
    var original by remember(env.uid, env.familyId, entryKey) { mutableStateOf<TransactionNotes?>(null) }
    var remark by remember(env.uid, env.familyId, entryKey) { mutableStateOf("") }
    var notes by remember(env.uid, env.familyId, entryKey) { mutableStateOf("") }
    var tags by remember(env.uid, env.familyId, entryKey) { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var retry by remember { mutableIntStateOf(0) }
    LaunchedEffect(env.uid, env.familyId, entryKey, retry) {
        error = ""
        try {
            val saved = env.repo.loadTransactionNotes(env.familyId, env.uid, entry)
            remark = saved.remark
            notes = saved.notes
            tags = saved.tags.joinToString(", ")
            original = saved
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            error = failure.message ?: "Could not load your private notes."
        }
    }
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text("Private transaction notes") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Only you can read these notes and tags, including on a shared transaction.",
                    style = MaterialTheme.typography.bodySmall)
                val ready = original != null && !busy
                OutlinedTextField(remark, { remark = it }, label = { Text("Remark") }, singleLine = true,
                    enabled = ready, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(notes, { notes = it }, label = { Text("Notes") }, minLines = 3, maxLines = 6,
                    enabled = ready, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(tags, { tags = it }, label = { Text("Tags, separated by commas") },
                    enabled = ready, modifier = Modifier.fillMaxWidth())
                if (error.isNotEmpty()) {
                    Text(error, color = MaterialTheme.colorScheme.error)
                    if (original == null) TextButton(onClick = { retry++ }) { Text("Retry") }
                }
            }
        },
        confirmButton = {
            TextButton(enabled = original != null && !busy, onClick = {
                val saved = original ?: return@TextButton
                busy = true
                error = ""
                context.launch {
                    try {
                        env.repo.saveTransactionNotes(env.familyId, env.uid, entry, saved.revision, remark, notes, tags)
                        onDismiss()
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (failure: Exception) {
                        error = failure.message ?: "Could not save your private notes."
                    } finally {
                        busy = false
                    }
                }
            }) { Text("Save notes") }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !busy) { Text("Cancel") } }
    )
}

@Composable
internal fun ManageTransactionTagDialog(env: AppEnv, entries: List<Rec>, previous: String?, onDismiss: () -> Unit, onSaved: (Int) -> Unit) {
    var label by remember(previous) { mutableStateOf(previous.orEmpty()) }
    var busy by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("") }
    val ready = entries.size in 1..100 && entries.map(Ledger::isPersonal).distinct().size == 1
    val scope = rememberCoroutineScope()
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text(if (previous == null) "Add a private tag" else "Rename or merge private tag") },
        text = {
            Column {
                Text(if (ready) "This changes your private tags on " + entries.size + " transactions."
                    else "Choose up to 100 transactions in one space.")
                if (previous != null) Text("Enter an existing tag name to merge them.")
                OutlinedTextField(label, { label = it }, label = { Text("Tag") }, singleLine = true,
                    enabled = ready && !busy, modifier = Modifier.fillMaxWidth())
                if (status.isNotEmpty()) Text(status, color = MaterialTheme.colorScheme.error)
            }
        },
        confirmButton = {
            TextButton(enabled = ready && !busy && label.isNotBlank(), onClick = {
                busy = true
                status = ""
                scope.launch {
                    try {
                        val count = env.repo.updateTransactionTags(env.familyId, env.uid, entries, previous, label)
                        onSaved(count)
                        onDismiss()
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (failure: Exception) {
                        status = failure.message ?: "Could not update the tags."
                    } finally {
                        busy = false
                    }
                }
            }) { Text("Save tag") }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !busy) { Text("Cancel") } }
    )
}
