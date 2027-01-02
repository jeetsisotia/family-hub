package com.familyhub.app.ui.chat

import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.familyhub.app.core.chat.Stickers
import com.familyhub.app.core.emoji.Avatar
import com.familyhub.app.core.emoji.Cutout
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.ui.common.ChoiceChips
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/** What can be made on the phone. */
internal enum class Create(val title: String, val icon: ImageVector) {
    PHOTO("Sticker from a photo", Icons.Outlined.ContentCut), GIF("GIF from photos", Icons.Outlined.Collections),
    VIDEO("GIF from a video", Icons.Outlined.Movie), AVATAR("My avatar", Icons.Outlined.Face)
}

/** The sticker page of the emoji keyboard: make one, my own, my avatar's, and the app's. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun StickerPage(uid: String, onCreate: (Create) -> Unit, onSend: (ChatPick.Picked) -> Unit, onSticker: (Stickers.Sticker) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val changes = OwnStickers.changes.intValue
    val mine by produceState(emptyList<File>(), uid, changes) { value = withContext(Dispatchers.IO) { OwnStickers.list(context, uid) } }
    val avatar by produceState<Avatar?>(null, uid, changes) { value = withContext(Dispatchers.IO) { OwnStickers.avatar(context, uid) } }
    var remove by remember { mutableStateOf<File?>(null) }
    fun send(make: () -> ChatPick.Picked) { scope.launch { withContext(Dispatchers.Default) { runCatching(make) }.onSuccess(onSend)
        .onFailure { android.widget.Toast.makeText(context, "Could not send this sticker.", android.widget.Toast.LENGTH_LONG).show() } } }

    LazyVerticalGrid(GridCells.Adaptive(76.dp), Modifier.fillMaxSize().padding(horizontal = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        items(Create.entries.size) { i -> val c = Create.entries[i]
            Column(Modifier.clip(RoundedCornerShape(18.dp)).background(MaterialTheme.colorScheme.primaryContainer).clickable { onCreate(c) }.padding(6.dp).height(70.dp),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Icon(c.icon, null, tint = MaterialTheme.colorScheme.onPrimaryContainer)
                Text(c.title, style = MaterialTheme.typography.labelSmall, textAlign = TextAlign.Center, maxLines = 3, color = MaterialTheme.colorScheme.onPrimaryContainer)
            }
        }
        items(mine.size, key = { mine[it].name }) { i -> val f = mine[i]
            val what = if (f.extension == "gif") "My GIF" else "My sticker"
            val picture by produceState<ImageBitmap?>(null, f) { value = withContext(Dispatchers.IO) { runCatching {
                android.graphics.BitmapFactory.decodeFile(f.path, android.graphics.BitmapFactory.Options().apply { inSampleSize = 2 })?.asImageBitmap() }.getOrNull() } }
            Box(Modifier.size(76.dp).clip(RoundedCornerShape(12.dp)).combinedClickable(onLongClick = { remove = f }, onLongClickLabel = "Delete") { send { OwnStickers.read(f) } }
                .semantics { contentDescription = "$what ${i + 1}" }, contentAlignment = Alignment.Center) { picture?.let { Image(it, null, Modifier.fillMaxSize()) } }
        }
        avatar?.let { a -> items(Avatar.Mood.entries.size) { i -> val m = Avatar.Mood.entries[i]
            val picture by produceState<ImageBitmap?>(null, a, m) { value = withContext(Dispatchers.Default) { OwnStickers.draw(a, m, 200).asImageBitmap() } }
            Box(Modifier.size(76.dp).clip(RoundedCornerShape(12.dp)).clickable { send { OwnStickers.avatarSticker(a, m) } }.semantics { contentDescription = "My avatar: ${m.title}" }) { picture?.let { Image(it, null, Modifier.fillMaxSize()) } }
        } }
        items(Stickers.ALL.size) { i -> val st = Stickers.ALL[i]
            Box(Modifier.clip(RoundedCornerShape(22.dp)).clickable { onSticker(st) }.padding(2.dp)) { StickerView(st, 70.dp) }
        }
    }
    remove?.let { f -> GlassDialog(onDismissRequest = { remove = null }, title = { Text("Delete it?") }, text = { Text("It is removed from your stickers on this phone. Messages already sent stay.") },
        confirmButton = { TextButton(onClick = { OwnStickers.delete(f); remove = null }) { Text("Delete", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton(onClick = { remove = null }) { Text("Keep") } }) }
}

/** The full-screen page where one is made. [onSend] also closes it. */
@Composable
internal fun CreateSticker(uid: String, what: Create, onSend: (ChatPick.Picked) -> Unit, onClose: () -> Unit) {
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            Column(Modifier.fillMaxSize().systemBarsPadding().imePadding().padding(horizontal = 14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, "Close") }
                    Text(what.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                }
                when (what) {
                    Create.PHOTO -> PhotoSticker(uid, onSend, onClose)
                    Create.GIF, Create.VIDEO -> MakeGif(uid, what == Create.VIDEO, onSend, onClose)
                    Create.AVATAR -> MakeAvatar(uid, onClose)
                }
            }
        }
    }
}

@Composable
private fun Done(busy: Boolean, can: Boolean, onSave: () -> Unit, onSend: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedButton(onClick = onSave, enabled = can && !busy, modifier = Modifier.weight(1f)) { Text("Save") }
        Button(onClick = onSend, enabled = can && !busy, modifier = Modifier.weight(1f)) { Text("Save and send") }
    }
}

@Composable
private fun ColumnScope.PhotoSticker(uid: String, onSend: (ChatPick.Picked) -> Unit, onClose: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var photo by remember { mutableStateOf<Bitmap?>(null) }
    var drawn by remember { mutableStateOf<List<Cutout.P>>(emptyList()) }
    var outline by remember { mutableStateOf<List<Cutout.P>>(emptyList()) }
    var words by remember { mutableStateOf("") }
    var edge by remember { mutableStateOf(true) }
    var wrong by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val shot = remember { File(context.cacheDir, "sarah-sticker-photo.jpg") }
    DisposableEffect(Unit) { onDispose { shot.delete() } }
    fun load(uri: Uri) { busy = true; wrong = ""; scope.launch {
        withContext(Dispatchers.IO) { runCatching { OwnStickers.photo(context, uri) } }.onSuccess { photo = it; drawn = emptyList(); outline = emptyList() }.onFailure { wrong = "Could not read this photo." }
        shot.delete(); busy = false } }
    val choose = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let(::load) }
    val shotUri = remember { ChatFileCache.uri(context, shot) }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok -> if (ok) load(shotUri) else shot.delete() }
    fun take() { runCatching { camera.launch(shotUri) }.onFailure { wrong = "No camera app found." } }
    val allow = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) take() else wrong = "The camera is not allowed. Choose a photo instead." }
    fun finish(send: Boolean) { val p = photo ?: return; busy = true; wrong = ""; scope.launch {
        try { val made = withContext(Dispatchers.Default) { OwnStickers.cutSticker(p, outline, words, edge).also { OwnStickers.save(context, uid, it) } }; if (send) onSend(made) else onClose() }
        catch (e: CancellationException) { throw e } catch (e: Exception) { wrong = e.message ?: "Could not save it." } finally { busy = false } } }

    val p = photo
    if (p != null) {
        val image = remember(p) { p.asImageBitmap() }; val ratio = p.width.toFloat() / p.height
        Text(if (outline.isEmpty()) "Draw a line round what you want to keep." else "This part is kept. Draw again to change it.", style = MaterialTheme.typography.bodyMedium)
        Box(Modifier.fillMaxWidth().weight(1f).padding(vertical = 6.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.aspectRatio(ratio, matchHeightConstraintsFirst = ratio < 1f).semantics { contentDescription = "Photo to cut" }) {
                Image(image, null, Modifier.fillMaxSize())
                Canvas(Modifier.fillMaxSize().pointerInput(p) {
                    detectDragGestures(onDragStart = { drawn = listOf(Cutout.P(it.x / size.width, it.y / size.height)) },
                        onDragEnd = { val o = Cutout.outline(drawn); drawn = emptyList(); if (Cutout.usable(o)) { outline = o; wrong = "" } else wrong = "Draw a larger circle round it, in one go." },
                        onDragCancel = { drawn = emptyList() }) { c, _ -> c.consume(); drawn = drawn + Cutout.P(c.position.x / size.width, c.position.y / size.height) }
                }) {
                    fun path(o: List<Cutout.P>, close: Boolean) = Path().apply { o.forEachIndexed { i, q -> if (i == 0) moveTo(q.x * size.width, q.y * size.height) else lineTo(q.x * size.width, q.y * size.height) }; if (close) close() }
                    val shown = drawn.ifEmpty { outline }
                    if (shown.size > 1) { val way = path(shown, drawn.isEmpty())
                        if (drawn.isEmpty()) drawPath(Path().apply { fillType = androidx.compose.ui.graphics.PathFillType.EvenOdd; addRect(androidx.compose.ui.geometry.Rect(0f, 0f, size.width, size.height)); addPath(way) }, Color.Black.copy(alpha = 0.6f))
                        drawPath(way, Color.White, style = Stroke(4.dp.toPx())) }
                }
            }
        }
        Column(Modifier.heightIn(max = 250.dp).verticalScroll(rememberScrollState())) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AssistChip(onClick = { outline = Cutout.circle(p.width, p.height) }, label = { Text("Circle") })
                AssistChip(onClick = { outline = Cutout.whole() }, label = { Text("Whole photo") })
                FilterChip(selected = edge, onClick = { edge = !edge }, label = { Text("White edge") })
            }
            GlassInputField(words, { words = it.take(40) }, label = { Text("Words or emojis on it (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        }
    }
    if (wrong.isNotEmpty()) Text(wrong, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    if (p != null) Done(busy, outline.isNotEmpty(), { finish(false) }, { finish(true) })
    else Column(Modifier.padding(vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("The sticker is made on this phone. The photo is not uploaded.", style = MaterialTheme.typography.bodyMedium)
        Button(onClick = { choose.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("Choose a photo") }
        OutlinedButton(onClick = { if (androidx.core.content.ContextCompat.checkSelfPermission(context, android.Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED) take()
            else allow.launch(android.Manifest.permission.CAMERA) }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("Take a photo") }
    }
}

@Composable
private fun ColumnScope.MakeGif(uid: String, video: Boolean, onSend: (ChatPick.Picked) -> Unit, onClose: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var uris by remember { mutableStateOf<List<Uri>>(emptyList()) }
    var total by remember { mutableLongStateOf(0L) }
    var from by remember { mutableFloatStateOf(0f) }
    var seconds by remember { mutableIntStateOf(2) }
    var speed by remember { mutableStateOf("Normal") }
    var words by remember { mutableStateOf("") }
    var made by remember { mutableStateOf<ChatPick.Picked?>(null) }
    var wrong by remember { mutableStateOf("") }
    var job by remember { mutableStateOf<Job?>(null) }
    val photos = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(20)) { if (it.isNotEmpty()) { uris = it; made = null; wrong = "" } }
    val clip = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { u -> if (u != null) scope.launch {
        total = withContext(Dispatchers.IO) { runCatching { OwnStickers.videoMillis(context, u) }.getOrDefault(0L) }
        if (total < 200) wrong = "Could not read this video." else { uris = listOf(u); from = 0f; made = null; wrong = "" } } }
    fun make() { wrong = ""; job = scope.launch {
        try { made = withContext(Dispatchers.Default) { val go = { ensureActive() }
            if (video) OwnStickers.gif(OwnStickers.videoFrames(context, uris[0], from.toLong(), minOf(seconds * 1000L, total - from.toLong()), go).ifEmpty { error("Could not read this video.") }, 10, words, 320, go)
            else OwnStickers.gif(uris.map { go(); OwnStickers.photo(context, it, 400) }, when (speed) { "Slow" -> 100; "Fast" -> 20; else -> 50 }, words, 360, go) } }
        catch (e: CancellationException) { throw e } catch (e: Exception) { wrong = e.message ?: "Could not make this GIF." } catch (e: OutOfMemoryError) { wrong = "This phone has too little memory for this GIF. Use fewer pictures." } finally { job = null } } }
    fun finish(send: Boolean) { val g = made ?: return; scope.launch {
        withContext(Dispatchers.IO) { runCatching { OwnStickers.save(context, uid, g) } }.onSuccess { if (send) onSend(g) else onClose() }.onFailure { wrong = it.message ?: "Could not save it." } } }

    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("The GIF is made on this phone. Nothing is uploaded until you send it.", style = MaterialTheme.typography.bodyMedium)
        OutlinedButton(onClick = { if (video) clip.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly)) else photos.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
            enabled = job == null, modifier = Modifier.fillMaxWidth()) { Text(if (video) { if (uris.isEmpty()) "Choose a video" else "Choose another video" } else if (uris.isEmpty()) "Choose 2 to 20 photos" else "${uris.size} photos chosen. Change") }
        if (uris.isNotEmpty()) {
            if (video) {
                Text("Start at ${"%.1f".format(java.util.Locale.US, from / 1000)} s of ${"%.1f".format(java.util.Locale.US, total / 1000f)} s", style = MaterialTheme.typography.bodyMedium)
                Slider(from, { from = it; made = null }, valueRange = 0f..maxOf(1f, (total - 200).toFloat()), enabled = job == null, modifier = Modifier.semantics { contentDescription = "Start of the GIF" })
                ChoiceChips(listOf("1 s", "2 s", "3 s"), "$seconds s", onSelect = { if (it.isNotEmpty() && job == null) { seconds = it.take(1).toInt(); made = null } })
            } else ChoiceChips(listOf("Slow", "Normal", "Fast"), speed, onSelect = { if (it.isNotEmpty() && job == null) { speed = it; made = null } })
            GlassInputField(words, { words = it.take(40); made = null }, enabled = job == null, label = { Text("Words or emojis on it (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            if (job != null) { LinearProgressIndicator(Modifier.fillMaxWidth()); TextButton(onClick = { job?.cancel() }) { Text("Stop") } }
            else if (made == null) Button(onClick = ::make, enabled = video || uris.size >= 2, modifier = Modifier.fillMaxWidth()) { Text(if (!video && uris.size < 2) "Choose at least 2 photos" else "Make the GIF") }
        }
        made?.let { g -> GifPreview(g) }
        if (wrong.isNotEmpty()) Text(wrong, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
    }
    if (made != null) Done(job != null, true, { finish(false) }, { finish(true) })
}

@Composable
private fun GifPreview(g: ChatPick.Picked) {
    val size = Modifier.width(240.dp).aspectRatio(g.w.toFloat() / maxOf(1, g.h)).clip(RoundedCornerShape(12.dp)).semantics { contentDescription = "Your GIF" }
    val moving = remember(g) { if (Build.VERSION.SDK_INT >= 28) runCatching { android.graphics.ImageDecoder.decodeDrawable(android.graphics.ImageDecoder.createSource(java.nio.ByteBuffer.wrap(g.bytes))) }.getOrNull() else null }
    DisposableEffect(moving) { (moving as? android.graphics.drawable.Animatable)?.start(); onDispose { (moving as? android.graphics.drawable.Animatable)?.stop() } }
    if (moving != null) AndroidView(factory = { android.widget.ImageView(it) }, update = { it.setImageDrawable(moving) }, modifier = size)
    else remember(g) { android.graphics.BitmapFactory.decodeByteArray(g.bytes, 0, g.bytes.size)?.asImageBitmap() }?.let { Image(it, null, size) }
}

@Composable
private fun ColumnScope.MakeAvatar(uid: String, onClose: () -> Unit) {
    val context = LocalContext.current
    var a by remember { mutableStateOf(OwnStickers.avatar(context, uid) ?: Avatar()) }
    var mood by remember { mutableStateOf(Avatar.Mood.HAPPY) }
    var wrong by remember { mutableStateOf("") }
    val picture = remember(a, mood) { OwnStickers.draw(a, mood, 400).asImageBitmap() }
    Image(picture, "Your avatar", Modifier.size(190.dp).align(Alignment.CenterHorizontally).clickable(onClickLabel = "Another face") { mood = Avatar.Mood.entries[(mood.ordinal + 1) % Avatar.Mood.entries.size] })
    Text("Tap the picture for another face.", style = MaterialTheme.typography.labelSmall, modifier = Modifier.align(Alignment.CenterHorizontally))
    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(top = 6.dp)) {
        Avatar.Part.entries.forEach { part ->
            Text(part.title, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
            ChoiceChips(part.names, part.names[a[part]], onSelect = { n -> if (n.isNotEmpty()) a = a.with(part, part.names.indexOf(n)) }, scroll = true)
        }
    }
    if (wrong.isNotEmpty()) Text(wrong, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
    Button(onClick = { runCatching { OwnStickers.setAvatar(context, uid, a) }.onSuccess { onClose() }.onFailure { wrong = "Could not save it on this phone." } }, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) { Text("Save my avatar") }
}
