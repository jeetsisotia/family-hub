package com.familyhub.app.core.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Apps
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.brand.Brand

/**
 * Android counterpart of the fixed SARAH AI web navigation shell.
 * The original circuit-S artwork is retained and outlined with each page's
 * approved accent. Home and the app library remain reachable on chat detail pages.
 */
@Composable
fun PageBrandBar(page: String, onHome: () -> Unit, onApps: () -> Unit) {
    val accent = PageStyles.accent(page)
    val title = when (page) {
        "ai" -> "Assistant"
        "apps" -> "App Hub"
        "chat" -> "Chat"
        "plan" -> "Calendar"
        "money" -> "Money"
        "docs" -> "Documents"
        "trips" -> "Travel"
        "tools" -> "Utilities"
        "inbox" -> "Family Inbox"
        "home" -> "Home"
        else -> page.replaceFirstChar { it.uppercase() }
    }
    Surface(color = MaterialTheme.colorScheme.surfaceContainerLow.copy(alpha = 0.97f)) {
        Row(
            modifier = Modifier.fillMaxWidth().height(52.dp)
                .background(accent.copy(alpha = 0.06f))
                .padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Box(
                modifier = Modifier.size(38.dp)
                    .border(1.dp, accent, RoundedCornerShape(10.dp))
                    .clickable(onClick = onHome),
                contentAlignment = Alignment.Center
            ) {
                SaraMark(34.dp)
            }
            Text(
                Brand.NAME,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
                fontWeight = FontWeight.Bold,
                maxLines = 1
            )
            Box(
                modifier = Modifier.width(2.dp).height(18.dp).background(accent)
            )
            Text(
                title,
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.labelLarge,
                color = accent,
                overflow = TextOverflow.Ellipsis,
                maxLines = 1
            )
            IconButton(onClick = onHome, modifier = Modifier.size(38.dp)) {
                Icon(Icons.Outlined.Home, contentDescription = "Go to Home", tint = accent)
            }
            IconButton(onClick = onApps, modifier = Modifier.size(38.dp)) {
                Icon(Icons.Outlined.Apps, contentDescription = "Open app library", tint = accent)
            }
        }
    }
}
