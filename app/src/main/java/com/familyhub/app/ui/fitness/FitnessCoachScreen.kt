package com.familyhub.app.ui.fitness

import android.content.Context
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.fitness.FitnessCoachLogic
import com.familyhub.app.fitness.FitnessPlan
import com.familyhub.app.fitness.FitnessProfile
import com.familyhub.app.health.HealthConnectSync

/** Health-sensitive profile stays on this device and is never sent to an AI provider. */
@Composable
fun FitnessCoachScreen(ctx: Context, uid: String, onStart: (Plan) -> Unit, onReminders: () -> Unit) {
    val prefs = remember(ctx) { ctx.getSharedPreferences("fitness_coach_private", Context.MODE_PRIVATE) }
    var age by remember { mutableStateOf(prefs.getString("age", "30") ?: "30") }
    var height by remember { mutableStateOf(prefs.getString("height", "") ?: "") }
    var weight by remember { mutableStateOf(prefs.getString("weight", "") ?: "") }
    var goal by remember { mutableStateOf(prefs.getString("goal", "Improve fitness") ?: "Improve fitness") }
    var level by remember { mutableStateOf(prefs.getString("level", "Beginner") ?: "Beginner") }
    var setting by remember { mutableStateOf(prefs.getString("setting", "Home") ?: "Home") }
    var days by remember { mutableIntStateOf(prefs.getInt("days", 3)) }
    var minutes by remember { mutableIntStateOf(prefs.getInt("minutes", 30)) }
    var equipment by remember { mutableStateOf(prefs.getStringSet("equipment", setOf("Bodyweight"))?.toSet() ?: setOf("Bodyweight")) }
    var limitations by remember { mutableStateOf(prefs.getStringSet("limitations", emptySet())?.toSet() ?: emptySet()) }
    var plan by remember { mutableStateOf<FitnessPlan?>(null) }
    var error by remember { mutableStateOf("") }
    val goals = listOf("Improve fitness", "Build muscle", "Strength", "Weight management", "Improve stamina", "Mobility & flexibility")
    val equipmentOptions = listOf("Dumbbells", "Resistance bands", "Gym machines", "Barbell", "Kettlebell", "Treadmill", "Bike")
    val limitationOptions = listOf("Knee", "Back", "Shoulder", "Wrist", "Ankle")
    val healthDay = remember(ctx, uid) { HealthConnectSync.day(ctx, expectedUid = uid) }
    val healthMetrics = listOfNotNull(
        healthDay.exerciseMin?.let { it.toString() + " exercise min" },
        healthDay.sleepMin?.let { it.toString() + " sleep min" },
        healthDay.distanceM?.let { "%.1f km".format(it / 1000.0) },
        healthDay.activeKcal?.let { it.toInt().toString() + " active kcal" }
    )

    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            GlassCard { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Your personal fitness coach", style = MaterialTheme.typography.titleLarge)
                Text("Set a goal, experience level, schedule, location and available equipment. SARAH AI builds a weekly routine with substitutions and nutrition guidance.")
                Text("Private by design: age, measurements and injury selections stay on this device. They are not synced or sent to Gemini or another AI provider.", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                Text(if (HealthConnectSync.isConnected(ctx) && healthMetrics.isNotEmpty()) "Recent Health Connect (on this phone): " + healthMetrics.joinToString(" · ") else "Health Connect activity stays on this phone. Connect it from the Health section to see available activity here.", style = MaterialTheme.typography.bodySmall)
            } }
        }
        item {
            GlassCard { Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("About you")
                OutlinedTextField(age, { age = it; plan = null }, Modifier.fillMaxWidth(), label = { Text("Age") }, singleLine = true)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(height, { height = it; plan = null }, Modifier.weight(1f), label = { Text("Height cm (optional)") }, singleLine = true)
                    OutlinedTextField(weight, { weight = it; plan = null }, Modifier.weight(1f), label = { Text("Weight kg (optional)") }, singleLine = true)
                }
                Text("Goal")
                goals.forEach { v -> FilterChip(selected = goal == v, onClick = { goal = v; plan = null }, label = { Text(v) }) }
                Text("Experience")
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("Beginner", "Intermediate", "Advanced").forEach { v -> FilterChip(selected = level == v, onClick = { level = v; plan = null }, label = { Text(v) }) }
                }
            } }
        }
        item {
            GlassCard { Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Training setup")
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("Home", "Gym", "Outdoor").forEach { v -> FilterChip(selected = setting == v, onClick = { setting = v; plan = null }, label = { Text(v) }) }
                }
                Text("Days per week")
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    (2..6).forEach { v -> FilterChip(selected = days == v, onClick = { days = v; plan = null }, label = { Text("$v") }) }
                }
                Text("Session length")
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(20, 30, 45, 60, 90).forEach { v -> FilterChip(selected = minutes == v, onClick = { minutes = v; plan = null }, label = { Text("$v min") }) }
                }
                Text("Equipment")
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Bodyweight")
                    equipmentOptions.take(2).forEach { v -> FilterChip(selected = v in equipment, onClick = { equipment = if (v in equipment) equipment - v else equipment + v; plan = null }, label = { Text(v) }) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    equipmentOptions.drop(2).take(3).forEach { v -> FilterChip(selected = v in equipment, onClick = { equipment = if (v in equipment) equipment - v else equipment + v; plan = null }, label = { Text(v) }) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    equipmentOptions.drop(5).forEach { v -> FilterChip(selected = v in equipment, onClick = { equipment = if (v in equipment) equipment - v else equipment + v; plan = null }, label = { Text(v) }) }
                }
            } }
        }
        item {
            GlassCard { Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Injuries or movements to avoid")
                Text("Select any affected area. Matching exercises are excluded; this is not medical clearance.", style = MaterialTheme.typography.bodySmall)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    limitationOptions.take(3).forEach { v -> FilterChip(selected = v in limitations, onClick = { limitations = if (v in limitations) limitations - v else limitations + v; plan = null }, label = { Text(v) }) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    limitationOptions.drop(3).forEach { v -> FilterChip(selected = v in limitations, onClick = { limitations = if (v in limitations) limitations - v else limitations + v; plan = null }, label = { Text(v) }) }
                    FilterChip(selected = limitations.isEmpty(), onClick = { limitations = emptySet(); plan = null }, label = { Text("None") })
                }
            } }
        }
        item {
            Button(onClick = {
                error = ""
                val a = age.toIntOrNull()
                val h = height.toDoubleOrNull()
                val w = weight.toDoubleOrNull()
                if (a == null) { error = "Enter your age."; return@Button }
                if (height.isNotBlank() && (h == null || h !in 80.0..250.0)) { error = "Check your height."; return@Button }
                if (weight.isNotBlank() && (w == null || w !in 20.0..350.0)) { error = "Check your weight."; return@Button }
                try {
                    plan = FitnessCoachLogic.build(FitnessProfile(a, h, w, goal, level, setting, days, minutes, equipment, limitations))
                    prefs.edit().putString("age", age).putString("height", height).putString("weight", weight)
                        .putString("goal", goal).putString("level", level).putString("setting", setting)
                        .putInt("days", days).putInt("minutes", minutes)
                        .putStringSet("equipment", equipment).putStringSet("limitations", limitations).apply()
                } catch (e: Exception) { error = e.message ?: "Could not build a plan." }
            }, modifier = Modifier.fillMaxWidth()) {
                Icon(Icons.Outlined.AutoAwesome, null); Spacer(Modifier.width(8.dp)); Text("Build my personal plan")
            }
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
        }
        plan?.let { p ->
            item {
                GlassCard { Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Your weekly plan", style = MaterialTheme.typography.titleLarge)
                    Text("$days days · $minutes minutes · $level", style = MaterialTheme.typography.bodySmall)
                    p.sessions.forEachIndexed { index, session ->
                        Divider()
                        Text((index + 1).toString() + ". " + session.title)
                        Text(session.focus, style = MaterialTheme.typography.bodySmall)
                        if (session.exercises.isEmpty()) {
                            Text("No suitable exercises matched your selections. Adjust equipment or limitations, or ask a qualified physiotherapist for safe options.", color = MaterialTheme.colorScheme.error)
                        } else {
                            session.exercises.forEach { ex ->
                                Text("• " + ex.move.name + " — " + ex.sets + " sets × " + ex.reps)
                                Text("Alternative: " + ex.move.alternative, style = MaterialTheme.typography.bodySmall)
                            }
                            OutlinedButton(onClick = {
                                onStart(Plan(session.title, session.focus, session.exercises.map { it.move.name to (it.sets.toString() + "×" + it.reps) }))
                            }, modifier = Modifier.fillMaxWidth()) { Text("Start " + session.title) }
                        }
                    }
                    if (p.cardioMinutes > 0) Text("Cardio: " + p.cardioMinutes + " comfortable minutes on training days, using a pain-free option.")
                    Divider()
                    Text("Recovery"); Text(p.recoveryNote, style = MaterialTheme.typography.bodySmall)
                    Text("Nutrition"); Text(p.nutritionNote, style = MaterialTheme.typography.bodySmall)
                    Text("Safety"); Text(p.safetyNote, style = MaterialTheme.typography.bodySmall)
                    OutlinedButton(onClick = onReminders, modifier = Modifier.fillMaxWidth()) { Text("Set workout reminders") }
                } }
            }
        }
    }
}
