package com.familyhub.app.ui.money

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.money.Accuracy
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar

/** Accuracy check: everything that can make balances or card figures wrong, most important first, each with a fix. */
@Composable
fun AccuracyScreen(env: AppEnv) {
    val issues = remember(env.data) { Accuracy.check(env.data["items"].orEmpty(), env.data["expenses"].orEmpty()) }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Accuracy check", env.onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                GlassCard(strong = true) {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(if (issues.isEmpty()) Icons.Outlined.Verified else Icons.Outlined.FactCheck, null,
                            tint = if (issues.isEmpty()) Color(0xFF30D158) else MaterialTheme.colorScheme.primary, modifier = Modifier.size(32.dp))
                        Spacer(Modifier.width(12.dp))
                        Column {
                            Text(if (issues.isEmpty()) "Everything matches" else "${issues.size} things to fix", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                            Text(if (issues.isEmpty()) "Balances, cards and entries look consistent." else "Fix the red ones first: they change your balances.",
                                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            items(issues) { i ->
                GlassCard(onClick = { env.navigate(i.route) }) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(when (i.severity) { 1 -> Icons.Outlined.ErrorOutline; 2 -> Icons.Outlined.WarningAmber; else -> Icons.Outlined.Info }, null,
                            tint = when (i.severity) { 1 -> Color(0xFFFF453A); 2 -> Color(0xFFFF9F0A); else -> MaterialTheme.colorScheme.onSurfaceVariant })
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(i.title, fontWeight = FontWeight.SemiBold)
                            Text(i.detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Icon(Icons.Outlined.ChevronRight, null)
                    }
                }
            }
            item {
                Text("Tip: connect Gmail or import bank and card statements regularly. Each import also records what the bank reported, so ALZÉRA can tell you when it differs.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
