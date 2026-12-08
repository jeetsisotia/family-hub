package com.familyhub.app.core.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.brand.Brand

/** Persistent brand and direct access to chat on every signed-in page. */
@Composable
fun PageBrandBar(
    page: String,
    onHome: () -> Unit,
    onChats: () -> Unit,
    title: String = PageStyles.pageTitle(page),
    unreadChats: Int = 0,
    atChats: Boolean = false
) {
    val accent = PageStyles.accent(page)
    // The bar's colour runs up behind the status bar, but its content starts below it, so signal, time
    // and battery stay visible (owner, 4 Dec 2026).
    Surface(color = MaterialTheme.colorScheme.surfaceContainerLow.copy(alpha = 0.97f)) {
        Row(
            modifier = Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars).height(56.dp)
                .padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Box(
                modifier = Modifier.size(48.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .border(1.dp, accent, RoundedCornerShape(12.dp))
                    .clickable(onClickLabel = "Go to Home", role = Role.Button, onClick = onHome)
                    .semantics { contentDescription = "SARAH AI logo, go to Home" },
                contentAlignment = Alignment.Center
            ) {
                SaraMark(38.dp)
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
                color = MaterialTheme.colorScheme.onSurface,
                overflow = TextOverflow.Ellipsis,
                maxLines = 1
            )
            IconButton(
                onClick = onChats,
                modifier = Modifier.size(48.dp).semantics {
                    if (atChats) stateDescription = "Current page"
                }
            ) {
                BadgedBox(badge = {
                    if (unreadChats > 0) Badge { Text(if (unreadChats > 99) "99+" else unreadChats.toString()) }
                }) {
                    Icon(Icons.Outlined.ChatBubbleOutline, if (unreadChats == 0) "Open chat" else "Open chat, $unreadChats unread",
                        tint = MaterialTheme.colorScheme.onSurface)
                }
            }
        }
    }
}
