package com.familyhub.app.ui.health

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.connectors.FreeData
import com.familyhub.app.health.FoodBarcode
import com.familyhub.app.ui.common.asciiDigits
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private val MEALS = listOf("Breakfast", "Lunch", "Dinner", "Snack")

/** Keeps the product found when the phone is turned. An empty list stands for "none". */
private val productSaver = listSaver<FoodBarcode.Product?, Any?>(
    save = { p -> if (p == null) emptyList() else listOf(p.code, p.name, p.brand, p.kcal100, p.serving, p.oddEnergy) },
    restore = { l -> if (l.size < 6) null else FoodBarcode.Product(l[0] as String, l[1] as String, l[2] as String, l[3] as? Double, l[4] as String, l[5] as Boolean) }
)

/**
 * Adds a packaged food to the food diary from its barcode. Nothing is looked up until the person scans or types a number,
 * and nothing is saved until they have seen the product, said how much they ate and tapped Add.
 * [onAdd] gets the title, meal, calories (null if unknown) and notes.
 */
@Composable
fun FoodBarcodeButton(onAdd: (title: String, meal: String, kcal: Int?, notes: String) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    OutlinedButton(onClick = { open = true }, modifier = Modifier.fillMaxWidth()) { Text("Add from a barcode") }
    if (open) FoodBarcodeDialog({ open = false }) { t, m, k, n -> open = false; onAdd(t, m, k, n) }
}

@Composable
private fun FoodBarcodeDialog(onClose: () -> Unit, onAdd: (String, String, Int?, String) -> Unit) {
    val context = LocalContext.current
    val links = LocalUriHandler.current
    val scope = rememberCoroutineScope()
    var typed by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by rememberSaveable { mutableStateOf<String?>(null) }
    var product by rememberSaveable(stateSaver = productSaver) { mutableStateOf<FoodBarcode.Product?>(null) }
    var amount by rememberSaveable { mutableStateOf("") }
    var kcalTyped by rememberSaveable { mutableStateOf("") }
    var meal by rememberSaveable { mutableStateOf("Snack") }

    fun lookUp(raw: String) {
        if (busy) return
        val code = FoodBarcode.code(raw)
        if (code == null) { message = "That is not a complete barcode number. Check the digits under the bars."; return }
        busy = true; message = null
        scope.launch {
            try {
                val p = FreeData.food(code)
                if (p == null) message = "Open Food Facts does not know this barcode. You can add the food by hand with the + button."
                product = p; amount = ""; kcalTyped = ""
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { message = "Could not reach Open Food Facts. Check the internet connection and try again, or add the food by hand." }
            finally { busy = false }
        }
    }

    fun scan() {
        message = null
        val none = "The scanner is not available on this phone. Type the number under the bars."
        try {
            val options = GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_EAN_13, Barcode.FORMAT_EAN_8, Barcode.FORMAT_UPC_A).build()
            GmsBarcodeScanning.getClient(context, options).startScan()
                .addOnSuccessListener { b -> typed = b.rawValue.orEmpty(); lookUp(typed) }
                .addOnFailureListener { message = none }
        } catch (e: Exception) { message = none }
    }

    val p = product
    val eaten = FoodBarcode.amount(amount)
    val per100 = p?.kcal100
    val worked = if (per100 != null && eaten != null) FoodBarcode.kcal(per100, eaten) else null
    // What the person typed wins over the sum.
    val kcal = if (kcalTyped.isBlank()) worked else kcalTyped.trim().toIntOrNull()?.takeIf { it in 0..20000 }

    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(if (p == null) "Add from a barcode" else p.title) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (p == null) {
                    Text("Only the barcode number is sent to Open Food Facts, a free public database. Like any website it also sees your internet address.", style = MaterialTheme.typography.bodySmall)
                    OutlinedButton(onClick = { scan() }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("Scan with the camera") }
                    OutlinedTextField(typed, { typed = it.asciiDigits().take(20) }, label = { Text("Barcode number") }, singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.fillMaxWidth())
                    if (busy) Text("Looking it up…")
                } else {
                    Text(per100?.let { "${it.toInt()} kcal in 100 g or ml" } ?: if (p.oddEnergy) "The database's calorie value cannot be right, so it is not used." else "No calories in the database.")
                    if (p.serving.isNotBlank()) Text("Serving on record: ${p.serving}", style = MaterialTheme.typography.bodySmall)
                    OutlinedTextField(amount, { amount = it.asciiDigits().take(8); kcalTyped = "" }, label = { Text("How much you ate (g or ml)") }, singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(kcalTyped.ifBlank { worked?.toString().orEmpty() }, { kcalTyped = it.asciiDigits().take(5) }, label = { Text("Calories (kcal, optional)") }, singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.fillMaxWidth())
                    Column { MEALS.chunked(2).forEach { row -> androidx.compose.foundation.layout.Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { row.forEach { m -> FilterChip(selected = meal == m, onClick = { meal = m }, label = { Text(m) }) } } } }
                    if (amount.isNotBlank() && eaten == null) Text("Enter the amount as a number, up to 5000.", color = MaterialTheme.colorScheme.error)
                    Text("Volunteers enter this data. Check it against the packet.", style = MaterialTheme.typography.bodySmall)
                    TextButton(onClick = { try { links.openUri(FreeData.foodPage(p.code)) } catch (_: Exception) { } }) { Text("Data from Open Food Facts") }
                }
                message?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            if (p == null) TextButton(onClick = { lookUp(typed) }, enabled = !busy && typed.isNotBlank()) { Text("Look up") }
            // An amount or calories that cannot be read are not silently left out.
            else TextButton(enabled = (amount.isBlank() || eaten != null) && (kcalTyped.isBlank() || kcal != null), onClick = {
                val how = eaten?.let { (if (it % 1.0 == 0.0) it.toInt().toString() else it.toString()) + " g or ml. " }.orEmpty()
                onAdd(p.title, meal, kcal, how + "Barcode ${p.code}, data from Open Food Facts.")
            }) { Text("Add to diary") }
        },
        dismissButton = { TextButton(onClick = { if (p != null) { product = null; message = null } else onClose() }) { Text(if (p != null) "Another" else "Cancel") } }
    )
}
