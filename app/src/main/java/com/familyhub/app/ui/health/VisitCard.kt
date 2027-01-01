package com.familyhub.app.ui.health

import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.DoseRights
import com.familyhub.app.health.VisitQuestions
import com.familyhub.app.ui.AppEnv
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

/** The next visits to a doctor, each with the questions the person wants to ask. */
@Composable
internal fun VisitCard(env: AppEnv, records: List<Rec>, zone: ZoneId, now: Long) {
    val visits = remember(records, zone, now / 60_000L) { VisitQuestions.visits(records, zone, now) }
    var open by rememberSaveable(env.uid) { mutableStateOf<String?>(null) }
    val day = remember { DateTimeFormatter.ofPattern("EEE d MMM yyyy", Locale.getDefault()) }
    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Doctor's visits", fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                TextButton(onClick = { env.navigate("health") }) { Text("Add visit") }
            }
            if (visits.isEmpty()) Text("Add a record of type Appointment with its date. Then you can note here what you want to ask.", style = MaterialTheme.typography.bodyMedium)
            visits.take(5).forEach { v ->
                Column(Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "Questions for this visit") { open = v.key }.heightIn(min = 48.dp).padding(vertical = 4.dp)) {
                    Text(listOf(v.title, v.person).filter { it.isNotEmpty() }.joinToString(" • "), style = MaterialTheme.typography.bodyMedium)
                    val left = v.questions.count { !it.asked }
                    Text(v.date.format(day) + " • " + when { v.questions.isEmpty() -> "no questions yet"; left == 0 -> "all questions asked"; left == 1 -> "1 question to ask"; else -> "$left questions to ask" }, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
    visits.firstOrNull { it.key == open }?.let { v -> VisitDialog(env, v, v.date.format(day)) { open = null } }
}

@Composable
private fun VisitDialog(env: AppEnv, v: VisitQuestions.Visit, date: String, onClose: () -> Unit) {
    val context = LocalContext.current
    val access by com.familyhub.app.family.AccessState.flow.collectAsState()
    val mayEdit = DoseRights.mayChange(v.private, access.canEdit("health"))
    var typed by rememberSaveable { mutableStateOf("") }
    var editing by rememberSaveable { mutableStateOf<String?>(null) }
    fun write(fields: Map<String, Any?>, failed: () -> Unit = {}) {
        if (fields.isEmpty()) return
        // In the app's own scope: closing the page does not stop a save. Without signal it is kept on the phone and sent later.
        env.scope.launch {
            try {
                if (withTimeoutOrNull(8_000) { env.repo.setFieldsScoped(env.familyId, env.uid, "items", v.record, fields); true } != true)
                    Toast.makeText(context, "Kept on this phone. It is sent when you are online.", Toast.LENGTH_LONG).show()
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { failed(); Toast.makeText(context, "Not saved: " + (e.message ?: "check the internet"), Toast.LENGTH_LONG).show() }
        }
    }
    val q = v.questions.firstOrNull { it.id == editing }
    if (q != null) {
        var text by rememberSaveable(q.id) { mutableStateOf(q.text) }
        var answer by rememberSaveable(q.id) { mutableStateOf(q.answer) }
        GlassDialog(onDismissRequest = { editing = null }, title = { Text("Question") },
            text = {
                Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(text, { text = it.take(VisitQuestions.MAX_TEXT) }, label = { Text("Your question") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(answer, { answer = it.take(VisitQuestions.MAX_ANSWER) }, label = { Text("What the doctor said") }, modifier = Modifier.fillMaxWidth())
                    TextButton(onClick = { editing = null; write(mapOf(VisitQuestions.removePath(q.id) to com.google.firebase.firestore.FieldValue.delete(), "updatedAt" to System.currentTimeMillis())) }) { Text("Delete this question") }
                }
            },
            confirmButton = { TextButton(enabled = text.isNotBlank(), onClick = { VisitQuestions.edit(q, text, answer, System.currentTimeMillis())?.let { write(it) }; editing = null }) { Text("Save") } },
            dismissButton = { TextButton(onClick = { editing = null }) { Text("Cancel") } })
        return
    }
    GlassDialog(onDismissRequest = onClose, title = { Text(v.title) },
        text = {
            Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(date, style = MaterialTheme.typography.bodyMedium)
                v.questions.forEach { one ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(one.asked, { write(VisitQuestions.tick(one.id, it, System.currentTimeMillis())) }, enabled = mayEdit, modifier = Modifier.semantics { contentDescription = "Asked: " + one.text })
                        Column(Modifier.weight(1f).clickable(enabled = mayEdit, onClickLabel = "Change or answer") { editing = one.id }.heightIn(min = 48.dp).padding(vertical = 4.dp)) {
                            Text(one.text, style = MaterialTheme.typography.bodyMedium)
                            if (one.answer.isNotEmpty()) Text("Answer: " + one.answer, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                if (mayEdit) {
                    OutlinedTextField(typed, { typed = it.take(VisitQuestions.MAX_TEXT) }, label = { Text("New question") }, modifier = Modifier.fillMaxWidth())
                    TextButton(enabled = typed.isNotBlank(), onClick = {
                        val sent = typed
                        VisitQuestions.add("q" + UUID.randomUUID().toString().replace("-", ""), sent, System.currentTimeMillis())?.let { write(it) { if (typed.isEmpty()) typed = sent } }
                        typed = ""
                    }) { Text("Add question") }
                }
                Text(if (v.private) "Only you can see this visit and its questions." else "This visit is shared, so your family can see its questions too.", style = MaterialTheme.typography.bodySmall)
            }
        },
        confirmButton = { TextButton(onClick = onClose) { Text("Close") } })
}
