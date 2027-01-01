package com.familyhub.app.ui.fitness

import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.fitness.GymPlan
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/** Make or change a gym plan of your own. It is saved as a private entry, which the family never sees. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun GymPlanEditor(env: AppEnv, opened: GymPlan, onClose: () -> Unit) {
    val context = LocalContext.current
    var text by rememberSaveable { mutableStateOf(opened.write()) }
    // A new plan gets its id once, so a second tap on Save changes the same plan.
    val newId by rememberSaveable { mutableStateOf("gymplan_" + java.util.UUID.randomUUID().toString().replace("-", "")) }
    val plan = GymPlan.read(text) ?: opened
    fun change(p: GymPlan) { text = p.write() }
    var saving by remember { mutableStateOf(false) }
    var picking by remember { mutableStateOf(false) }
    var own by remember { mutableStateOf("") }
    var asking by remember { mutableStateOf<String?>(null) }
    val leave = { if (text == opened.write() && opened.id.isNotEmpty() || plan.exercises.isEmpty() && plan.name.isBlank()) onClose() else asking = "leave" }
    BackHandler { leave() }

    /** Without signal Firestore keeps the change on the phone and sends it later; then the page need not wait. */
    val here = remember { booleanArrayOf(true) }
    DisposableEffect(Unit) { onDispose { here[0] = false } }      // a late answer must not close another page
    fun write(done: String, wait: Long = 8_000, block: suspend () -> Unit) {
        saving = true
        env.scope.launch {
            try {
                val sent = withTimeoutOrNull(wait) { block(); true } == true
                Toast.makeText(context, if (sent) done else "Kept on this phone. It is sent when you are online.", Toast.LENGTH_LONG).show()
                if (here[0]) onClose()
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { Toast.makeText(context, "Not saved: ${e.message}", Toast.LENGTH_LONG).show() }
            finally { saving = false }
        }
    }
    val rec = mapOf("id" to opened.id.ifEmpty { newId }, PRIVATE_FLAG to true)

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(if (opened.id.isEmpty()) "New plan" else "Change plan", leave)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.imePadding()) {
            item { OutlinedTextField(plan.name, { change(plan.named(it)) }, label = { Text("Plan name") }, singleLine = true, modifier = Modifier.fillMaxWidth()) }
            itemsIndexed(plan.exercises, key = { _, e -> e.name }) { i, e ->
                GlassCard {
                    Column(Modifier.padding(12.dp)) {
                        Text(e.name, fontWeight = FontWeight.SemiBold)
                        OutlinedTextField(e.target, { change(plan.target(i, it)) }, label = { Text("Sets and reps, for example 3×10") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        Row {
                            TextButton(onClick = { change(plan.up(i)) }, enabled = i > 0) { Text("Move up") }
                            TextButton(onClick = { change(plan.remove(i)) }) { Text("Remove") }
                        }
                        if (i > 0) FilterChip(selected = e.joined, onClick = { change(plan.join(i)) }, label = { Text("Superset with ${plan.exercises[i - 1].name}") })
                    }
                }
            }
            item {
                OutlinedButton(onClick = { picking = true }, enabled = plan.exercises.size < GymPlan.MAX, modifier = Modifier.fillMaxWidth()) { Text("Add exercise") }
                plan.problem?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                Button(enabled = plan.problem == null && !saving, modifier = Modifier.fillMaxWidth(), onClick = {
                    val now = System.currentTimeMillis()
                    write("Plan saved") {
                        env.repo.saveScoped(env.familyId, env.uid, "items", rec, plan.fields(now) + (if (opened.id.isEmpty()) mapOf("createdAt" to now, "createdByUid" to env.uid) else emptyMap()), private = true)
                    }
                }) { Text(if (saving) "Saving…" else "Save plan") }
                if (opened.id.isNotEmpty()) TextButton(onClick = { asking = "delete" }, enabled = !saving, modifier = Modifier.fillMaxWidth()) { Text("Delete plan") }
                Text("Only you see this plan.", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
    if (picking) ModalBottomSheet(onDismissRequest = { picking = false }) {
        LazyColumn(Modifier.heightIn(max = 520.dp)) {
            item {
                Row(Modifier.padding(horizontal = 16.dp)) {
                    OutlinedTextField(own, { own = it }, label = { Text("Your own exercise") }, singleLine = true, modifier = Modifier.weight(1f))
                    TextButton(enabled = own.isNotBlank(), onClick = { change(plan.add(own)); own = ""; picking = false }) { Text("Add") }
                }
            }
            items(EXERCISES.filter { e -> plan.exercises.none { it.name == e.name } }, key = { it.name }) { e ->
                ListItem(headlineContent = { Text(e.name) }, supportingContent = { Text(e.muscle) }, modifier = Modifier.clickable { change(plan.add(e.name)); picking = false })
            }
        }
    }
    when (asking) {
        "leave" -> AlertDialog(onDismissRequest = { asking = null }, title = { Text("Leave without saving?") }, text = { Text("Your changes to this plan are lost.") },
            confirmButton = { TextButton(onClick = { asking = null; onClose() }) { Text("Leave") } }, dismissButton = { TextButton(onClick = { asking = null }) { Text("Stay") } })
        "delete" -> AlertDialog(onDismissRequest = { asking = null }, title = { Text("Delete this plan?") }, text = { Text("Workouts you saved with it stay.") },
            confirmButton = { TextButton(onClick = { asking = null; write("Plan deleted", 20_000) { env.repo.deleteScoped(env.familyId, env.uid, "items", env.data["items"].orEmpty().firstOrNull { it["id"] == opened.id && it[PRIVATE_FLAG] == true } ?: rec) } }) { Text("Delete") } },
            dismissButton = { TextButton(onClick = { asking = null }) { Text("Keep") } })
    }
}
