package com.familyhub.app.ui.health

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.MealsAgain

/** Adds one of the person's earlier meals ([own]) to today, with the values it was noted with. */
@Composable
internal fun MealsAgainButton(own: List<Rec>, onAdd: (MealsAgain.Meal) -> Unit) {
    var open by remember { mutableStateOf(false) }
    OutlinedButton(onClick = { open = true }, modifier = Modifier.fillMaxWidth()) { Text("Add an earlier meal again") }
    if (!open) return
    var search by remember { mutableStateOf("") }
    val meals = remember(own, search) { MealsAgain.list(own, search) }
    GlassDialog(onDismissRequest = { open = false }, title = { Text("Add to today") }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            GlassInputField(search, { search = it.take(60) }, label = { Text("Search your meals") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            if (meals.isEmpty()) Text("No meal with this name.")
            LazyColumn(Modifier.heightIn(max = 380.dp)) {
                items(meals) { m ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(m.title, style = MaterialTheme.typography.bodyMedium)
                            if (m.text().isNotEmpty()) Text(m.text(), style = MaterialTheme.typography.bodySmall)
                            if (m.notes.isNotEmpty()) Text(m.notes, maxLines = 1, style = MaterialTheme.typography.bodySmall)
                        }
                        TextButton(onClick = { open = false; onAdd(m) }, modifier = Modifier.semantics { contentDescription = "Add ${m.title} again" }) { Text("Add") }
                    }
                }
            }
        }
    }, confirmButton = { TextButton(onClick = { open = false }) { Text("Close") } })
}
