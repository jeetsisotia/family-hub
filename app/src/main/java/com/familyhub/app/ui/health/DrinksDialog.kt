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
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.health.Drinks
import com.familyhub.app.health.DrinksStore
import com.familyhub.app.ui.common.ChoiceChips
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.UUID

/** The drinks from [first] to [last], kept up to date while shown; null until they were read. */
@Composable
internal fun rememberDrinks(uid: String, first: LocalDate, last: LocalDate): Map<LocalDate, List<Drinks.Drink>>? {
    var read by remember(uid, first, last) { mutableStateOf<Map<LocalDate, List<Drinks.Drink>>?>(null) }
    DisposableEffect(uid, first, last) {
        val watch = if (uid.isBlank()) null else DrinksStore.watch(uid, first, last) { if (it != null) read = it }
        onDispose { watch?.remove() }
    }
    return read
}

/** Today's drinks other than water, in one line under the water, with the page to add some. */
@Composable
internal fun DrinksLine(uid: String, today: LocalDate, zone: ZoneId) {
    var open by remember(uid) { mutableStateOf(false) }
    val drinks = rememberDrinks(uid, today, today)?.get(today).orEmpty()
    if (drinks.isNotEmpty()) Text(Drinks.day(drinks), style = MaterialTheme.typography.bodySmall)
    TextButton(onClick = { open = true }, contentPadding = PaddingValues(0.dp)) { Text("Other drinks") }
    if (open) DrinksDialog(uid, today, zone) { open = false }
}

@Composable
private fun DrinksDialog(uid: String, today: LocalDate, zone: ZoneId, onClose: () -> Unit) {
    val context = LocalContext.current
    val first = today.minusDays(Drinks.DAYS - 1L)
    val all = rememberDrinks(uid, first, today)
    var kind by remember { mutableStateOf("") }
    var own by remember { mutableStateOf("") }
    var amount by remember { mutableStateOf("") }
    val name = own.ifBlank { kind }; val ml = amount.trim().toIntOrNull()
    val clock = remember { DateTimeFormatter.ofPattern("HH:mm") }
    fun refused() = Toast.makeText(context, "Not saved. Please try again.", Toast.LENGTH_LONG).show()
    GlassDialog(onDismissRequest = onClose, title = { Text("Other drinks") }, text = {
        Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            ChoiceChips(Drinks.KINDS.map { it.first }, kind, { k -> kind = k; own = ""; Drinks.KINDS.firstOrNull { it.first == k }?.let { amount = it.second.toString() } })
            GlassInputField(own, { own = it.take(30) }, label = { Text("Or another drink") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            GlassInputField(amount, { amount = it.filter(Char::isDigit).take(4) }, label = { Text("Amount in ml") }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.fillMaxWidth())
            Button(onClick = {
                DrinksStore.add(uid, today, Drinks.Drink(UUID.randomUUID().toString(), Drinks.clean(name), ml!!, System.currentTimeMillis()), ::refused)
                kind = ""; own = ""; amount = ""
            }, enabled = Drinks.problem(name, ml) == null, modifier = Modifier.fillMaxWidth()) { Text("Add drink") }
            Text("Today", fontWeight = FontWeight.SemiBold)
            val now = all?.get(today).orEmpty()
            if (all == null) Text("Reading your notes…") else if (now.isEmpty()) Text("Nothing noted yet.", style = MaterialTheme.typography.bodyMedium)
            now.forEach { d -> Row(verticalAlignment = Alignment.CenterVertically) {
                Text("${Instant.ofEpochMilli(d.at).atZone(zone).format(clock)} ${d.kind}, ${Drinks.amount(d.ml)}", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                TextButton(onClick = { DrinksStore.remove(uid, today, d.id, ::refused) }, modifier = Modifier.semantics { contentDescription = "Remove ${d.kind}, ${Drinks.amount(d.ml)}" }) { Text("Remove") }
            } }
            val lines = remember(all) { Drinks.history(all.orEmpty().values.toList()) }
            if (lines.isNotEmpty()) { Text("Last ${Drinks.DAYS} days, with today", fontWeight = FontWeight.SemiBold); lines.forEach { Text(it, style = MaterialTheme.typography.bodyMedium) } }
            Text("Only you can see this. These drinks do not count towards your goal of glasses of water.", style = MaterialTheme.typography.bodySmall)
        }
    }, confirmButton = { TextButton(onClick = onClose) { Text("Close") } })
}
