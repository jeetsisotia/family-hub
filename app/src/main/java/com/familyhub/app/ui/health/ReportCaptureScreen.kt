package com.familyhub.app.ui.health

import android.content.ContextWrapper
import android.net.Uri
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.capture.CapturedField
import com.familyhub.app.health.capture.CapturedLabResult
import com.familyhub.app.health.capture.LabReportText
import com.familyhub.app.health.labs.LabRecords
import com.familyhub.app.money.PdfText
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ChoiceChips
import com.familyhub.app.ui.common.ScreenTopBar
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

private const val MAX_BYTES = 15 * 1024 * 1024
private const val MAX_PAGES = 30

/**
 * What is being read and checked. It lives as long as the app's window, so it survives a change of theme, text size or language, but only
 * in memory: nothing of the report is written to storage, and it is gone when Android closes the app or the person closes the page.
 */
internal class ReportWork : ViewModel() {
    var uid = ""
    val active = mutableStateOf(false)
    val message = mutableStateOf("")
    val locked = mutableStateOf<ByteArray?>(null)
    val report = mutableStateOf<LabReportText.Report?>(null)
    // One draft per line, made once: opening a line again continues it, and saving it twice writes one record.
    val drafts = mutableStateOf<Map<LabReportText.Row, CapturedLabResult>>(emptyMap())
    val saved = mutableStateOf<Set<LabReportText.Row>>(emptySet())
    val openRow = mutableStateOf<LabReportText.Row?>(null)
    val saving = mutableStateOf(false)

    fun clear() {
        active.value = false; message.value = ""; locked.value = null; report.value = null
        drafts.value = emptyMap(); saved.value = emptySet(); openRow.value = null; saving.value = false
    }
}

/** The work of this account. Another account on the same phone never sees it. */
@Composable
internal fun reportWork(uid: String): ReportWork {
    val ctx = LocalContext.current
    return remember(ctx, uid) { ViewModelProvider(generateSequence(ctx) { (it as? ContextWrapper)?.baseContext }.first { it is ComponentActivity } as ComponentActivity)[ReportWork::class.java].also { if (it.uid != uid) { it.clear(); it.uid = uid } } }
}

/**
 * Lab results from a report PDF. The file is read on the phone and is not kept or sent. Each result is checked value by value beside its
 * line on the report, and only then saved, as a private record.
 */
@Composable
internal fun ReportCaptureScreen(env: AppEnv, records: List<Rec>, zone: ZoneId, onClose: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val work = reportWork(env.uid)
    var busy by remember { mutableStateOf(false) }
    var message by work.message
    var locked by work.locked
    var password by remember { mutableStateOf("") }
    var report by work.report
    var drafts by work.drafts
    var saved by work.saved
    var openRow by work.openRow
    var saving by work.saving

    fun read(bytes: ByteArray, typed: String) {
        if (busy) return
        busy = true; message = ""
        scope.launch {
            try {
                val result = withContext(Dispatchers.Default) {
                    when (val r = PdfText.read(ctx, bytes, listOf(typed), pages = MAX_PAGES, byPosition = true)) {
                        is PdfText.Result.Ok -> if (r.text.isBlank()) "" else LabReportText.read(r.text, LocalDate.now(zone))
                        else -> r
                    }
                }
                when (result) {
                    is LabReportText.Report -> {
                        locked = null; password = ""; drafts = emptyMap(); saved = emptySet(); report = result
                        if (result.rows.isEmpty()) message = "No result with a number and a unit or range was found. You can still type it in."
                    }
                    is PdfText.Result.Locked -> { message = if (typed.isEmpty()) "" else "That password does not open the file."; locked = bytes }
                    is String -> { locked = null; message = "This PDF holds only pictures of the pages, which cannot be read yet. Type the results in instead." }
                    else -> { locked = null; message = "This file could not be read. Is it a PDF?" }
                }
            } finally { busy = false }
        }
    }

    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            val bytes = try {
                withContext(Dispatchers.IO) {
                    ctx.contentResolver.openInputStream(uri)?.use { input ->
                        val out = java.io.ByteArrayOutputStream(); val buffer = ByteArray(64 * 1024)
                        while (true) { val n = input.read(buffer); if (n < 0) break; out.write(buffer, 0, n); if (out.size() > MAX_BYTES) return@use null }
                        out.toByteArray()
                    }
                }
            } catch (e: CancellationException) { throw e } catch (e: Exception) { ByteArray(0) }
            when {
                bytes == null -> message = "This file is larger than 15 MB and was not read."
                bytes.isEmpty() -> message = "This file could not be opened."
                else -> { report = null; locked = null; password = ""; read(bytes, "") }
            }
        }
    }

    fun save(row: LabReportText.Row, draft: CapturedLabResult) {
        val data = draft.record(zone)?.filterValues { it != "" } ?: return
        if (saving) return
        saving = true
        env.scope.launch {
            try {
                env.repo.saveScoped(env.familyId, env.uid, "items", null, data + mapOf("createdAt" to System.currentTimeMillis(), "createdByUid" to env.uid), private = true, newId = draft.id)
                saved = saved + row; openRow = null
                Toast.makeText(ctx, "Saved, only for you", Toast.LENGTH_SHORT).show()
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { Toast.makeText(ctx, "Not saved: ${e.message}", Toast.LENGTH_LONG).show() }
            finally { saving = false }
        }
    }

    fun back() { if (saving) return; if (openRow != null) openRow = null else { work.clear(); onClose() } }
    BackHandler { back() }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(if (openRow == null) "Read a report" else "Check this result", { back() })
        val row = openRow
        val draft = row?.let { drafts[it] }
        // Each result starts at the top of its own page.
        key(row) {
            Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (row != null && draft != null) {
                    ReviewResult(env, records, zone, row, draft, saving, { drafts = drafts + (row to it) }) { save(row, it) }
                } else {
                    Text("Choose the PDF of a lab report. It is read on this phone, and is not kept or sent anywhere. You check every value before it is saved.")
                    Button(onClick = { pick.launch(arrayOf("application/pdf")) }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text(if (report == null) "Choose a PDF" else "Choose another PDF") }
                    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                    if (message.isNotEmpty()) Text(message)
                    locked?.let { bytes ->
                        Text("This PDF has a password. Labs often use the date of birth or phone number. It is not saved.")
                        OutlinedTextField(password, { password = it }, Modifier.fillMaxWidth(), label = { Text("Password of the PDF") }, singleLine = true,
                            visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
                        Button(enabled = password.isNotEmpty() && !busy, onClick = { read(bytes, password) }) { Text("Open") }
                    }
                    report?.takeIf { it.rows.isNotEmpty() }?.let { r ->
                        Text(if (r.rows.size == 1) "1 line looks like a result. Tap it to check it." else "${r.rows.size} lines look like results. Tap one to check it.", fontWeight = FontWeight.SemiBold)
                        r.rows.forEach { line ->
                            GlassCard(modifier = Modifier.fillMaxWidth(), onClick = {
                                if (line !in saved) { if (line !in drafts) drafts = drafts + (line to LabReportText.draft("lab_" + UUID.randomUUID(), r, line)); openRow = line }
                            }) {
                                Column(Modifier.padding(14.dp)) {
                                    Text(line.name, fontWeight = FontWeight.SemiBold)
                                    Text(line.line, style = MaterialTheme.typography.bodySmall)
                                    if (line in saved) Text("✓ Saved", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                                }
                            }
                        }
                        Text("Results in words, such as Negative, or like \"<0.5\" are not in this list. Up to $MAX_PAGES pages are read, so compare it with your report. A report can also show older results: check that you save the new one.", style = MaterialTheme.typography.bodySmall)
                    }
                    if (report != null || message.isNotEmpty()) TextButton(onClick = { env.navigate("health") }) { Text("Type a result in") }
                }
            }
        }
    }
}

@Composable
private fun ReviewResult(
    env: AppEnv, records: List<Rec>, zone: ZoneId, row: LabReportText.Row, draft: CapturedLabResult, saving: Boolean,
    onChange: (CapturedLabResult) -> Unit, onSave: (CapturedLabResult) -> Unit
) {
    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp)) {
            Text("On the report", style = MaterialTheme.typography.labelMedium)
            Text(row.line, fontWeight = FontWeight.SemiBold)
            if (draft.field(LabRecords.VALUE)?.options.orEmpty().isNotEmpty()) Text("More than one number could be the result. Reports can show an older result beside the new one, so look at the column headings.", style = MaterialTheme.typography.bodySmall)
            if (row.limitToType) Text("The limit on this line has a sign, such as <130. Enter it yourself as Range from or Range to.", style = MaterialTheme.typography.bodySmall)
        }
    }
    Text("Whose report is this?", fontWeight = FontWeight.SemiBold)
    if (draft.nameOnReport.isNotEmpty()) Text("Name on the report: ${draft.nameOnReport}", style = MaterialTheme.typography.bodySmall)
    val people = (env.memberNames + env.profile.name).map { it.trim() }.filter { it.isNotEmpty() }.distinct()
    ChoiceChips(people, draft.person.orEmpty(), { onChange(draft.choosePerson(it)) })
    if (draft.nameDiffers) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(checked = draft.nameAccepted, onCheckedChange = { onChange(if (it) draft.acceptName() else draft.choosePerson(draft.person.orEmpty())) })
            Text("The names differ. This report is ${draft.person}'s.", modifier = Modifier.weight(1f))
        }
    }
    Text("Check each value against the report", fontWeight = FontWeight.SemiBold)
    draft.fields.forEach { f -> FieldCheck(f, row.line, onEdit = { onChange(draft.edit(f.key, it)) }, onConfirm = { onChange(draft.confirm(f.key, f.value)) }) }
    val problem = draft.problem(zone)
    if (problem != null) Text(problem, color = MaterialTheme.colorScheme.error)
    else if (LabReportText.alreadySaved(records, draft, zone)) Text("This result is already in your health records. Saving adds a second one.", color = MaterialTheme.colorScheme.error)
    Button(enabled = problem == null && !saving, onClick = { onSave(draft) }, modifier = Modifier.fillMaxWidth()) { Text("Save this result") }
    Text("Saved as Only me. You can share it later from Health records.", style = MaterialTheme.typography.bodySmall)
}

@Composable
private fun FieldCheck(f: CapturedField, line: String, onEdit: (String) -> Unit, onConfirm: () -> Unit) {
    // The text as typed; the draft holds it without spaces at the ends.
    var text by remember(f.key) { mutableStateOf(f.value) }
    LaunchedEffect(f.value) { if (text.trim() != f.value) text = f.value }
    val number = f.key == LabRecords.VALUE || f.key == LabRecords.LOW || f.key == LabRecords.HIGH
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (f.options.isNotEmpty()) {
            Text("${f.label}: the report shows more than one. Choose:", style = MaterialTheme.typography.bodySmall)
            ChoiceChips(f.options, f.value, { if (it.isNotEmpty()) { text = it; onEdit(it) } })
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(text, { text = it; onEdit(it) }, Modifier.weight(1f), singleLine = true,
                label = { Text(if (f.key == LabRecords.DATE) "${f.label} (year-month-day)" else f.label) },
                keyboardOptions = KeyboardOptions(keyboardType = if (number) KeyboardType.Decimal else KeyboardType.Text))
            if (f.confirmed) Text("✓ Checked", color = MaterialTheme.colorScheme.primary)
            else OutlinedButton(onClick = onConfirm) { Text(if (f.value.isEmpty()) "Not given" else "Correct") }
        }
        if (f.source.isNotEmpty() && f.source != line) Text("From: ${f.source}", style = MaterialTheme.typography.bodySmall)
    }
}
