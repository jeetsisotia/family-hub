package com.familyhub.app.ui.health

import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.Macros
import com.familyhub.app.health.StepTracker
import com.familyhub.app.ui.common.asciiDigits
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** Protein, carbs and fat of today's own [meals], beside targets the person set. A meal that does not say a value is counted as unknown, never as zero. */
@Composable
internal fun MacrosCard(meals: List<Rec>, canEdit: Boolean, onFields: suspend (Rec, Map<String, Any?>) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var targets by remember { mutableStateOf(StepTracker.macroGoals(context)) }
    var open by remember { mutableStateOf(false) }
    var setting by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<Rec?>(null) }
    var saving by remember { mutableStateOf(false) }
    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Protein, carbs and fat today", fontWeight = FontWeight.SemiBold)
            if (meals.isEmpty()) Text("No meal noted today.", style = MaterialTheme.typography.bodyMedium)
            else Macros.totals(meals.map { Macros.read(it) }, targets).forEach { Text(it.text(), style = MaterialTheme.typography.bodyMedium) }
            if (open) meals.forEach { m ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(m.str("title"), style = MaterialTheme.typography.bodyMedium)
                        Text(Macros.read(m).text().ifEmpty { "Not known" }, style = MaterialTheme.typography.bodySmall)
                    }
                    if (canEdit) TextButton(onClick = { editing = m }, modifier = Modifier.semantics { contentDescription = "Values of ${m.str("title")}" }) { Text("Values") }
                }
            }
            Row {
                if (meals.isNotEmpty()) TextButton(onClick = { open = !open }) { Text(if (open) "Hide the meals" else "Show the meals") }
                TextButton(onClick = { setting = true }) { Text("My targets") }
            }
            Text("Only what you typed or what a barcode gave. Nothing is estimated.", style = MaterialTheme.typography.bodySmall)
        }
    }
    if (setting) ValuesDialog("My targets for a day", targets.map { it?.toString().orEmpty() }, whole = true, busy = false,
        note = "Your own numbers, kept on this phone. SARAH does not suggest any. Leave one empty for no target.", onClose = { setting = false }) { v ->
        StepTracker.setMacroGoals(context, v.map { it?.toInt() }); targets = StepTracker.macroGoals(context); setting = false
    }
    editing?.let { m ->
        ValuesDialog(m.str("title"), Macros.read(m).list.map { v -> v?.let { Macros.grams(it).removeSuffix(" g") }.orEmpty() }, whole = false, busy = saving,
            note = "For the whole amount you ate, for example from the packet. Leave empty what you do not know.", onClose = { if (!saving) editing = null }) { v ->
            saving = true
            scope.launch {
                try { onFields(m, Macros(v[0], v[1], v[2]).fields()); editing = null }
                catch (e: CancellationException) { throw e }
                catch (e: Exception) { Toast.makeText(context, "Not saved: " + (e.message ?: "check the internet"), Toast.LENGTH_LONG).show() }
                finally { saving = false }
            }
        }
    }
}

@Composable
private fun ValuesDialog(title: String, start: List<String>, whole: Boolean, busy: Boolean, note: String, onClose: () -> Unit, onSave: (List<Double?>) -> Unit) {
    val typed = remember { mutableStateListOf<String>().apply { addAll(start) } }
    val read = typed.map { Macros.typed(it) }
    fun wrong(i: Int) = typed[i].isNotBlank() && read[i] == null
    GlassDialog(onDismissRequest = onClose, title = { Text(title) }, text = {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("Protein (g)", "Carbs (g)", "Fat (g)").forEachIndexed { i, name ->
                GlassInputField(typed[i], { s -> typed[i] = s.asciiDigits().filter { it.isDigit() || (!whole && it in ".,") }.take(6) }, label = { Text(name) }, singleLine = true, isError = wrong(i),
                    keyboardOptions = KeyboardOptions(keyboardType = if (whole) KeyboardType.Number else KeyboardType.Decimal), modifier = Modifier.fillMaxWidth())
            }
            if (typed.indices.any(::wrong)) Text("Write numbers up to ${Macros.MAX}.", color = MaterialTheme.colorScheme.error)
            Text(note, style = MaterialTheme.typography.bodySmall)
        }
    }, confirmButton = { TextButton(onClick = { onSave(read) }, enabled = !busy && typed.indices.none(::wrong)) { Text("Save") } },
        dismissButton = { TextButton(onClick = onClose) { Text("Cancel") } })
}
