package com.familyhub.app.ui.chat

import android.content.Context
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Backspace
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import com.familyhub.app.core.emoji.EmojiCatalog
import com.familyhub.app.core.emoji.EmojiCatalog.Group
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** The emojis this phone can draw, found once per start of the app. */
internal object PhoneEmojis {
    @Volatile var ready: EmojiCatalog? = null; private set
    suspend fun load(ctx: Context): EmojiCatalog = ready ?: withContext(Dispatchers.Default) {
        val paint = android.graphics.Paint()
        ctx.applicationContext.assets.open("emoji/names.tsv").bufferedReader().useLines { EmojiCatalog.read(it) }
            .only { androidx.core.graphics.PaintCompat.hasGlyph(paint, it) }.also { ready = it }
    }
}

private val GROUP_ICONS: Map<Group, ImageVector> = mapOf(Group.PEOPLE to Icons.Outlined.EmojiEmotions, Group.ANIMALS to Icons.Outlined.Pets, Group.FOOD to Icons.Outlined.Fastfood,
    Group.ACTIVITY to Icons.Outlined.SportsSoccer, Group.TRAVEL to Icons.Outlined.DirectionsCar, Group.OBJECTS to Icons.Outlined.Lightbulb, Group.SYMBOLS to Icons.Outlined.FavoriteBorder, Group.FLAGS to Icons.Outlined.Flag)

private enum class Page { EMOJI, STICKERS, GIFS }

/**
 * The emoji keyboard of the chat: search on top, rows that scroll sideways, the groups below. A long press shows the skin tones; the one
 * picked stays for that emoji. [onDelete] and [onKeyboard] are null where only one emoji is picked (a reaction); then there are also no
 * stickers and GIFs.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun EmojiKeyboard(onPick: (String) -> Unit, onDelete: (() -> Unit)? = null, onKeyboard: (() -> Unit)? = null,
    onCreate: ((Create) -> Unit)? = null, stickers: (@Composable () -> Unit)? = null, gifs: (@Composable () -> Unit)? = null) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val catalog by produceState(PhoneEmojis.ready) { value = PhoneEmojis.load(context) }
    val recent = remember { ChatPrefs.recentEmojis(context) }      // stays as it was opened, so nothing moves under the finger
    var query by remember { mutableStateOf("") }
    var page by remember { mutableStateOf(Page.EMOJI) }
    var toned by remember { mutableIntStateOf(0) }                 // counts picked tones, to draw them again
    var choosing by remember { mutableStateOf<EmojiCatalog.Emoji?>(null) }
    val grid = rememberLazyGridState()
    val sections = remember(catalog) { catalog?.let { c -> Group.entries.map { it to c.group(it) }.filter { it.second.isNotEmpty() } }.orEmpty() }
    val starts = remember(sections) { sections.runningFold(recent.size) { at, s -> at + s.second.size } }
    fun pick(e: String) { choosing = null; onPick(e) }

    Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))) {
        if (page == Page.EMOJI) Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(query, { query = it.take(48) }, singleLine = true, shape = RoundedCornerShape(24.dp),
            placeholder = { Text("Search emoji, in English or Hindi") }, leadingIcon = { Icon(Icons.Outlined.Search, null) },
            trailingIcon = if (query.isEmpty()) null else ({ IconButton(onClick = { query = "" }) { Icon(Icons.Outlined.Close, "Clear search") } }),
            modifier = Modifier.weight(1f).semantics { contentDescription = "Search emoji" })
            if (onCreate != null) Box {
                var menu by remember { mutableStateOf(false) }
                TextButton(onClick = { menu = true }) { Icon(Icons.Outlined.AddReaction, null); Spacer(Modifier.width(4.dp)); Text("Create") }
                DropdownMenu(menu, { menu = false }) { Create.entries.forEach { c -> DropdownMenuItem(text = { Text(c.title) }, leadingIcon = { Icon(c.icon, null) }, onClick = { menu = false; onCreate(c) }) } }
            }
        }
        Box(Modifier.fillMaxWidth().height(208.dp)) {
            val c = catalog
            when {
                page == Page.STICKERS && stickers != null -> stickers()
                page == Page.GIFS && gifs != null -> gifs()
                c == null -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                query.isNotBlank() -> {
                    // The family's own words first (chai, diwali), then every emoji by name.
                    val found = remember(query, c) { (ChatEmojiLookup.search(query).mapNotNull { c.find(it) } + c.search(query)).distinct() }
                    if (found.isEmpty()) Text("No matching emoji", Modifier.padding(16.dp))
                    else LazyHorizontalGrid(GridCells.Fixed(4), Modifier.fillMaxSize(), contentPadding = PaddingValues(horizontal = 6.dp)) {
                        items(found, key = { it.text }) { e -> Key(context, e, toned, { pick(it) }) { choosing = e } }
                    }
                }
                else -> LazyHorizontalGrid(GridCells.Fixed(4), Modifier.fillMaxSize(), state = grid, contentPadding = PaddingValues(horizontal = 6.dp)) {
                    items(recent.size) { i -> Cell(recent[i], recent[i], { pick(recent[i]) }, null) }
                    sections.forEach { (g, list) -> items(list, key = { "${g.ordinal}:${it.text}" }) { e -> Key(context, e, toned, { pick(it) }) { choosing = e } } }
                }
            }
            choosing?.let { e ->
                Popup(alignment = Alignment.TopCenter, onDismissRequest = { choosing = null }, properties = PopupProperties(focusable = true)) {
                    Surface(shape = RoundedCornerShape(18.dp), shadowElevation = 8.dp) {
                        Row(Modifier.padding(6.dp)) {
                            (listOf(e.text) + e.tones).forEachIndexed { i, t ->
                                Cell(t, if (i == 0) e.name else "${e.name}, skin tone $i of 5", { ChatPrefs.setTone(context, e.text, t); toned++; pick(t) }, null)
                            }
                        }
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().height(48.dp), verticalAlignment = Alignment.CenterVertically) {
            if (onKeyboard != null) TextButton(onClick = onKeyboard, modifier = Modifier.semantics { contentDescription = "Back to the letters" }) { Text("ABC") }
            val at by remember(starts) { derivedStateOf { val i = grid.firstVisibleItemIndex; if (i < recent.size) -1 else starts.indexOfLast { it <= i }.coerceIn(0, maxOf(0, sections.size - 1)) } }
            LazyRow(Modifier.weight(1f)) {
                if (stickers != null) item { Tab(Icons.Outlined.StickyNote2, "Stickers", page == Page.STICKERS) { page = Page.STICKERS } }
                if (gifs != null) item { Tab(Icons.Outlined.GifBox, "GIFs", page == Page.GIFS) { page = Page.GIFS } }
                fun go(i: Int) { page = Page.EMOJI; query = ""; scope.launch { grid.scrollToItem(i) } }
                if (recent.isNotEmpty()) item { Tab(Icons.Outlined.Schedule, "Recently used", page == Page.EMOJI && query.isBlank() && at == -1) { go(0) } }
                items(sections.size) { i -> val g = sections[i].first
                    Tab(GROUP_ICONS.getValue(g), g.title, page == Page.EMOJI && query.isBlank() && at == i) { go(starts[i]) } }
            }
            if (onDelete != null) IconButton(onClick = onDelete) { Icon(Icons.AutoMirrored.Outlined.Backspace, "Delete last character") }
        }
    }
}

@Composable
private fun Key(context: Context, e: EmojiCatalog.Emoji, toned: Int, onPick: (String) -> Unit, onTones: () -> Unit) {
    val shown = remember(e, toned) { if (e.tones.isEmpty()) e.text else ChatPrefs.tone(context, e.text).takeIf { it in e.tones } ?: e.text }
    Cell(shown, e.name, { onPick(shown) }, if (e.tones.isEmpty()) null else onTones)
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Cell(text: String, name: String, onClick: () -> Unit, onLong: (() -> Unit)?) {
    Box(Modifier.size(48.dp).clip(RoundedCornerShape(12.dp)).combinedClickable(onClick = onClick, onLongClick = onLong, onLongClickLabel = if (onLong == null) null else "Skin tones")
        .semantics { contentDescription = name }, contentAlignment = Alignment.Center) { Text(text, fontSize = 30.sp, maxLines = 1, softWrap = false) }
}

@Composable
private fun Tab(icon: ImageVector, title: String, on: Boolean, onClick: () -> Unit) {
    Box(Modifier.size(44.dp).clip(CircleShape).background(if (on) MaterialTheme.colorScheme.onSurface.copy(alpha = 0.12f) else androidx.compose.ui.graphics.Color.Transparent)
        .clickable(onClick = onClick).semantics { selected = on }, contentAlignment = Alignment.Center) { Icon(icon, title, Modifier.size(22.dp)) }
}
