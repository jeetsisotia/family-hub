package com.familyhub.app.ui.money

import com.familyhub.app.core.theme.GlassFilterChip
import com.familyhub.app.core.theme.GlassInputField
import android.net.Uri
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.UploadFile
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.ColumnMap
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.StatementImport
import com.familyhub.app.money.StatementParser
import com.familyhub.app.money.StatementRow
import com.familyhub.app.money.TxnParser
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ChoiceChips
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.common.plural
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val NONE = "—"

/**
 * Imports a bank or card statement, or an Axio / Walnut export, saved as CSV or Excel.
 * The file is read on the phone; columns can be changed before anything is saved; lines already in
 * Finance (typed in, or from SMS and email) are marked and left unticked.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun StatementImportScreen(env: AppEnv) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val items = env.data["items"].orEmpty()
    val targets = remember(items) { items.filter { (it.str("type") == "account" || it.str("type") == "card") && it["isDeleted"] != true } }
    var fileName by remember { mutableStateOf("") }
    var table by remember { mutableStateOf<List<List<String>>>(emptyList()) }
    var header by remember { mutableStateOf(0) }
    var map by remember { mutableStateOf(ColumnMap()) }
    var dayFirst by remember { mutableStateOf(true) }
    var target by remember { mutableStateOf<Rec?>(null) }
    var visibility by remember { mutableStateOf("Only me") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val selected = remember { mutableStateMapOf<Int, Boolean>() }

    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        busy = true
        error = null
        scope.launch {
            try {
                val (name, t) = withContext(Dispatchers.IO) {
                    val n = context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                        if (c.moveToFirst()) c.getString(0) else null
                    }.orEmpty()
                    val parsed = context.contentResolver.openInputStream(uri)?.use { StatementParser.readTable(it, n) }.orEmpty()
                    n to parsed
                }
                if (t.isEmpty()) throw StatementParser.UnsupportedFile("No rows found in this file.")
                val h = StatementParser.headerRow(t)
                val m = StatementParser.guess(t[h])
                fileName = name
                table = t
                header = h
                map = m
                dayFirst = StatementParser.looksDayFirst(t.drop(h + 1).take(300).map { it.getOrNull(m.date).orEmpty() })
                selected.clear()
                target = null
            } catch (e: StatementParser.UnsupportedFile) {
                error = e.message
            } catch (e: Exception) {
                error = "Could not read this file: ${e.message}"
            }
            busy = false
        }
    }

    val rows = remember(table, header, map, dayFirst) {
        if (table.isEmpty()) emptyList() else StatementParser.rows(table, header, map, dayFirst)
    }
    val previewItems = items.filter { Ledger.isPersonal(it) == (visibility == "Only me") }
    val existing = env.data["expenses"].orEmpty().filter { Ledger.live(it) && Ledger.isPersonal(it) == (visibility == "Only me") }
    val knownKeys = remember(existing) { existing.mapNotNull { it["sourceKey"] as? String }.toSet() }
    val dup = remember(rows, existing, target, previewItems) {
        rows.associate { r ->
            val key = StatementImport.importKeys(r, target, existing).source
            val cand = StatementImport.entryForRow(r, target, previewItems, "Other") + mapOf("last4" to "")
            val hit = if (key in knownKeys || StatementImport.publicKey(key) in knownKeys) "Already imported" else existing.firstOrNull { Ledger.sameTransaction(cand, it) }?.let { "Already in Finance: " + it.str("title") }
            r.index to hit
        }
    }
    LaunchedEffect(rows, dup) { rows.forEach { r -> if (selected[r.index] == null) selected[r.index] = dup[r.index] == null } }
    val chosen = rows.filter { selected[it.index] == true }

    fun doImport() {
        busy = true
        scope.launch {
            var ok = 0
            var linked = 0
            var review = 0
            var failed = 0
            val imported = mutableListOf<StatementRow>()
            val personal = visibility == "Only me"
            val history = env.data["expenses"].orEmpty()
            val scopedItems = items.filter { Ledger.isPersonal(it) == personal }
            val scopedTarget = target?.takeIf { Ledger.isPersonal(it) == personal }
            val scopedHistory = history.filter { Ledger.isPersonal(it) == personal }
            for (r in chosen) {
                // A category remembered for this merchant comes first, then the statement's own, then a guess.
                val cat = com.familyhub.app.money.MerchantRules.categoryFor(StatementParser.merchantOf(r.description), scopedItems)
                    ?: r.category.takeIf { it.isNotBlank() && it.lowercase() !in setOf("income", "expense", "others", "uncategorised", "uncategorized") }
                    ?: TxnParser.guessCategory(r.description) ?: "Other"
                val data = StatementImport.entryForRow(r, scopedTarget, scopedItems, cat)
                val keys = StatementImport.importKeys(r, scopedTarget, scopedHistory)
                data["sourceKey"] = keys.source
                data["memberUid"] = env.uid
                data["memberName"] = env.profile.name
                data["createdAt"] = System.currentTimeMillis()
                try {
                    val source = mapOf("narration" to r.description, "reference" to r.refNo,
                        "postedAt" to r.dateMillis, "importedAt" to System.currentTimeMillis())
                    when (env.repo.importExpense(env.familyId, env.uid, data, personal, scopedItems, history,
                        priorStatementKey = keys.prior, statementSource = source)) {
                        com.familyhub.app.data.remote.RecordRepository.ImportResult.SAVED -> { ok++; imported += r }
                        com.familyhub.app.data.remote.RecordRepository.ImportResult.LINKED -> { ok++; linked++; imported += r }
                        com.familyhub.app.data.remote.RecordRepository.ImportResult.ALREADY_SAVED -> Unit
                        com.familyhub.app.data.remote.RecordRepository.ImportResult.NEEDS_REVIEW -> review++
                    }
                } catch (e: Exception) {
                    failed++
                }
            }
            val report = StatementImport.reportedBalance(imported, System.currentTimeMillis())
            val reportAmount = report?.balance
            var reportFailed = false
            if (scopedTarget?.str("type") == "account" && report != null && reportAmount != null) {
                try {
                    env.repo.recordStatementBalance(env.familyId, env.uid, scopedTarget, reportAmount, report.dateMillis)
                } catch (_: Exception) {
                    reportFailed = true
                }
            }
            busy = false
            Toast.makeText(context, "$ok added · $linked renewals linked" +
                (if (review > 0) " · $review need a separate review" else "") +
                (if (failed > 0) " · $failed could not be saved" else "") +
                (if (reportFailed) " · reported balance could not be saved" else ""), Toast.LENGTH_SHORT).show()
            if (failed == 0 && review == 0) rows.forEach { selected[it.index] = false }
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Import statement", onBack = env.onBack, compact = true)
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            "Choose a bank or credit card statement, or an export from Axio (Walnut) or another money app, saved as CSV or Excel (.xlsx). " +
                                "The file is read on this phone. Download statements from your bank's website or app; never share passwords or OTPs.",
                            style = MaterialTheme.typography.bodyMedium
                        )
                        Button(onClick = {
                            pick.launch(arrayOf("text/*", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel", "application/octet-stream"))
                        }, enabled = !busy) {
                            Icon(Icons.Outlined.UploadFile, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp))
                            Text(if (fileName.isBlank()) "Choose file" else "Choose another file")
                        }
                        if (fileName.isNotBlank()) Text("$fileName • ${plural(rows.size, "line")} read", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
            if (busy) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
            error?.let { e -> item { Text(e, color = MaterialTheme.colorScheme.error) } }
            if (table.isNotEmpty()) {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Statement account or card", style = MaterialTheme.typography.labelLarge)
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                GlassFilterChip(target == null, { target = null; selected.clear() }, { Text("Not linked") })
                                targets.filter { Ledger.isPersonal(it) == (visibility == "Only me") }.forEach { a ->
                                    GlassFilterChip(target?.get("id") == a["id"], { target = a; selected.clear() }, { Text(a.str("title") + if (a.str("type") == "card") " (card)" else "") })
                                }
                            }
                            Text("Columns (tap to change)", style = MaterialTheme.typography.labelLarge)
                            val head = table.getOrNull(header).orEmpty()
                            val names = listOf(NONE) + head.mapIndexed { i, h -> h.ifBlank { "Column ${i + 1}" } }
                            fun nameOf(i: Int) = if (i < 0) NONE else names.getOrElse(i + 1) { NONE }
                            fun idxOf(n: String) = if (n == NONE) -1 else names.indexOf(n) - 1
                            ColumnPicker("Date", nameOf(map.date), names) { map = map.copy(date = idxOf(it)) }
                            ColumnPicker("Description", nameOf(map.description), names) { map = map.copy(description = idxOf(it)) }
                            ColumnPicker("Money out (debit)", nameOf(map.debit), names) { map = map.copy(debit = idxOf(it)) }
                            ColumnPicker("Money in (credit)", nameOf(map.credit), names) { map = map.copy(credit = idxOf(it)) }
                            ColumnPicker("Amount (one column)", nameOf(map.amount), names) { map = map.copy(amount = idxOf(it)) }
                            ColumnPicker("Dr / Cr", nameOf(map.drCr), names) { map = map.copy(drCr = idxOf(it)) }
                            ColumnPicker("Balance", nameOf(map.balance), names) { map = map.copy(balance = idxOf(it)) }
                            ColumnPicker("Category", nameOf(map.category), names) { map = map.copy(category = idxOf(it)) }
                            Text("Header is row ${header + 1}", style = MaterialTheme.typography.labelSmall)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                TextButton(onClick = { if (header > 0) { header--; map = StatementParser.guess(table[header]) } }) { Text("Header up") }
                                TextButton(onClick = { if (header < table.size - 2) { header++; map = StatementParser.guess(table[header]) } }) { Text("Header down") }
                            }
                            Text("Dates are written", style = MaterialTheme.typography.labelLarge)
                            ChoiceChips(listOf("Day first (31/12)", "Month first (12/31)"), if (dayFirst) "Day first (31/12)" else "Month first (12/31)", { dayFirst = it.startsWith("Day") })
                            Text("Save entries for", style = MaterialTheme.typography.labelLarge)
                            ChoiceChips(listOf("Only me", "Family"), visibility, {
                                val next = it.ifBlank { "Only me" }
                                if (next != visibility) {
                                    visibility = next
                                    target = target?.takeIf { Ledger.isPersonal(it) == (next == "Only me") }
                                    selected.clear()
                                }
                            })
                        }
                    }
                }
                item {
                    val dupCount = rows.count { dup[it.index] != null }
                    Text(
                        "${chosen.size} of ${rows.size} ticked" + (if (dupCount > 0) " • $dupCount already in Finance (unticked)" else "") +
                            " • card bill payments and own transfers are saved as money moved, not spending",
                        style = MaterialTheme.typography.labelMedium
                    )
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { doImport() }, enabled = !busy && chosen.isNotEmpty()) { Text("Add ${chosen.size} to Finance") }
                        TextButton(onClick = { rows.forEach { selected[it.index] = true } }) { Text("Tick all") }
                        TextButton(onClick = { rows.forEach { selected[it.index] = false } }) { Text("Untick all") }
                    }
                }
                if (rows.isEmpty()) item { Text("No lines with a date and an amount were found. Check the columns above.", style = MaterialTheme.typography.bodySmall) }
                items(rows.take(500)) { r -> StatementLine(r, selected[r.index] == true, dup[r.index], target?.str("type") == "card") { selected[r.index] = it } }
                if (rows.size > 500) item { Text("Showing the first 500 lines; all ticked lines are imported.", style = MaterialTheme.typography.labelSmall) }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ColumnPicker(label: String, value: String, options: List<String>, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(expanded = open, onExpandedChange = { open = it }) {
        GlassInputField(
            value = value, onValueChange = {}, readOnly = true, label = { Text(label) }, singleLine = true,
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = open) },
            modifier = Modifier.menuAnchor().fillMaxWidth()
        )
        ExposedDropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { o -> DropdownMenuItem(text = { Text(o, maxLines = 1, overflow = TextOverflow.Ellipsis) }, onClick = { onPick(o); open = false }) }
        }
    }
}

@Composable
private fun StatementLine(r: StatementRow, checked: Boolean, dup: String?, cardStatement: Boolean, onCheck: (Boolean) -> Unit) {
    GlassCard(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), onClick = { onCheck(!checked) }) {
        Row(Modifier.padding(start = 4.dp, end = 12.dp, top = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Checkbox(checked = checked, onCheckedChange = onCheck)
            Column(Modifier.weight(1f)) {
                Text(StatementParser.merchantOf(r.description).ifBlank { r.description }, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    listOf(
                        formatDate(r.dateMillis),
                        when {
                            cardStatement && r.isCredit && StatementParser.isCardPayment(r.description) -> "card bill payment"
                            !cardStatement && !r.isCredit && StatementParser.isBankCardPayment(r.description) -> "card bill payment"
                            StatementParser.isSelfTransfer(r.description) -> "own transfer"
                            StatementParser.isAtm(r.description) -> "ATM cash"
                            else -> r.category
                        }
                    ).filter { it.isNotBlank() }.joinToString(" • "),
                    style = MaterialTheme.typography.labelSmall, maxLines = 1
                )
                if (dup != null) Text(dup, style = MaterialTheme.typography.labelSmall, color = Color(0xFFD97706), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Text((if (r.isCredit) "+" else "−") + inr(r.amount), fontWeight = FontWeight.Bold, color = if (r.isCredit) Color(0xFF34C759) else MaterialTheme.colorScheme.onSurface)
        }
    }
}
