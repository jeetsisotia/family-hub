package com.familyhub.app.ui.chat

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassBottomSheet
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.data.remote.ChatMedia

/** What the chat attachment menu offers. Every option is working (UAT build 244: only functional options). */
enum class AttachOption(val label: String, val icon: ImageVector, val color: Color) {
    GALLERY("Gallery", Icons.Outlined.PhotoLibrary, Color(0xFF7C4DFF)),
    CAMERA("Camera", Icons.Outlined.PhotoCamera, Color(0xFFE91E63)),
    DOCUMENT("Document", Icons.Outlined.Description, Color(0xFF3F51B5)),
    LOCATION("Location", Icons.Outlined.LocationOn, Color(0xFF2E7D32)),
    CONTACT("Contact", Icons.Outlined.Person, Color(0xFF0288D1)),
    AUDIO("Audio", Icons.Outlined.Headphones, Color(0xFFEF6C00)),
    POLL("Poll", Icons.Outlined.Poll, Color(0xFF00897B)),
    GIF("GIF", Icons.Outlined.GifBox, Color(0xFFC2185B))
}

/**
 * The attachment menu as a compact, solid sheet of round coloured icons (UAT build 244: the old long list covered the
 * whole screen, was hard to read and repeated options). Camera has photo and video; Gallery has photos and videos;
 * GIF has the bundled library and the phone's own GIFs. Back, a tap outside or a swipe down closes it; the message
 * being typed and the place in the chat are kept.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AttachmentGridSheet(onDismiss: () -> Unit, onPick: (AttachOption) -> Unit) {
    GlassBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp).padding(bottom = 24.dp)) {
            AttachOption.values().toList().chunked(4).forEach { row ->
                Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
                    row.forEach { o ->
                        Column(
                            Modifier.width(80.dp).clip(RoundedCornerShape(16.dp))
                                .clickable(role = Role.Button, onClickLabel = o.label) { onPick(o) }.padding(vertical = 8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Box(Modifier.size(56.dp).clip(CircleShape).background(o.color), contentAlignment = Alignment.Center) {
                                Icon(o.icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(26.dp))
                            }
                            Text(o.label, style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(top = 6.dp),
                                maxLines = 1, textAlign = TextAlign.Center)
                        }
                    }
                }
            }
        }
    }
}

/** A small preview of a chosen photo or video (decoded off the main thread). */
@Composable
private fun MediaThumb(uri: Uri) {
    val ctx = LocalContext.current
    val mime = remember(uri) { ctx.contentResolver.getType(uri).orEmpty() }
    val bmp by produceState<ImageBitmap?>(null, uri) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            runCatching {
                val b: Bitmap? = when {
                    Build.VERSION.SDK_INT >= 29 -> ctx.contentResolver.loadThumbnail(uri, android.util.Size(320, 320), null)
                    mime.startsWith("image/") && Build.VERSION.SDK_INT >= 28 -> ImageDecoder.decodeBitmap(ImageDecoder.createSource(ctx.contentResolver, uri)) { d, info, _ ->
                        val (w, h) = ChatMedia.scaledSize(info.size.width, info.size.height, 320); d.setTargetSize(w, h)
                    }
                    mime.startsWith("image/") -> ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = 8 }) }
                    else -> null
                }
                b?.asImageBitmap()
            }.getOrNull()
        }
    }
    Box(Modifier.size(96.dp).clip(RoundedCornerShape(12.dp)).background(Color.Black.copy(alpha = 0.08f)), contentAlignment = Alignment.Center) {
        bmp?.let { Image(it, contentDescription = "Preview", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()) }
            ?: Icon(if (mime.startsWith("video/")) Icons.Outlined.Videocam else Icons.Outlined.Image, contentDescription = null)
        if (mime.startsWith("video/")) Icon(Icons.Outlined.PlayCircle, contentDescription = "Video", tint = Color.White,
            modifier = Modifier.align(Alignment.Center).size(30.dp))
    }
}

/**
 * Preview before sending: the chosen photos and videos, the photo quality (Standard, HD or Original, remembered), an
 * optional caption, and Send. Nothing is sent until Send.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MediaSendSheet(
    uris: List<Uri>,
    initialQuality: ChatMedia.PhotoQuality,
    onDismiss: () -> Unit,
    onSend: (List<Uri>, ChatMedia.PhotoQuality, String) -> Unit
) {
    val ctx = LocalContext.current
    var quality by remember { mutableStateOf(initialQuality) }
    var caption by remember { mutableStateOf("") }
    var chosen by remember(uris) { mutableStateOf(uris) }
    val hasPhoto = remember(chosen) { chosen.any { ctx.contentResolver.getType(it).orEmpty().let { m -> m.startsWith("image/") && !m.contains("gif") } } }
    GlassBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 20.dp).imePadding()) {
            Text(if (chosen.size == 1) "Send 1 item" else "Send ${chosen.size} items", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 10.dp)) {
                items(chosen, key = { it.toString() }) { u ->
                    Box {
                        MediaThumb(u)
                        if (chosen.size > 1) IconButton(
                            onClick = { chosen = chosen - u },
                            modifier = Modifier.align(Alignment.TopEnd).size(28.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.55f))
                        ) { Icon(Icons.Outlined.Close, contentDescription = "Remove", tint = Color.White, modifier = Modifier.size(16.dp)) }
                    }
                }
            }
            if (hasPhoto) {
                Text("Photo quality", style = MaterialTheme.typography.labelLarge)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 4.dp)) {
                    ChatMedia.PhotoQuality.values().forEach { q ->
                        FilterChip(selected = quality == q, onClick = { quality = q }, label = { Text(q.label) })
                    }
                }
                Text(quality.hint, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f),
                    modifier = Modifier.padding(top = 2.dp, bottom = 8.dp))
            }
            if (chosen.any { ctx.contentResolver.getType(it).orEmpty().startsWith("video/") }) {
                Text("Videos are sent as they are, up to ${ChatMedia.sizeText(ChatMedia.MAX_BYTES.toLong())} each.",
                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(bottom = 8.dp))
            }
            GlassInputField(
                value = caption, onValueChange = { if (it.length <= 1000) caption = it },
                placeholder = { Text("Add a caption (optional)") }, maxLines = 3, shape = RoundedCornerShape(18.dp),
                modifier = Modifier.fillMaxWidth()
            )
            Row(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = onDismiss) { Text("Cancel") }
                Spacer(Modifier.width(8.dp))
                Button(onClick = { onSend(chosen, quality, caption) }, enabled = chosen.isNotEmpty()) {
                    Icon(Icons.Outlined.Send, contentDescription = null, modifier = Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text("Send")
                }
            }
        }
    }
}
