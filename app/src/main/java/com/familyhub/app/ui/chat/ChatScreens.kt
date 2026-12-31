package com.familyhub.app.ui.chat

import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.draw.shadow
import androidx.compose.foundation.border
import com.familyhub.app.core.theme.GlassBottomSheet
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassInputField
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import java.io.File
import java.util.UUID
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import java.io.ByteArrayOutputStream
import java.util.concurrent.atomic.AtomicBoolean
import android.widget.Toast
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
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
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.ChatRepository
import com.familyhub.app.data.remote.ChatRepository.Chat
import com.familyhub.app.data.remote.ChatRepository.Message
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.calls.CallButtons
import com.familyhub.app.ui.common.PersonAvatar
import com.familyhub.app.ui.common.ScreenTopBar
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/** Things kept only on this phone: pinned, muted and archived chats, starred and hidden messages, drafts. */
object ChatPrefs {
    private const val P = "family_hub_chat"
    private fun prefs(ctx: Context): android.content.SharedPreferences =
        ChatLocalPreferences.forUid(ctx, com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.uid.orEmpty())
    fun scopedChat(familyId: String, chatId: String): String = ChatLocalKeys.conversation(familyId, chatId)
    /** The disappearing timer last seen in each chat, so the chat list hides previews of vanished messages. */
    fun timer(ctx: Context, chatId: String): Long = prefs(ctx).getLong("dt_$chatId", 0L)
    fun setTimer(ctx: Context, chatId: String, ms: Long) = prefs(ctx).edit().putLong("dt_$chatId", ms).apply()
    private fun set(ctx: Context, key: String): Set<String> = prefs(ctx).getStringSet(key, emptySet()).orEmpty()
    private fun toggle(ctx: Context, key: String, value: String) {
        val s = set(ctx, key).toMutableSet()
        if (!s.add(value)) s.remove(value)
        prefs(ctx).edit().putStringSet(key, s).apply()
        seenTick.intValue++
    }
    /** The photo quality last chosen when sending (Standard, HD or Original). */
    fun photoQuality(ctx: Context): String = prefs(ctx).getString("photo_quality", "STANDARD") ?: "STANDARD"
    fun setPhotoQuality(ctx: Context, q: String) = prefs(ctx).edit().putString("photo_quality", q).apply()
    fun pinned(ctx: Context) = set(ctx, "pinned")
    fun muted(ctx: Context) = set(ctx, "muted")
    fun archived(ctx: Context) = set(ctx, "archived")
    fun starred(ctx: Context) = set(ctx, "starred")
    fun hidden(ctx: Context) = set(ctx, "hidden")
    fun togglePinned(ctx: Context, id: String) = toggle(ctx, "pinned", id)
    fun toggleMuted(ctx: Context, id: String) = toggle(ctx, "muted", id)
    fun toggleArchived(ctx: Context, id: String) = toggle(ctx, "archived", id)
    fun toggleStarred(ctx: Context, id: String) = toggle(ctx, "starred", id)
    fun hide(ctx: Context, id: String) { if (id !in hidden(ctx)) toggle(ctx, "hidden", id) }
    /** Whether others see "typing…" while this person types (on by default). */
    fun shareTyping(ctx: Context): Boolean = prefs(ctx).getBoolean("shareTyping", true)
    fun setShareTyping(ctx: Context, on: Boolean) = prefs(ctx).edit().putBoolean("shareTyping", on).apply()
    fun draft(ctx: Context, chatId: String): String = prefs(ctx).getString("draft_$chatId", "").orEmpty()
    fun saveDraft(ctx: Context, chatId: String, text: String) = prefs(ctx).edit().putString("draft_$chatId", text).apply()
    fun recentEmojis(ctx: Context): List<String> = prefs(ctx).getString("recentEmoji", "").orEmpty().split('\u0001').filter { it.isNotBlank() }
    fun useEmoji(ctx: Context, e: String) {
        val list = (listOf(e) + recentEmojis(ctx).filter { it != e }).take(24)
        prefs(ctx).edit().putString("recentEmoji", list.joinToString("\u0001")).apply()
    }

    /** Changes whenever a chat is read here, so the Chats tab count updates. */
    val seenTick = mutableIntStateOf(0)

    fun seenAt(ctx: Context, chatId: String): Long = prefs(ctx).getLong("seen_$chatId", 0L)

    /** Remembers that this chat was read here up to [at] (server time of the newest message shown). */
    fun markSeen(ctx: Context, chatId: String, at: Long) {
        if (at <= seenAt(ctx, chatId)) return
        prefs(ctx).edit().putLong("seen_$chatId", at).apply()
        seenTick.intValue++
    }

    /** From when the Chats tab count starts: the first time this version ran, so old history is not counted as new. */
    private fun countSince(ctx: Context): Long {
        val p = prefs(ctx)
        val since = p.getLong("badge_since", 0L)
        if (since > 0L) return since
        val now = System.currentTimeMillis()
        p.edit().putLong("badge_since", now).apply()
        return now
    }

    /** How many chats (not muted or archived) have a newer message from someone else than was read on this phone. */
    fun unreadChats(ctx: Context, chats: List<Chat>, uid: String, familyId: String): Int {
        if (chats.isEmpty() || uid.isBlank()) return 0
        val since = countSince(ctx)
        val muted = muted(ctx)
        val archived = archived(ctx)
        return chats.count { c ->
            val scoped = scopedChat(familyId, c.id)
            c.lastSenderUid.isNotBlank() && c.lastSenderUid != uid && scoped !in muted && scoped !in archived &&
                c.lastAt > maxOf(seenAt(ctx, scoped), since)
        }
    }
}

private val QUICK = listOf("👍", "❤️", "😂", "😮", "😢", "🙏")

private fun timeText(t: Long): String = if (t <= 0) "" else SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(t))

private fun dayText(t: Long): String {
    val c = Calendar.getInstance()
    val today = c.apply { set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis
    return when {
        t >= today -> "Today"
        t >= today - 86_400_000L -> "Yesterday"
        else -> SimpleDateFormat("EEE, d MMM yyyy", Locale.getDefault()).format(Date(t))
    }
}

private fun listTime(t: Long): String {
    if (t <= 0) return ""
    val c = Calendar.getInstance().apply { set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }
    return if (t >= c.timeInMillis) timeText(t) else SimpleDateFormat("d MMM", Locale.getDefault()).format(Date(t))
}

/** Only emojis (up to six), shown large like other messengers do. */
fun isEmojiOnly(text: String): Boolean {
    val t = text.trim()
    if (t.isEmpty() || t.length > 24) return false
    var count = 0
    var i = 0
    while (i < t.length) {
        val cp = t.codePointAt(i)
        val isJoiner = cp == 0x200D || cp == 0xFE0F || cp in 0x1F3FB..0x1F3FF
        val isEmoji = cp in 0x1F000..0x1FAFF || cp in 0x2600..0x27BF || cp in 0x2B00..0x2BFF || cp == 0x2764
        if (!isEmoji && !isJoiner && !Character.isWhitespace(cp)) return false
        if (isEmoji) count++
        i += Character.charCount(cp)
    }
    return count in 1..6
}

private fun chatTitle(c: Chat, env: AppEnv): String =
    if (c.id == ChatRepository.FAMILY_CHAT) env.family.name.ifBlank { "Family" }
    else env.members.firstOrNull { it.uid in c.memberUids && it.uid != env.uid }?.name ?: "Chat"

// ---------------------------------------------------------------- chat list

@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
@Composable
fun ChatListScreen(env: AppEnv, onOpen: (String) -> Unit) {
    val access by com.familyhub.app.family.AccessState.flow.collectAsState()
    if (!access.canSee("chat")) { com.familyhub.app.ui.modules.NoAccessScreen("Chats", null); return }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val chats by remember(env.familyId, env.uid) { ChatRepository.observeChats(env.familyId, env.uid) }.collectAsState(initial = null)
    var prefsTick by remember(env.uid, env.familyId) { mutableIntStateOf(0) }
    val pinned = remember(env.uid, env.familyId, prefsTick) { ChatPrefs.pinned(context) }
    val muted = remember(env.uid, env.familyId, prefsTick) { ChatPrefs.muted(context) }
    val archived = remember(env.uid, env.familyId, prefsTick) { ChatPrefs.archived(context) }
    fun chatLocalKey(id: String) = ChatPrefs.scopedChat(env.familyId, id)
    var showArchived by remember { mutableStateOf(false) }
    var newChat by remember { mutableStateOf(false) }
    var menuFor by remember(env.uid, env.familyId) { mutableStateOf<Chat?>(null) }
    var query by remember { mutableStateOf("") }

    // Messages seen here are not notified again later.
    LaunchedEffect(chats, env.familyId, env.uid) { com.familyhub.app.work.ChatWorker.markSeen(context, env.familyId) }
    // The family group chat is created the first time someone opens Chats.
    LaunchedEffect(env.familyId) {
        try { ChatRepository.ensureChat(env.familyId, ChatRepository.FAMILY_CHAT, emptyList(), env.uid) } catch (e: Exception) { }
    }

    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Chats", onBack = null) {
            IconButton(onClick = { env.navigate("calls") }) { Icon(Icons.Outlined.Call, contentDescription = "Calls (Beta)") }
            IconButton(onClick = { newChat = true }) { Icon(Icons.Outlined.Edit, contentDescription = "New chat") }
        }
        com.familyhub.app.core.theme.GlassSearchField(
            value = query, onValueChange = { query = it }, placeholder = "Search chats",
            modifier = Modifier.padding(horizontal = 16.dp)
        )
        val list = chats
        when {
            list == null -> com.familyhub.app.core.theme.LoadingState(rows = 3)
            else -> {
                val visible = list.filter { query.isBlank() || chatTitle(it, env).contains(query, true) || it.lastText.contains(query, true) }
                val active = visible.filter { chatLocalKey(it.id) !in archived }.sortedWith(compareByDescending<Chat> { chatLocalKey(it.id) in pinned }.thenByDescending { it.lastAt })
                val old = visible.filter { chatLocalKey(it.id) in archived }
                LazyColumn(contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 120.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (active.isEmpty()) item {
                        if (query.isBlank()) {
                            com.familyhub.app.core.theme.EmptyState(
                                icon = Icons.Outlined.ChatBubbleOutline,
                                title = "No chats yet",
                                message = "Message the whole family, or tap the pencil to chat with one person.",
                                actionLabel = "Open family chat",
                                onAction = { onOpen(ChatRepository.FAMILY_CHAT) }
                            )
                        } else {
                            com.familyhub.app.core.theme.EmptyState(
                                icon = Icons.Outlined.Search,
                                title = "No results",
                                message = "Search looks at chat names and each chat's latest message on this phone, not the whole history."
                            )
                        }
                    }
                    items(active, key = { it.id }) { c ->
                        SwipeChat(
                            pinned = chatLocalKey(c.id) in pinned,
                            archived = false,
                            onPin = { ChatPrefs.togglePinned(context, chatLocalKey(c.id)); prefsTick++ },
                            onArchive = { ChatPrefs.toggleArchived(context, chatLocalKey(c.id)); prefsTick++ }
                        ) {
                            ChatRow(env, c, chatLocalKey(c.id) in pinned, chatLocalKey(c.id) in muted, onClick = { onOpen(c.id) }, onLong = { menuFor = c })
                        }
                    }
                    if (old.isNotEmpty()) {
                        item {
                            TextButton(onClick = { showArchived = !showArchived }) {
                                Icon(Icons.Outlined.Archive, null); Spacer(Modifier.width(6.dp)); Text("Archived (${old.size})")
                            }
                        }
                        if (showArchived) items(old, key = { "a_" + it.id }) { c ->
                            SwipeChat(
                                pinned = chatLocalKey(c.id) in pinned,
                                archived = true,
                                onPin = { ChatPrefs.togglePinned(context, chatLocalKey(c.id)); prefsTick++ },
                                onArchive = { ChatPrefs.toggleArchived(context, chatLocalKey(c.id)); prefsTick++ }
                            ) {
                                ChatRow(env, c, false, chatLocalKey(c.id) in muted, onClick = { onOpen(c.id) }, onLong = { menuFor = c })
                            }
                        }
                    }
                    item {
                        Text(
                            "Messages are protected by the family's access rules and Google's encryption in transit and at rest. " +
                                "They are not end-to-end encrypted. Direct chats can be read only by their two people.",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f),
                            modifier = Modifier.padding(top = 12.dp)
                        )
                    }
                }
            }
        }
    }

    menuFor?.let { c ->
        GlassDialog(
            onDismissRequest = { menuFor = null },
            title = { Text(chatTitle(c, env)) },
            text = {
                Column {
                    TextButton(onClick = { ChatPrefs.togglePinned(context, chatLocalKey(c.id)); prefsTick++; menuFor = null }) { Text(if (chatLocalKey(c.id) in pinned) "Unpin" else "Pin to top") }
                    TextButton(onClick = { ChatPrefs.toggleMuted(context, chatLocalKey(c.id)); prefsTick++; menuFor = null }) { Text(if (chatLocalKey(c.id) in muted) "Unmute" else "Mute notifications") }
                    TextButton(onClick = { ChatPrefs.toggleArchived(context, chatLocalKey(c.id)); prefsTick++; menuFor = null }) { Text(if (chatLocalKey(c.id) in archived) "Unarchive" else "Archive") }
                }
            },
            confirmButton = { TextButton(onClick = { menuFor = null }) { Text("Close") } }
        )
    }

    if (newChat) {
        val others = env.members.filter { it.status == "ACTIVE" && it.uid != env.uid }
        GlassDialog(
            onDismissRequest = { newChat = false },
            title = { Text("New chat") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    TextButton(onClick = { newChat = false; onOpen(ChatRepository.FAMILY_CHAT) }) { Text("Family group: everyone") }
                    if (others.isEmpty()) Text("Nobody else has joined the family yet.", style = MaterialTheme.typography.bodySmall)
                    others.forEach { m ->
                        TextButton(onClick = {
                            newChat = false
                            val id = ChatRepository.directId(env.uid, m.uid)
                            scope.launch {
                                try {
                                    ChatRepository.ensureChat(env.familyId, id, listOf(env.uid, m.uid), env.uid)
                                    onOpen(id)
                                } catch (e: Exception) {
                                    Toast.makeText(context, "Could not start the chat: ${e.message}", Toast.LENGTH_LONG).show()
                                }
                            }
                        }) {
                            PersonAvatar(name = m.name, photoData = m.photoData, photoUrl = m.photoUrl, size = 28.dp)
                            Spacer(Modifier.width(8.dp)); Text(m.name)
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { newChat = false }) { Text("Cancel") } }
        )
    }
}

/** Swipe right to pin or unpin, left to archive or unarchive (the row springs back afterwards). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SwipeChat(
    pinned: Boolean,
    archived: Boolean,
    onPin: () -> Unit,
    onArchive: () -> Unit,
    content: @Composable () -> Unit
) {
    val tick = com.familyhub.app.core.theme.rememberTick()
    val state = rememberSwipeToDismissBoxState(
        confirmValueChange = { v ->
            when (v) {
                SwipeToDismissBoxValue.StartToEnd -> { tick(); onPin() }
                SwipeToDismissBoxValue.EndToStart -> { tick(); onArchive() }
                SwipeToDismissBoxValue.Settled -> Unit
            }
            false
        }
    )
    SwipeToDismissBox(
        state = state,
        backgroundContent = {
            // Nothing behind the row until it is actually swiped (the rows are see-through glass).
            if (state.dismissDirection != SwipeToDismissBoxValue.Settled) {
                val toEnd = state.dismissDirection == SwipeToDismissBoxValue.StartToEnd
                val color = if (toEnd) Color(0xFFFF9F0A) else Color(0xFF8E8E93)
                Row(
                    modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(18.dp)).background(color).padding(horizontal = 20.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = if (toEnd) Arrangement.Start else Arrangement.End
                ) {
                    Icon(if (toEnd) Icons.Outlined.PushPin else Icons.Outlined.Archive, contentDescription = null, tint = Color.White)
                    Spacer(Modifier.width(8.dp))
                    Text(
                        if (toEnd) (if (pinned) "Unpin" else "Pin") else (if (archived) "Unarchive" else "Archive"),
                        color = Color.White, fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }
    ) { content() }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun ChatRow(env: AppEnv, c: Chat, pinned: Boolean, muted: Boolean, onClick: () -> Unit, onLong: () -> Unit) {
    val other = env.members.firstOrNull { it.uid in c.memberUids && it.uid != env.uid }
    var unread by remember(c.id) { mutableIntStateOf(0) }
    LaunchedEffect(c.id, c.lastAt) { unread = ChatRepository.unreadCount(env.familyId, c.id, env.uid, c.lastAt, c.lastSenderUid) }
    val title = chatTitle(c, env)
    GlassCard(modifier = Modifier.fillMaxWidth().combinedClickable(onClick = onClick, onLongClick = onLong), shape = RoundedCornerShape(18.dp)) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            if (c.id == ChatRepository.FAMILY_CHAT) {
                Box(Modifier.size(44.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary), contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.Groups, null, tint = Color.White)
                }
            } else {
                PersonAvatar(name = title, photoData = other?.photoData, photoUrl = other?.photoUrl, size = 44.dp)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    if (pinned) Icon(Icons.Outlined.PushPin, "Pinned", modifier = Modifier.padding(start = 4.dp).size(14.dp))
                    if (muted) Icon(Icons.Outlined.NotificationsOff, "Muted", modifier = Modifier.padding(start = 4.dp).size(14.dp))
                }
                val prefix = if (c.lastSenderUid == env.uid) "You: " else ""
                Text(
                    (if (ChatPrefs.timer(LocalContext.current, ChatPrefs.scopedChat(env.familyId, c.id)).let { t -> t > 0 && System.currentTimeMillis() - c.lastAt >= t } &&
                        !com.familyhub.app.core.chat.Disappearing.isNotice(c.lastText)) "⏱ Message disappeared"
                    else if (com.familyhub.app.core.chat.Disappearing.isNotice(c.lastText)) "⏱ Disappearing messages: " + c.lastText.removePrefix(com.familyhub.app.core.chat.Disappearing.PREFIX)
                    else (prefix + com.familyhub.app.core.chat.Stickers.preview(c.lastText)).ifBlank { "No messages yet" }), maxLines = 1, overflow = TextOverflow.Ellipsis,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = if (unread > 0) FontWeight.SemiBold else FontWeight.Normal,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = if (unread > 0) 0.9f else 0.65f)
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(listTime(c.lastAt), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f))
                if (unread > 0) {
                    Box(
                        Modifier.padding(top = 4.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary).padding(horizontal = 7.dp, vertical = 2.dp)
                    ) { Text(if (unread > 99) "99+" else unread.toString(), color = Color.White, style = MaterialTheme.typography.labelSmall) }
                }
            }
        }
    }
}

// ---------------------------------------------------------------- one conversation

@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(env: AppEnv, chatId: String, onBack: () -> Unit) {
    val seeAccess by com.familyhub.app.family.AccessState.flow.collectAsState()
    if (!seeAccess.canSee("chat")) { com.familyhub.app.ui.modules.NoAccessScreen("Chat", onBack); return }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    val chatLocalKey = remember(env.familyId, chatId) { ChatPrefs.scopedChat(env.familyId, chatId) }
    var limit by remember(env.uid, env.familyId, chatId) { mutableLongStateOf(ChatRepository.PAGE) }
    val messages by remember(env.uid, env.familyId, chatId, limit) { ChatRepository.observeMessages(env.familyId, chatId, limit) }.collectAsState(initial = null)
    val reads by remember(env.uid, env.familyId, chatId) { ChatRepository.observeReads(env.familyId, chatId) }.collectAsState(initial = emptyMap())
    val chats by remember(env.familyId, env.uid) { ChatRepository.observeChats(env.familyId, env.uid) }.collectAsState(initial = emptyList())
    val chat = chats?.firstOrNull { it.id == chatId }
    var text by remember(env.uid, env.familyId, chatId) { mutableStateOf(ChatPrefs.draft(context, chatLocalKey)) }
    var replyTo by remember(env.uid, env.familyId, chatId) { mutableStateOf<Message?>(null) }
    var editing by remember(env.uid, env.familyId, chatId) { mutableStateOf<Message?>(null) }
    var menuFor by remember { mutableStateOf<Message?>(null) }
    var forwardOf by remember(env.uid, env.familyId, chatId) { mutableStateOf<Message?>(null) }
    var showEmoji by remember(env.uid, env.familyId, chatId) { mutableStateOf(false) }
    var showPoll by remember(env.uid, env.familyId, chatId) { mutableStateOf(false) }
    var reactPickerFor by remember(env.uid, env.familyId, chatId) { mutableStateOf<Message?>(null) }
    var searching by remember(env.uid, env.familyId, chatId) { mutableStateOf(false) }
    var search by remember(env.uid, env.familyId, chatId) { mutableStateOf("") }
    var tick by remember(env.uid, env.familyId, chatId) { mutableIntStateOf(0) }
    val hidden = remember(env.uid, env.familyId, tick) { ChatPrefs.hidden(context) }
    val starred = remember(env.uid, env.familyId, tick) { ChatPrefs.starred(context) }
    val failed = remember(env.uid, env.familyId, chatId) { mutableStateMapOf<String, Message>() }
    var viewing by remember(env.uid, env.familyId, chatId) { mutableStateOf<ChatRepository.Attachment?>(null) }
    var showGallery by remember(env.uid, env.familyId, chatId) { mutableStateOf(false) }
    var showAttach by remember(env.uid, env.familyId, chatId) { mutableStateOf(false) }
    var showGifLibrary by remember(env.uid, env.familyId, chatId) { mutableStateOf(false) }
    // UAT build 244: chosen photos and videos wait in a preview (quality, caption) until Send.
    var pendingMedia by remember(env.uid, env.familyId, chatId) { mutableStateOf<List<Uri>>(emptyList()) }
    var cameraChoice by remember(env.uid, env.familyId, chatId) { mutableStateOf(false) }
    var capturedPhoto by remember(chatId, env.uid, env.familyId) { mutableStateOf<Pair<Uri, File>?>(null) }
    var showLocationConsent by remember(env.uid, env.familyId, chatId) { mutableStateOf(false) }
    val activeShare = remember(chatId, env.uid, env.familyId) { AtomicBoolean(true) }
    var capturedVideo by remember(chatId, env.uid, env.familyId) { mutableStateOf<Pair<Uri, File>?>(null) }
    var locationSignal by remember(chatId, env.uid, env.familyId) { mutableStateOf<CancellationSignal?>(null) }
    DisposableEffect(activeShare) { onDispose {
        activeShare.set(false)
        locationSignal?.cancel()
        capturedVideo?.second?.delete()
        capturedVideo = null
    } }
    var sendingFile by remember(env.uid, env.familyId, chatId) { mutableStateOf(false) }
    val recorder = remember { VoiceRecorder(context) }
    var recording by remember(env.uid, env.familyId, chatId) { mutableStateOf(false) }
    var recordMs by remember(env.uid, env.familyId, chatId) { mutableLongStateOf(0L) }
    DisposableEffect(env.uid, env.familyId, chatId) { onDispose { recorder.cancel(); ChatRepository.clearTyping(env.familyId, chatId, env.uid) } }
    val typingTimes by remember(env.uid, env.familyId, chatId) { ChatRepository.observeTyping(env.familyId, chatId) }.collectAsState(initial = emptyMap())
    var clock by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(typingTimes) { while (true) { clock = System.currentTimeMillis(); kotlinx.coroutines.delay(2_000) } }
    val typingNames = typingTimes.filter { (uid, at) -> uid != env.uid && com.familyhub.app.data.remote.ChatMedia.isTyping(at, clock) }
        .keys.mapNotNull { uid -> env.members.firstOrNull { it.uid == uid }?.name?.substringBefore(' ')?.ifBlank { null } }
    // Tell the others "typing…" at most every 4 seconds, if this person allows it.
    var typingSentAt by remember(env.uid, env.familyId, chatId) { mutableLongStateOf(0L) }
    LaunchedEffect(env.uid, env.familyId, chatId, text) {
        val now = System.currentTimeMillis()
        if (text.isNotBlank() && now - typingSentAt > 4_000 && ChatPrefs.shareTyping(context)) {
            typingSentAt = now
            runCatching { ChatRepository.setTyping(env.familyId, chatId, env.uid) }
        }
    }
    val listState = rememberLazyListState()
    val myName = env.profile.name.ifBlank { "Me" }
    val title = chat?.let { chatTitle(it, env) } ?: if (chatId == ChatRepository.FAMILY_CHAT) env.family.name.ifBlank { "Family" } else "Chat"

    LaunchedEffect(env.uid, env.familyId, chatId, env.members) {
        val allowedPeer = env.members.firstOrNull { it.uid != env.uid && it.status == "ACTIVE" &&
            ChatRepository.directId(env.uid, it.uid) == chatId }
        if (chatId == ChatRepository.FAMILY_CHAT || allowedPeer != null) {
            val participants = if (allowedPeer == null) emptyList() else listOf(env.uid, allowedPeer.uid)
            try { ChatRepository.ensureChat(env.familyId, chatId, participants, env.uid) } catch (_: Exception) { }
        }
    }
    // Reading the chat marks it read (once per new message, not on every scroll).
    val handles = remember(env.members) { env.members.filter { it.status == "ACTIVE" }.map { Mentions.handle(it.name) } }
    val newest = messages?.lastOrNull()
    LaunchedEffect(env.uid, env.familyId, chatId, newest?.id) {
        if (newest != null) {
            ChatPrefs.markSeen(context, chatLocalKey, newest.at)
            ChatRepository.markRead(env.familyId, chatId, env.uid)
        }
    }
    // Keep the draft when leaving.
    DisposableEffect(env.uid, env.familyId, chatId) { onDispose {
        if (com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.uid == env.uid)
            ChatPrefs.saveDraft(context, chatLocalKey, text)
    } }

    // Disappearing messages: hidden on every phone once their time passes; my phone erases my own from the server.
    var dClock by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(chatId) { while (true) { kotlinx.coroutines.delay(60_000); dClock = System.currentTimeMillis() } }
    val dMsgs = remember(messages) { messages.orEmpty().map { com.familyhub.app.core.chat.Disappearing.Msg(it.id, it.senderUid, it.text, it.at, it.deletedForAll) } }
    val timer = remember(dMsgs) { com.familyhub.app.core.chat.Disappearing.current(dMsgs) }
    val vanished = remember(dMsgs, dClock) { com.familyhub.app.core.chat.Disappearing.expired(dMsgs, dClock) }
    LaunchedEffect(vanished) {
        for (id in com.familyhub.app.core.chat.Disappearing.toErase(dMsgs, env.uid, dClock)) {
            val m = messages.orEmpty().firstOrNull { it.id == id } ?: continue
            runCatching { ChatRepository.deleteForEveryone(env.familyId, chatId, id, m.attachment) }
        }
    }
    var timerSheet by remember(env.uid, env.familyId, chatId) { mutableStateOf(false) }
    LaunchedEffect(timer, messages != null) { if (messages != null) ChatPrefs.setTimer(context, chatLocalKey, timer) }
    val shown = (messages.orEmpty() + failed.values).distinctBy { it.id }.sortedBy { it.at }
        .filter { ChatLocalKeys.message(env.familyId, chatId, it.id) !in hidden && it.id !in vanished && (search.isBlank() || it.text.contains(search, true)) }
    // Newest at the bottom: the list is reversed so it opens at the latest message.
    val reversed = shown.asReversed()
    val atBottom by remember { derivedStateOf { listState.firstVisibleItemIndex <= 1 } }
    LaunchedEffect(shown.size) { if (atBottom) listState.scrollToItem(0) }
    val pinnedMsg = chat?.pinnedMessageId?.takeIf { it.isNotBlank() }?.let { id -> shown.firstOrNull { it.id == id } }

    fun send() {
        val body = text.trim()
        if (body.isEmpty()) return
        val editingNow = editing
        if (editingNow != null) {
            scope.launch {
                try { ChatRepository.edit(env.familyId, chatId, editingNow.id, body) } catch (e: Exception) { Toast.makeText(context, "Could not edit: ${e.message}", Toast.LENGTH_LONG).show() }
            }
            editing = null; text = ""; return
        }
        try {
            val reply = replyTo
            val sentAt = System.currentTimeMillis()
            // If the server refuses it (for example after being removed from the family), show it as not sent.
            ChatRepository.send(env.familyId, chatId, env.uid, myName, body, reply) { id ->
                failed[id] = Message(id, env.uid, myName, body, sentAt, true, null, false, reply?.id.orEmpty(), reply?.text.orEmpty(), reply?.senderName.orEmpty(), false, emptyMap())
            }
        } catch (e: Exception) {
            Toast.makeText(context, "Could not send: ${e.message}", Toast.LENGTH_LONG).show()
        }
        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        text = ""; replyTo = null
        ChatPrefs.saveDraft(context, chatLocalKey, "")
        scope.launch { listState.animateScrollToItem(0) }
    }

    fun sendPicked(picked: ChatPick.Picked, kind: String, durationMs: Long = 0, wave: List<Int> = emptyList()) {
        try {
            val reply = replyTo
            val sentAt = System.currentTimeMillis()
            ChatRepository.sendAttachment(
                env.familyId, chatId, env.uid, myName, picked.bytes, kind, picked.name, picked.mime, durationMs, wave, picked.w, picked.h, reply
            ) { id -> failed[id] = Message(id, env.uid, myName, com.familyhub.app.data.remote.ChatMedia.label(kind, picked.name, durationMs), sentAt, true, null, false, "", "", "", false, emptyMap()) }
            replyTo = null
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            scope.launch { listState.animateScrollToItem(0) }
        } catch (e: Exception) {
            Toast.makeText(context, e.message ?: "Could not send", Toast.LENGTH_LONG).show()
        }
    }
    fun pickAndSend(read: () -> ChatPick.Picked, kind: () -> String) {
        sendingFile = true
        scope.launch {
            val r = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { runCatching { read() } }
            sendingFile = false
            if (activeShare.get()) r.onSuccess { sendPicked(it, kind()) }.onFailure { Toast.makeText(context, it.message ?: "Could not read it", Toast.LENGTH_LONG).show() }
        }
    }
    // Gallery: photos and videos together, several at once, shown in the preview before sending.
    val galleryPicker = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.PickMultipleVisualMedia(10)
    ) { uris -> if (uris.isNotEmpty() && activeShare.get()) pendingMedia = uris }
    /** Sends the previewed photos and videos in order, then the caption as a message. */
    fun sendPending(list: List<Uri>, quality: com.familyhub.app.data.remote.ChatMedia.PhotoQuality, caption: String) {
        pendingMedia = emptyList()
        com.familyhub.app.ui.chat.ChatPrefs.setPhotoQuality(context, quality.name)
        val photoFile = capturedPhoto
        sendingFile = true
        scope.launch {
            val notes = ArrayList<String>()
            for (uri in list) {
                if (!activeShare.get()) break
                val mime = context.contentResolver.getType(uri).orEmpty()
                val r = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                    runCatching {
                        if (mime.startsWith("image/") && !mime.contains("gif")) ChatPick.photo(context, uri, quality) to "photo"
                        else if (mime.contains("gif")) ChatPick.file(context, uri) to "photo"
                        else ChatPick.file(context, uri) to "file"
                    }
                }
                r.onSuccess { (picked, kind) -> picked.note?.let { notes += it }; sendPicked(picked, kind) }
                    .onFailure { Toast.makeText(context, it.message ?: "Could not read it", Toast.LENGTH_LONG).show() }
            }
            sendingFile = false
            if (photoFile != null && list.any { it == photoFile.first }) { photoFile.second.delete(); capturedPhoto = null }
            notes.distinct().forEach { Toast.makeText(context, it, Toast.LENGTH_LONG).show() }
            val c = caption.trim()
            if (c.isNotEmpty() && activeShare.get()) {
                runCatching { ChatRepository.send(env.familyId, chatId, env.uid, myName, c.take(ChatRepository.MAX_TEXT), null) { } }
            }
        }
    }
    val filePicker = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null && activeShare.get()) {
            val mime = context.contentResolver.getType(uri).orEmpty()
            if (mime.startsWith("image/") && !mime.contains("gif")) pickAndSend({ ChatPick.photo(context, uri) }, { "photo" })
            else pickAndSend({ ChatPick.file(context, uri) }, { "file" })
        }
    }
    // UAT build 244 root cause: "Camera photo" used the camera app's preview thumbnail (a few hundred pixels), so the
    // photo was blurred before it was ever sent. The camera now saves the full photo to a private file first.
    val cameraPicker = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.TakePicture()
    ) { saved ->
        val shot = capturedPhoto
        if (saved && shot != null && activeShare.get() && shot.second.length() > 0) pendingMedia = listOf(shot.first)
        else { shot?.second?.delete(); capturedPhoto = null }
    }
    fun launchCamera() {
        if (!activeShare.get()) return
        try {
            val local = File(context.cacheDir, "sarah-chat-photo-${UUID.randomUUID()}.jpg")
            val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", local)
            capturedPhoto?.second?.delete()
            capturedPhoto = uri to local
            cameraPicker.launch(uri)
        } catch (e: Exception) {
            capturedPhoto?.second?.delete(); capturedPhoto = null
            Toast.makeText(context, "Cannot open the camera: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }
    val cameraPermission = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted && activeShare.get()) launchCamera()
        else if (!granted) Toast.makeText(context, "Camera permission denied. Use the gallery instead.", Toast.LENGTH_LONG).show()
    }
    // Audio files (recordings, songs you own) go as files; voice messages stay on the mic button.
    val audioPicker = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.OpenDocument()
    ) { uri -> if (uri != null && activeShare.get()) pickAndSend({ ChatPick.file(context, uri) }, { "file" }) }
    // Contact: the phone's own picker grants access to the one number chosen (no contacts permission). It is put in
    // the message box so it can be checked before sending.
    val contactPicker = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uri = result.data?.data ?: return@rememberLauncherForActivityResult
        if (!activeShare.get()) return@rememberLauncherForActivityResult
        val picked = runCatching {
            context.contentResolver.query(uri, arrayOf(
                android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER
            ), null, null, null)?.use { c -> if (c.moveToFirst()) (c.getString(0).orEmpty() to c.getString(1).orEmpty()) else null }
        }.getOrNull()
        if (picked == null || picked.second.isBlank()) Toast.makeText(context, "Could not read that contact.", Toast.LENGTH_LONG).show()
        else {
            val card = "👤 ${picked.first.ifBlank { "Contact" }}: ${picked.second}"
            text = if (text.isBlank()) card else text.trimEnd() + "\n" + card
        }
    }
    val videoPicker = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null && activeShare.get()) pickAndSend({ ChatPick.file(context, uri) }, { "file" })
    }
    val videoRecorder = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.CaptureVideo()
    ) { success ->
        val captured = capturedVideo
        capturedVideo = null
        if (success && captured != null && activeShare.get()) {
            pickAndSend({
                try {
                    ChatPick.file(context, captured.first)
                } finally {
                    captured.second.delete()
                }
            }, { "file" })
        } else captured?.second?.delete()
    }
    fun launchVideoRecorder() {
        if (!activeShare.get()) return
        try {
            val local = File(context.cacheDir, "sarah-chat-clip-${UUID.randomUUID()}.mp4")
            val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", local)
            capturedVideo?.second?.delete()
            capturedVideo = uri to local
            videoRecorder.launch(uri)
        } catch (e: Exception) {
            capturedVideo?.second?.delete()
            capturedVideo = null
            Toast.makeText(context, "Cannot open video camera: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }
    val videoCameraPermission = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted && activeShare.get()) launchVideoRecorder()
        else if (!granted) Toast.makeText(context, "Camera permission denied. You can choose an existing video instead.", Toast.LENGTH_LONG).show()
    }
    val gifPicker = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.OpenDocument()
    ) { uri ->
        // A GIF from the phone is sent as a picture, so it plays in the chat like the bundled ones.
        if (uri != null && activeShare.get()) pickAndSend({ ChatPick.file(context, uri) }, { "photo" })
    }
    fun requestOneTimeLocation() {
        if (!activeShare.get()) return
        if (Build.VERSION.SDK_INT < 30) {
            Toast.makeText(context, "Current location sharing needs Android 11 or later.", Toast.LENGTH_LONG).show()
            return
        }
        val locationManager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val provider = when {
            locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
            locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
            else -> null
        }
        if (provider == null) {
            Toast.makeText(context, "Turn on device location to share a position.", Toast.LENGTH_LONG).show()
            return
        }
        val signal = CancellationSignal()
        locationSignal?.cancel()
        locationSignal = signal
        try {
            locationManager.getCurrentLocation(provider, signal, context.mainExecutor) { position ->
                if (!activeShare.get() || signal.isCanceled) return@getCurrentLocation
                if (position == null) {
                    Toast.makeText(context, "Could not get a current location.", Toast.LENGTH_LONG).show()
                    return@getCurrentLocation
                }
                // Consent is requested before location access; the user still taps Send.
                val latitude = String.format(Locale.US, "%.4f", position.latitude)
                val longitude = String.format(Locale.US, "%.4f", position.longitude)
                val locationText = "📍 Shared location\nhttps://www.openstreetmap.org/?mlat=$latitude&mlon=$longitude#map=16/$latitude/$longitude"
                if (text.length + locationText.length <= ChatRepository.MAX_TEXT) {
                    text = if (text.isBlank()) locationText else text + "\n" + locationText
                    Toast.makeText(context, "Location added. Tap Send to share.", Toast.LENGTH_SHORT).show()
                }
            }
        } catch (_: SecurityException) {
            Toast.makeText(context, "Location permission is not granted.", Toast.LENGTH_LONG).show()
        }
    }
    val locationPermission = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted && activeShare.get()) requestOneTimeLocation()
        else if (!granted) Toast.makeText(context, "Location was not shared.", Toast.LENGTH_SHORT).show()
    }
    fun startRecording() {
        try { recorder.start(); recording = true; recordMs = 0 }
        catch (e: Exception) { recording = false; Toast.makeText(context, "Could not start recording: ${e.message}", Toast.LENGTH_LONG).show() }
    }
    val micPermission = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) startRecording() else Toast.makeText(context, "Voice messages need the microphone. You can allow it in Android settings.", Toast.LENGTH_LONG).show()
    }
    fun finishRecording(send: Boolean) {
        recording = false
        if (!send) { recorder.cancel(); return }
        val r = recorder.stop()
        if (r == null) { Toast.makeText(context, "Too short. Hold on a little longer.", Toast.LENGTH_SHORT).show(); return }
        sendPicked(ChatPick.Picked(r.first, "voice.m4a", "audio/mp4"), "voice", r.second, r.third)
    }
    LaunchedEffect(recording) {
        while (recording) {
            recorder.sample(); recordMs = recorder.elapsed()
            if (recordMs >= com.familyhub.app.data.remote.ChatMedia.MAX_VOICE_MS) { finishRecording(true); break }
            kotlinx.coroutines.delay(100)
        }
    }

    Column(Modifier.fillMaxSize().imePadding()) {
        ScreenTopBar(title = title, onBack = onBack, compact = true) {
            val peer = if (chatId.startsWith("dm_")) env.members.firstOrNull { chat != null && it.uid in chat.memberUids && it.uid != env.uid } else null
            if (peer != null) CallButtons(peer.uid, peer.name)
            else {
                // Family and group chats: a voice or video group call with the people you pick.
                var groupCall by remember { mutableStateOf(false) }
                IconButton(onClick = { groupCall = true }) { Icon(Icons.Outlined.Videocam, "Video or voice call") }
                if (groupCall) com.familyhub.app.ui.calls.GroupCallStartDialog(env) { groupCall = false }
            }
            IconButton(onClick = { showGallery = true }) { Icon(Icons.Outlined.PhotoLibrary, "Photos, voice messages and files") }
            IconButton(onClick = { searching = !searching; if (!searching) search = "" }) { Icon(Icons.Outlined.Search, "Search in this chat") }
            IconButton(onClick = { timerSheet = true }) {
                Icon(Icons.Outlined.Timer, if (timer > 0) "Disappearing messages: ${com.familyhub.app.core.chat.Disappearing.label(timer)}" else "Disappearing messages: off",
                    tint = if (timer > 0) MaterialTheme.colorScheme.primary else LocalContentColor.current)
            }
        }
        Text(
            if (chatId == ChatRepository.FAMILY_CHAT) "👪 Family group · all approved members"
            else "👤 Private to the two chat members in Family Hub · not end-to-end encrypted",
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 2.dp),
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
        )
        if (timerSheet) AlertDialog(onDismissRequest = { timerSheet = false }, title = { Text("Disappearing messages") },
            text = {
                Column {
                    Text("New messages vanish from this chat for everyone after the time you pick. Everyone sees that you changed it. " +
                        "Someone can still screenshot or forward a message before it goes.", style = MaterialTheme.typography.bodySmall)
                    Spacer(Modifier.height(8.dp))
                    com.familyhub.app.core.chat.Disappearing.OPTIONS.forEach { (label, ms) ->
                        Row(Modifier.fillMaxWidth().clickable {
                            timerSheet = false
                            if (ms != timer) runCatching { ChatRepository.send(env.familyId, chatId, env.uid, myName, com.familyhub.app.core.chat.Disappearing.notice(label)) }
                        }.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                            RadioButton(selected = ms == timer, onClick = null); Spacer(Modifier.width(8.dp)); Text(label)
                        }
                    }
                }
            }, confirmButton = { TextButton(onClick = { timerSheet = false }) { Text("Close") } })
        if (searching) {
            GlassInputField(
                value = search, onValueChange = { search = it }, singleLine = true, placeholder = { Text("Search loaded messages") },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp), shape = RoundedCornerShape(14.dp)
            )
            Text(
                "Searches the messages loaded on screen. Load earlier messages to search further back.",
                style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp)
            )
        }
        if (pinnedMsg != null) {
            Surface(color = MaterialTheme.colorScheme.primary.copy(alpha = 0.08f), modifier = Modifier.fillMaxWidth()) {
                Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.PushPin, null, modifier = Modifier.size(16.dp)); Spacer(Modifier.width(8.dp))
                    Text(pinnedMsg.text, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                    TextButton(onClick = { scope.launch { try { ChatRepository.pin(env.familyId, chatId, null) } catch (e: Exception) { chatToast(context, "Could not change the pinned message. Try again.") } } }) { Text("Unpin") }
                }
            }
        }
        Box(Modifier.weight(1f)) {
            val list = messages
            if (list == null) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            } else {
                LazyColumn(
                    state = listState, reverseLayout = true, modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    // "Asha is typing…" sits just above the message box, below the newest message (it used to sit under
                    // the top bar, where messages scrolled over it). A polite live region, so TalkBack reads it too.
                    if (typingNames.isNotEmpty()) item(key = "typing") {
                        Text(
                            com.familyhub.app.data.remote.ChatMedia.typingLine(typingNames),
                            style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(start = 8.dp, top = 4.dp, bottom = 2.dp).semantics {
                                liveRegion = androidx.compose.ui.semantics.LiveRegionMode.Polite
                            }
                        )
                    }
                    items(reversed.size, key = { reversed[it].id }) { i ->
                        val m = reversed[i]
                        val older = reversed.getOrNull(i + 1)
                        val newer = reversed.getOrNull(i - 1)
                        val firstOfGroup = older == null || older.senderUid != m.senderUid || m.at - older.at > 3 * 60_000L || dayText(older.at) != dayText(m.at)
                        val lastOfGroup = newer == null || newer.senderUid != m.senderUid || newer.at - m.at > 3 * 60_000L || dayText(newer.at) != dayText(m.at)
                        Column {
                            if (older == null || dayText(older.at) != dayText(m.at)) {
                                Box(Modifier.fillMaxWidth().padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
                                    Surface(shape = RoundedCornerShape(10.dp), color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f)) {
                                        Text(dayText(m.at), style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp))
                                    }
                                }
                            }
                            if (com.familyhub.app.core.chat.Disappearing.isNotice(m.text) && !m.deletedForAll) {
                                val who = if (m.senderUid == env.uid) "You" else m.senderName.substringBefore(' ')
                                val lbl = m.text.removePrefix(com.familyhub.app.core.chat.Disappearing.PREFIX)
                                Box(Modifier.fillMaxWidth().padding(vertical = 6.dp), contentAlignment = Alignment.Center) {
                                    Surface(shape = RoundedCornerShape(10.dp), color = MaterialTheme.colorScheme.primary.copy(alpha = 0.10f)) {
                                        Row(Modifier.padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                            Icon(Icons.Outlined.Timer, null, Modifier.size(14.dp)); Spacer(Modifier.width(6.dp))
                                            Text(if (lbl.equals("Off", true)) "$who turned off disappearing messages" else "$who turned on disappearing messages: $lbl",
                                                style = MaterialTheme.typography.labelSmall)
                                        }
                                    }
                                }
                                return@Column
                            }
                            Bubble(
                                m = m, mine = m.senderUid == env.uid, showName = firstOfGroup && chatId == ChatRepository.FAMILY_CHAT && m.senderUid != env.uid,
                                tail = lastOfGroup, starred = ChatLocalKeys.message(env.familyId, chatId, m.id) in starred, failed = m.id in failed,
                                seen = if (m.senderUid == env.uid && i == reversed.indexOfFirst { it.senderUid == env.uid }) seenText(m, reads, env, chatId) else "",
                                onLong = { haptic.performHapticFeedback(HapticFeedbackType.LongPress); menuFor = m },
                                onSwipeReply = { if (!m.deletedForAll) { haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove); replyTo = m } },
                                onRetry = {
                                    // A retry that fails again is shown as not sent again, never dropped quietly.
                                    failed.remove(m.id)
                                    try {
                                        ChatRepository.resend(env.familyId, chatId, env.uid, myName, m) { id -> failed[id] = m.copy(id = id) }
                                    } catch (e: Exception) { failed[m.id] = m; chatToast(context, "Could not send. Try again.") }
                                },
                                onReact = { e -> scope.launch { try { ChatRepository.react(env.familyId, chatId, m.id, env.uid, if (m.reactions[env.uid] == e) null else e) } catch (x: Exception) { chatToast(context, "Could not save your reaction. Try again.") } } },
                                myUid = env.uid,
                                handles = handles,
                                familyId = env.familyId, chatId = chatId, onOpenPhoto = { viewing = it },
                                onVote = { option ->
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    scope.launch {
                                        try { ChatRepository.vote(env.familyId, chatId, m.id, env.uid, if (m.votes[env.uid] == option) null else option) }
                                        catch (e: Exception) { Toast.makeText(context, "Could not vote: ${e.message}", Toast.LENGTH_LONG).show() }
                                    }
                                }
                            )
                        }
                    }
                    if (list.size.toLong() >= limit) item {
                        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                            TextButton(onClick = { limit += ChatRepository.PAGE }) { Text("Load earlier messages") }
                        }
                    }
                    if (list.isEmpty()) item {
                        Text("Say hello 👋", modifier = Modifier.fillMaxWidth().padding(24.dp), style = MaterialTheme.typography.bodyMedium)
                    }
                }
                androidx.compose.animation.AnimatedVisibility(visible = !atBottom, modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp)) {
                    SmallFloatingActionButton(onClick = { scope.launch { listState.animateScrollToItem(0) } }) {
                        Icon(Icons.Outlined.KeyboardArrowDown, "Jump to latest")
                    }
                }
            }
        }
        // Reply or edit strip above the box.
        val strip = editing ?: replyTo
        if (strip != null) {
            Surface(color = MaterialTheme.colorScheme.primary.copy(alpha = 0.08f), modifier = Modifier.fillMaxWidth()) {
                Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(if (editing != null) Icons.Outlined.Edit else Icons.Outlined.Reply, null, modifier = Modifier.size(18.dp)); Spacer(Modifier.width(8.dp))
                    Column(Modifier.weight(1f)) {
                        Text(if (editing != null) "Editing" else "Replying to ${strip.senderName}", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                        Text(strip.text, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
                    }
                    IconButton(onClick = { if (editing != null) { editing = null; text = "" } else replyTo = null }) { Icon(Icons.Outlined.Close, "Cancel") }
                }
            }
        }
        // @mentions in the family chat: suggest members while a name is typed after "@".
        val typing = if (chatId == ChatRepository.FAMILY_CHAT) Mentions.partial(text) else null
        if (typing != null) {
            val names = Mentions.suggestions(typing, env.members.filter { it.status == "ACTIVE" && it.uid != env.uid }.map { it.name })
            if (names.isNotEmpty()) Row(
                Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                names.forEach { n -> AssistChip(onClick = { text = Mentions.complete(text, n) }, label = { Text("@" + Mentions.handle(n)) }) }
            }
        }
        if (showEmoji) EmojiPanel(onPick = { e -> text += e; ChatPrefs.useEmoji(context, e) }, onSticker = { st ->
            val reply = replyTo
            val body = com.familyhub.app.core.chat.Stickers.code(st)
            val sentAt = System.currentTimeMillis()
            try {
                ChatRepository.send(env.familyId, chatId, env.uid, myName, body, reply) { id ->
                    failed[id] = Message(id, env.uid, myName, body, sentAt, true, null, false, reply?.id.orEmpty(), reply?.text.orEmpty(), reply?.senderName.orEmpty(), false, emptyMap())
                }
                replyTo = null
                showEmoji = false
                scope.launch { listState.animateScrollToItem(0) }
            } catch (e: Exception) {
                Toast.makeText(context, "Could not send: ${e.message}", Toast.LENGTH_LONG).show()
            }
        })
        if (sendingFile) LinearProgressIndicator(Modifier.fillMaxWidth())
        val chatAccess by com.familyhub.app.family.AccessState.flow.collectAsState()
        if (!chatAccess.canEdit("chat")) {
            Text(
                "View only: a family manager has not allowed you to send messages.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                modifier = Modifier.fillMaxWidth().navigationBarsPadding().padding(16.dp)
            )
        } else if (recording) {
            // Recording a voice message: time, live loudness, cancel or send.
            Row(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { finishRecording(false) }) { Icon(Icons.Outlined.Delete, "Cancel recording", tint = MaterialTheme.colorScheme.error) }
                Box(Modifier.size(10.dp).clip(CircleShape).background(MaterialTheme.colorScheme.error))
                Spacer(Modifier.width(8.dp))
                Text(com.familyhub.app.data.remote.ChatMedia.durationText(recordMs), style = MaterialTheme.typography.titleSmall)
                Spacer(Modifier.width(10.dp))
                val live = com.familyhub.app.data.remote.ChatMedia.wave(recorder.samples.takeLast(120), 30)
                Row(Modifier.weight(1f).height(26.dp), horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
                    live.forEach { v -> Box(Modifier.width(3.dp).fillMaxHeight(v / 100f).clip(CircleShape).background(MaterialTheme.colorScheme.primary)) }
                }
                Spacer(Modifier.width(8.dp))
                FilledIconButton(onClick = { finishRecording(true) }) { Icon(Icons.Outlined.Send, "Send voice message") }
            }
        } else Row(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.Bottom) {
            IconButton(onClick = { showEmoji = !showEmoji }) { Icon(if (showEmoji) Icons.Outlined.Keyboard else Icons.Outlined.EmojiEmotions, "Emoji") }
            if (text.isEmpty() && editing == null) IconButton(onClick = { showAttach = true }) { Icon(Icons.Outlined.AddCircleOutline, "Attach a photo, file or poll") }
            GlassInputField(
                value = text, onValueChange = { if (it.length <= ChatRepository.MAX_TEXT) text = it },
                placeholder = { Text("Message") }, maxLines = 5, shape = RoundedCornerShape(22.dp), modifier = Modifier.weight(1f)
            )
            Spacer(Modifier.width(6.dp))
            if (text.isBlank() && editing == null) {
                FilledTonalIconButton(onClick = {
                    if (androidx.core.content.ContextCompat.checkSelfPermission(context, android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED) startRecording()
                    else micPermission.launch(android.Manifest.permission.RECORD_AUDIO)
                }) { Icon(Icons.Outlined.Mic, "Record a voice message") }
            } else {
                FilledIconButton(onClick = { send() }, enabled = text.isNotBlank()) { Icon(if (editing != null) Icons.Outlined.Check else Icons.Outlined.Send, "Send") }
            }
        }
    }

    if (showAttach) AttachmentGridSheet(
        onDismiss = { showAttach = false },
        onPick = { option ->
            showAttach = false
            when (option) {
                AttachOption.GALLERY -> galleryPicker.launch(androidx.activity.result.PickVisualMediaRequest(
                    androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageAndVideo))
                AttachOption.CAMERA -> cameraChoice = true
                AttachOption.DOCUMENT -> filePicker.launch(arrayOf("*/*"))
                AttachOption.LOCATION -> showLocationConsent = true
                AttachOption.CONTACT -> runCatching {
                    contactPicker.launch(Intent(Intent.ACTION_PICK).setType(android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_TYPE))
                }.onFailure { Toast.makeText(context, "No contacts app found.", Toast.LENGTH_LONG).show() }
                AttachOption.AUDIO -> audioPicker.launch(arrayOf("audio/*"))
                AttachOption.POLL -> showPoll = true
                AttachOption.GIF -> showGifLibrary = true
            }
        }
    )
    if (cameraChoice) com.familyhub.app.core.theme.GlassActionSheet(
        title = "Camera",
        actions = listOf(
            com.familyhub.app.core.theme.GlassAction("Photo", icon = Icons.Outlined.PhotoCamera) {
                cameraChoice = false
                if (androidx.core.content.ContextCompat.checkSelfPermission(context, android.Manifest.permission.CAMERA) ==
                    android.content.pm.PackageManager.PERMISSION_GRANTED) launchCamera()
                else cameraPermission.launch(android.Manifest.permission.CAMERA)
            },
            com.familyhub.app.core.theme.GlassAction("Video", icon = Icons.Outlined.Videocam) {
                cameraChoice = false
                if (androidx.core.content.ContextCompat.checkSelfPermission(context, android.Manifest.permission.CAMERA) ==
                    android.content.pm.PackageManager.PERMISSION_GRANTED) launchVideoRecorder()
                else videoCameraPermission.launch(android.Manifest.permission.CAMERA)
            }
        ),
        onDismiss = { cameraChoice = false }
    )
    if (pendingMedia.isNotEmpty()) MediaSendSheet(
        uris = pendingMedia,
        initialQuality = com.familyhub.app.data.remote.ChatMedia.PhotoQuality.of(ChatPrefs.photoQuality(context)),
        onDismiss = {
            capturedPhoto?.let { shot -> if (pendingMedia.any { it == shot.first }) { shot.second.delete(); capturedPhoto = null } }
            pendingMedia = emptyList()
        },
        onSend = { list, quality, caption -> sendPending(list, quality, caption) }
    )
    if (showGifLibrary) GlassBottomSheet(onDismissRequest = { showGifLibrary = false }) {
        // One GIF picker: the bundled library, or a GIF saved on the phone.
        TextButton(onClick = { showGifLibrary = false; gifPicker.launch(arrayOf("image/gif")) }, modifier = Modifier.padding(horizontal = 12.dp)) {
            Icon(Icons.Outlined.Folder, contentDescription = null); Spacer(Modifier.width(8.dp)); Text("Choose a GIF from this phone")
        }
        LocalGifLibrary(onSend = { id ->
            showGifLibrary = false
            if (activeShare.get()) pickAndSend({ ChatPick.bundledGif(context, id) }, { "photo" })
        })
    }
    if (showLocationConsent) AlertDialog(
        onDismissRequest = { showLocationConsent = false },
        title = { Text("Share your location once?") },
        text = { Text("Only the position you choose will be added to the chat composer. It is not live tracking, and nothing is sent until you tap Send.") },
        confirmButton = { TextButton(onClick = {
            showLocationConsent = false
            if (androidx.core.content.ContextCompat.checkSelfPermission(context, android.Manifest.permission.ACCESS_COARSE_LOCATION) ==
                android.content.pm.PackageManager.PERMISSION_GRANTED) requestOneTimeLocation()
            else locationPermission.launch(android.Manifest.permission.ACCESS_COARSE_LOCATION)
        }) { Text("Add location") } },
        dismissButton = { TextButton(onClick = { showLocationConsent = false }) { Text("Cancel") } }
    )
    if (showGallery) GlassBottomSheet(onDismissRequest = { showGallery = false }) {
        MediaGallery(env.familyId, chatId, shown) { viewing = it }
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            var share by remember { mutableStateOf(ChatPrefs.shareTyping(context)) }
            Column(Modifier.weight(1f)) {
                Text("Show when I'm typing", style = MaterialTheme.typography.bodyMedium)
                Text("Others see \"typing…\" while you write. Applies to all chats.", style = MaterialTheme.typography.labelSmall)
            }
            Switch(checked = share, onCheckedChange = { share = it; ChatPrefs.setShareTyping(context, it); if (!it) ChatRepository.clearTyping(env.familyId, chatId, env.uid) })
        }
        Spacer(Modifier.height(16.dp))
    }
    viewing?.let { a -> PhotoViewer(env.familyId, chatId, a) { viewing = null } }

    if (showPoll) PollDialog(onDismiss = { showPoll = false }) { question, options ->
        showPoll = false
        try {
            val sentAt = System.currentTimeMillis()
            ChatRepository.send(env.familyId, chatId, env.uid, myName, question, pollOptions = options) { id ->
                failed[id] = Message(id, env.uid, myName, question, sentAt, true, null, false, "", "", "", false, emptyMap(), options)
            }
            scope.launch { listState.animateScrollToItem(0) }
        } catch (e: Exception) {
            Toast.makeText(context, "Could not send the poll: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    // Long-press menu.
    menuFor?.let { m ->
        val mine = m.senderUid == env.uid
        GlassBottomSheet(onDismissRequest = { menuFor = null }) {
            Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 24.dp)) {
                if (!m.deletedForAll) Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(bottom = 8.dp)) {
                    QUICK.forEach { e ->
                        Text(e, fontSize = 26.sp, modifier = Modifier.clip(CircleShape).clickable {
                            menuFor = null; ChatPrefs.useEmoji(context, e)
                            scope.launch { try { ChatRepository.react(env.familyId, chatId, m.id, env.uid, if (m.reactions[env.uid] == e) null else e) } catch (x: Exception) { chatToast(context, "Could not save your reaction. Try again.") } }
                        }.padding(6.dp))
                    }
                    IconButton(onClick = { reactPickerFor = m; menuFor = null }) { Icon(Icons.Outlined.AddReaction, "More reactions") }
                }
                val close: () -> Unit = { menuFor = null }
                if (!m.deletedForAll) {
                    SheetItem(close, Icons.Outlined.Reply, "Reply") { replyTo = m }
                    SheetItem(close, Icons.Outlined.ContentCopy, "Copy") {
                        (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("message", m.text))
                        Toast.makeText(context, "Copied", Toast.LENGTH_SHORT).show()
                    }
                    SheetItem(close, Icons.Outlined.Shortcut, "Forward") { forwardOf = m }
                    // Only when you tap: this message goes to your AI (reply ideas, translate, turn it into a task or reminder).
                    if (m.text.isNotBlank()) SheetItem(close, Icons.Outlined.AutoAwesome, "Ask AI about this") {
                        com.familyhub.app.ui.platform.AgentRouting.handPrompt(env.uid, "Help me with this chat message from ${m.senderName.substringBefore(' ')}: \"${m.text.take(1500)}\". " +
                            "Suggest a short reply, and if it asks for something, offer to add a task or reminder.")
                        env.navigate("ai_tab")
                    }
                    // Turn a message into a family task or your own reminder (tomorrow 9:00, change it in Reminders).
                    val plain = com.familyhub.app.core.chat.Stickers.parse(m.text) == null && m.pollOptions.isEmpty()
                    if (m.text.isNotBlank() && plain) SheetItem(close, Icons.Outlined.TaskAlt, "Add as family task") {
                        scope.launch {
                            try {
                                com.familyhub.app.ui.ai.applyAction(env, context, com.familyhub.app.ui.ai.AiAction(kind = "task", title = m.text.trim().take(200), private = false))
                                Toast.makeText(context, "Added to Tasks", Toast.LENGTH_SHORT).show()
                            } catch (e: Exception) { Toast.makeText(context, "Could not add: ${e.message}", Toast.LENGTH_LONG).show() }
                        }
                    }
                    if (m.text.isNotBlank() && plain) SheetItem(close, Icons.Outlined.Alarm, "Remind me tomorrow") {
                        scope.launch {
                            try {
                                val c = java.util.Calendar.getInstance().apply { add(java.util.Calendar.DAY_OF_YEAR, 1); set(java.util.Calendar.HOUR_OF_DAY, 12); set(java.util.Calendar.MINUTE, 0); set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0) }
                                com.familyhub.app.ui.ai.applyAction(env, context, com.familyhub.app.ui.ai.AiAction(kind = "reminder", title = m.text.trim().take(200), dateMillis = c.timeInMillis, time = "09:00"))
                                Toast.makeText(context, "Reminder set for tomorrow 9:00 (change it in Reminders)", Toast.LENGTH_LONG).show()
                            } catch (e: Exception) { Toast.makeText(context, "Could not add: ${e.message}", Toast.LENGTH_LONG).show() }
                        }
                    }
                    SheetItem(close, if (ChatLocalKeys.message(env.familyId, chatId, m.id) in starred) Icons.Outlined.StarOutline else Icons.Outlined.Star, if (ChatLocalKeys.message(env.familyId, chatId, m.id) in starred) "Unstar" else "Star") { ChatPrefs.toggleStarred(context, ChatLocalKeys.message(env.familyId, chatId, m.id)); tick++ }
                    SheetItem(close, Icons.Outlined.PushPin, if (chat?.pinnedMessageId == m.id) "Unpin" else "Pin in this chat") {
                        scope.launch { try { ChatRepository.pin(env.familyId, chatId, if (chat?.pinnedMessageId == m.id) null else m.id) } catch (e: Exception) { chatToast(context, "Could not change the pinned message. Try again.") } }
                    }
                    if (mine && !m.pending && m.attachment == null) SheetItem(close, Icons.Outlined.Edit, "Edit") { editing = m; replyTo = null; text = m.text }
                }
                SheetItem(close, Icons.Outlined.VisibilityOff, "Delete for me") { ChatPrefs.hide(context, ChatLocalKeys.message(env.familyId, chatId, m.id)); tick++ }
                if (mine && !m.deletedForAll && !m.pending) SheetItem(close, Icons.Outlined.Delete, "Delete for everyone") {
                    scope.launch { try { ChatRepository.deleteForEveryone(env.familyId, chatId, m.id, m.attachment) } catch (e: Exception) { Toast.makeText(context, "Could not delete: ${e.message}", Toast.LENGTH_LONG).show() } }
                }
            }
        }
    }

    reactPickerFor?.let { m ->
        GlassBottomSheet(onDismissRequest = { reactPickerFor = null }) {
            EmojiPanel(onPick = { e ->
                reactPickerFor = null; ChatPrefs.useEmoji(context, e)
                scope.launch { try { ChatRepository.react(env.familyId, chatId, m.id, env.uid, e) } catch (x: Exception) { chatToast(context, "Could not save your reaction. Try again.") } }
            })
        }
    }

    forwardOf?.let { m ->
        val targets = chats.orEmpty().filter { it.id != chatId }
        GlassDialog(
            onDismissRequest = { forwardOf = null },
            title = { Text("Forward to") },
            text = {
                Column {
                    if (targets.isEmpty()) Text("There is no other chat yet.")
                    targets.forEach { c ->
                        TextButton(onClick = {
                            forwardOf = null
                            val a = m.attachment
                            if (a != null) scope.launch {
                                // A photo, voice message or file is sent again to the other chat (its bytes are copied there).
                                try {
                                    val bytes = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { ChatFileCache.get(context, env.familyId, chatId, a).readBytes() }
                                    ChatRepository.sendAttachment(env.familyId, c.id, env.uid, myName, bytes, a.kind, a.name, a.mime, a.durationMs, a.wave, a.w, a.h)
                                    Toast.makeText(context, "Forwarded", Toast.LENGTH_SHORT).show()
                                } catch (e: Exception) { Toast.makeText(context, "Could not forward: ${e.message}", Toast.LENGTH_LONG).show() }
                            } else {
                                try { ChatRepository.send(env.familyId, c.id, env.uid, myName, m.text, forwarded = true); Toast.makeText(context, "Forwarded", Toast.LENGTH_SHORT).show() }
                                catch (e: Exception) { Toast.makeText(context, "Could not forward: ${e.message}", Toast.LENGTH_LONG).show() }
                            }
                        }) { Text(chatTitle(c, env)) }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { forwardOf = null }) { Text("Cancel") } }
        )
    }
}

/** "Seen" under your latest message: by the other person, or how many have seen it in the family chat. */
private fun seenText(m: Message, reads: Map<String, Long>, env: AppEnv, chatId: String): String {
    if (m.pending) return ""
    val by = reads.filter { (uid, at) -> uid != env.uid && at >= m.at }.keys
    return when {
        by.isEmpty() -> "Sent"
        chatId != ChatRepository.FAMILY_CHAT || env.members.count { it.status == "ACTIVE" } <= 2 -> "Seen"
        else -> "Seen by ${by.size}"
    }
}

@Composable
private fun Bubble(
    m: Message, mine: Boolean, showName: Boolean, tail: Boolean, starred: Boolean, failed: Boolean, seen: String,
    onLong: () -> Unit, onSwipeReply: () -> Unit, onRetry: () -> Unit, onReact: (String) -> Unit, myUid: String,
    handles: List<String> = emptyList(),
    onVote: (Int) -> Unit = {},
    familyId: String = "",
    chatId: String = "",
    onOpenPhoto: (ChatRepository.Attachment) -> Unit = {}
) {
    var drag by remember { mutableFloatStateOf(0f) }
    val sticker = if (!m.deletedForAll && m.pollOptions.isEmpty() && m.attachment == null) com.familyhub.app.core.chat.Stickers.parse(m.text) else null
    val emojiOnly = sticker != null || (!m.deletedForAll && m.pollOptions.isEmpty() && isEmojiOnly(m.text))
    val bg = when {
        emojiOnly -> Color.Transparent
        mine -> MaterialTheme.colorScheme.primary
        else -> MaterialTheme.colorScheme.surfaceVariant
    }
    val fg = if (mine && !emojiOnly) Color.White else MaterialTheme.colorScheme.onSurface
    val shape = RoundedCornerShape(
        topStart = 18.dp, topEnd = 18.dp,
        bottomStart = if (!mine && tail) 4.dp else 18.dp, bottomEnd = if (mine && tail) 4.dp else 18.dp
    )
    Column(
        modifier = Modifier.fillMaxWidth().padding(top = if (showName) 6.dp else 0.dp),
        horizontalAlignment = if (mine) Alignment.End else Alignment.Start
    ) {
        if (showName) Text(m.senderName, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(start = 10.dp, bottom = 2.dp))
        Box(
            Modifier
                .offset { IntOffset(drag.roundToInt(), 0) }
                .pointerInput(m.id) {
                    detectHorizontalDragGestures(
                        onDragEnd = { if (drag > 120f) onSwipeReply(); drag = 0f },
                        onDragCancel = { drag = 0f },
                        onHorizontalDrag = { _, d -> drag = (drag + d).coerceIn(0f, 180f) }
                    )
                }
                .widthIn(max = 300.dp)
                .clip(shape)
                .background(bg)
                .combinedClickableCompat(onLong)
                .padding(horizontal = if (emojiOnly) 2.dp else 12.dp, vertical = if (emojiOnly) 0.dp else 8.dp)
        ) {
            Column {
                if (m.forwarded) Text("Forwarded", style = MaterialTheme.typography.labelSmall, color = fg.copy(alpha = 0.7f))
                if (m.replyToId.isNotBlank() && !m.deletedForAll) {
                    Surface(shape = RoundedCornerShape(8.dp), color = fg.copy(alpha = 0.12f), modifier = Modifier.padding(bottom = 4.dp)) {
                        Column(Modifier.padding(6.dp)) {
                            Text(m.replyToName, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold, color = fg)
                            Text(com.familyhub.app.core.chat.Stickers.preview(m.replyToText), style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis, color = fg.copy(alpha = 0.85f))
                        }
                    }
                }
                when {
                    m.deletedForAll -> Text("This message was deleted", color = fg.copy(alpha = 0.7f), style = MaterialTheme.typography.bodyMedium)
                    sticker != null -> StickerView(sticker, 120.dp)
                    emojiOnly -> Text(m.text, fontSize = 44.sp, lineHeight = 52.sp)
                    m.pollOptions.size >= 2 -> PollBody(m, fg, myUid, onVote)
                    m.attachment != null -> AttachmentView(familyId, chatId, m.attachment, fg, onOpenPhoto)
                    // A Tenor/GIPHY link or pasted embed snippet: a clean card, never raw HTML (owner recording, 4 Dec 2026).
                    com.familyhub.app.core.chat.SharedGifs.parse(m.text) != null -> {
                        val gif = com.familyhub.app.core.chat.SharedGifs.parse(m.text)!!
                        val context = LocalContext.current
                        Column(Modifier.semantics(mergeDescendants = true) {}) {
                            Text("🎞️ GIF", color = fg, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                            if (gif.title.isNotBlank()) Text(gif.title, color = fg, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            TextButton(onClick = {
                                try { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(gif.pageUrl))) }
                                catch (_: Exception) { Toast.makeText(context, "No browser available", Toast.LENGTH_LONG).show() }
                            }, contentPadding = PaddingValues(horizontal = 0.dp)) { Text(if (gif.pageUrl.contains("giphy")) "Open on GIPHY" else "Open on Tenor", color = fg) }
                        }
                    }
                    else -> {
                        Text(mentionText(m.text, handles), color = fg, style = MaterialTheme.typography.bodyLarge)
                        ChatLocationLink.url(m.text)?.let { mapUrl ->
                            val context = LocalContext.current
                            TextButton(onClick = {
                                try {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(mapUrl)))
                                } catch (_: Exception) {
                                    Toast.makeText(context, "No map app available", Toast.LENGTH_LONG).show()
                                }
                            }) { Text("📍 Open shared location") }
                        }
                    }
                }
                Row(Modifier.align(Alignment.End), verticalAlignment = Alignment.CenterVertically) {
                    if (starred) Icon(Icons.Outlined.Star, "Starred", tint = fg.copy(alpha = 0.7f), modifier = Modifier.size(12.dp))
                    if (m.editedAt != null && !m.deletedForAll) Text("edited ", style = MaterialTheme.typography.labelSmall, color = fg.copy(alpha = 0.7f))
                    Text(timeText(m.at), style = MaterialTheme.typography.labelSmall, color = fg.copy(alpha = 0.7f))
                    if (mine && m.pending && !failed) Icon(Icons.Outlined.Schedule, "Sending", tint = fg.copy(alpha = 0.7f), modifier = Modifier.padding(start = 3.dp).size(12.dp))
                }
            }
        }
        if (m.reactions.isNotEmpty()) {
            val grouped = m.reactions.values.groupingBy { it }.eachCount()
            Row(Modifier.padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                grouped.forEach { (e, n) ->
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (m.reactions[myUid] == e) MaterialTheme.colorScheme.primary.copy(alpha = 0.18f) else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f),
                        modifier = Modifier.clip(RoundedCornerShape(12.dp)).clickable { onReact(e) }
                    ) { Text(if (n > 1) "$e $n" else e, modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp), fontSize = 13.sp) }
                }
            }
        }
        if (failed) TextButton(onClick = onRetry) { Icon(Icons.Outlined.ErrorOutline, null, tint = MaterialTheme.colorScheme.error); Spacer(Modifier.width(4.dp)); Text("Not sent. Retry", color = MaterialTheme.colorScheme.error) }
        else if (seen.isNotBlank()) Text(seen, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f), modifier = Modifier.padding(end = 6.dp, top = 1.dp))
    }
}

@OptIn(ExperimentalFoundationApi::class)
private fun Modifier.combinedClickableCompat(onLong: () -> Unit): Modifier = this.combinedClickable(onClick = {}, onLongClick = onLong)

/** A sticker: a large emoji on a soft gradient badge with a white edge (drawn in the app, no text in it). */
@Composable
fun StickerView(st: com.familyhub.app.core.chat.Stickers.Sticker, size: androidx.compose.ui.unit.Dp) {
    Box(
        modifier = Modifier
            .size(size)
            .semantics { contentDescription = "Sticker: " + st.label }
            .shadow(6.dp, RoundedCornerShape(size / 3))
            .clip(RoundedCornerShape(size / 3))
            .background(androidx.compose.ui.graphics.Brush.linearGradient(listOf(Color(st.from), Color(st.to))))
            .border(3.dp, Color.White, RoundedCornerShape(size / 3)),
        contentAlignment = Alignment.Center
    ) {
        Text(st.emoji, fontSize = (size.value * 0.5f).sp, lineHeight = (size.value * 0.6f).sp)
    }
}

/** Small offline reaction GIF library; previews are static, sent files remain animated. */
@Composable
private fun LocalGifLibrary(onSend: (String) -> Unit) {
    val context = LocalContext.current
    var query by remember { mutableStateOf("") }
    val gifs = remember(query) { ChatGifCatalog.search(query) }
    Column(Modifier.fillMaxWidth().padding(16.dp)) {
        Text("Search GIF reactions", style = MaterialTheme.typography.titleMedium)
        Text("Bundled with the app. No online GIF search or tracking.", style = MaterialTheme.typography.labelSmall)
        OutlinedTextField(query, onValueChange = { query = it.take(60) },
            singleLine = true, label = { Text("Search GIFs") }, modifier = Modifier.fillMaxWidth())
        if (gifs.isEmpty()) Text("No matching GIFs", Modifier.padding(12.dp))
        else androidx.compose.foundation.lazy.grid.LazyVerticalGrid(
            columns = androidx.compose.foundation.lazy.grid.GridCells.Adaptive(112.dp),
            modifier = Modifier.heightIn(max = 330.dp).fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(gifs.size) { index ->
                val gif = gifs[index]
                val bitmap = remember(gif.id) {
                    runCatching {
                        context.assets.open("chat-gifs/${gif.id}.gif").use { BitmapFactory.decodeStream(it)?.asImageBitmap() }
                    }.getOrNull()
                }
                Column(Modifier.clip(RoundedCornerShape(12.dp))
                    .clickable { onSend(gif.id) }.padding(6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    // Bundled GIFs play in the picker (Android 9+), from the app itself: no network, nothing shared.
                    val animated = remember(gif.id) {
                        if (android.os.Build.VERSION.SDK_INT >= 28) runCatching {
                            android.graphics.ImageDecoder.decodeDrawable(android.graphics.ImageDecoder.createSource(context.assets, "chat-gifs/${gif.id}.gif"))
                        }.getOrNull() else null
                    }
                    DisposableEffect(animated) {
                        (animated as? android.graphics.drawable.Animatable)?.start()
                        onDispose { (animated as? android.graphics.drawable.Animatable)?.stop() }
                    }
                    when {
                        animated != null -> androidx.compose.ui.viewinterop.AndroidView(
                            factory = { c -> android.widget.ImageView(c).apply { scaleType = android.widget.ImageView.ScaleType.FIT_CENTER; contentDescription = gif.label } },
                            update = { v -> v.setImageDrawable(animated) },
                            modifier = Modifier.height(68.dp).fillMaxWidth()
                        )
                        bitmap != null -> Image(bitmap, gif.label, Modifier.height(68.dp).fillMaxWidth(), contentScale = ContentScale.Fit)
                        else -> Text("🎞", fontSize = 32.sp)
                    }
                    Text(gif.label, style = MaterialTheme.typography.labelSmall, maxLines = 1)
                }
            }
        }
    }
}

/** The emoji keyboard: recent emojis first, then AndroidX's emoji picker (free, Apache 2.0) with every emoji; and stickers. */
@Composable
private fun EmojiPanel(onPick: (String) -> Unit, onSticker: ((com.familyhub.app.core.chat.Stickers.Sticker) -> Unit)? = null) {
    val context = LocalContext.current
    val recent = remember { ChatPrefs.recentEmojis(context) }
    var stickers by remember { mutableStateOf(false) }
    var emojiQuery by remember { mutableStateOf("") }
    Column(Modifier.fillMaxWidth().height(300.dp)) {
        // Reactions are emojis only; the Stickers tab is for sending.
        if (onSticker != null) Row(Modifier.padding(horizontal = 8.dp, vertical = 2.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = !stickers, onClick = { stickers = false }, label = { Text("Emoji") })
            FilterChip(selected = stickers, onClick = { stickers = true }, label = { Text("Stickers") })
        }
        if (stickers && onSticker != null) {
            androidx.compose.foundation.lazy.grid.LazyVerticalGrid(
                columns = androidx.compose.foundation.lazy.grid.GridCells.Adaptive(76.dp),
                modifier = Modifier.fillMaxSize().padding(8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(com.familyhub.app.core.chat.Stickers.ALL.size) { i ->
                    val st = com.familyhub.app.core.chat.Stickers.ALL[i]
                    Box(Modifier.clip(RoundedCornerShape(22.dp)).clickable { onSticker?.invoke(st) }.padding(2.dp)) { StickerView(st, 70.dp) }
                }
            }
            return@Column
        }
        OutlinedTextField(
            value = emojiQuery, onValueChange = { emojiQuery = it.take(48) },
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp),
            singleLine = true, label = { Text("Search emoji") },
            placeholder = { Text("smile, love, birthday, diwali…") }
        )
        if (emojiQuery.isNotBlank()) {
            val matches = remember(emojiQuery) { ChatEmojiLookup.search(emojiQuery) }
            if (matches.isEmpty()) Text("No matching emoji", Modifier.padding(12.dp))
            else androidx.compose.foundation.lazy.grid.LazyVerticalGrid(
                columns = androidx.compose.foundation.lazy.grid.GridCells.Adaptive(48.dp),
                modifier = Modifier.fillMaxSize().padding(8.dp)
            ) {
                items(matches.size) { index ->
                    val symbol = matches[index]
                    Box(Modifier.size(44.dp).clip(RoundedCornerShape(10.dp))
                        .clickable { onPick(symbol) }, contentAlignment = Alignment.Center) {
                        Text(symbol, fontSize = 26.sp)
                    }
                }
            }
            return@Column
        }
        if (recent.isNotEmpty()) Row(Modifier.padding(horizontal = 8.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            recent.take(8).forEach { e -> Text(e, fontSize = 24.sp, modifier = Modifier.clip(CircleShape).clickable { onPick(e) }.padding(4.dp)) }
        }
        AndroidView(
            factory = { ctx -> androidx.emoji2.emojipicker.EmojiPickerView(ctx).apply { setOnEmojiPickedListener { item -> onPick(item.emoji) } } },
            modifier = Modifier.fillMaxSize()
        )
    }
}

@Composable
private fun SheetItem(close: () -> Unit, icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, action: () -> Unit) =
    ListItem(headlineContent = { Text(label) }, leadingContent = { Icon(icon, null) }, modifier = Modifier.clickable { close(); action() })

/** Message text with @mentions of family members in bold. */
private fun mentionText(text: String, handles: List<String>): androidx.compose.ui.text.AnnotatedString {
    val ranges = Mentions.ranges(text, handles)
    if (ranges.isEmpty()) return androidx.compose.ui.text.AnnotatedString(text)
    return androidx.compose.ui.text.buildAnnotatedString {
        append(text)
        ranges.forEach { r -> addStyle(androidx.compose.ui.text.SpanStyle(fontWeight = FontWeight.Bold), r.first, r.last + 1) }
    }
}

/** A poll inside a bubble: the question, then each answer with its votes. Tap an answer to vote; tap again to undo. */
@Composable
private fun PollBody(m: Message, fg: Color, myUid: String, onVote: (Int) -> Unit) {
    val total = m.votes.size
    val mine = m.votes[myUid]
    Column(Modifier.widthIn(min = 220.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.Poll, contentDescription = null, tint = fg, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(6.dp))
            Text(m.text, color = fg, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
        }
        m.pollOptions.forEachIndexed { i, option ->
            val count = m.votes.values.count { it == i }
            val share = if (total == 0) 0f else count.toFloat() / total
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable { onVote(i) }.padding(vertical = 4.dp, horizontal = 2.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        if (mine == i) Icons.Outlined.CheckCircle else Icons.Outlined.RadioButtonUnchecked,
                        contentDescription = if (mine == i) "Your vote" else null,
                        tint = fg, modifier = Modifier.size(18.dp)
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(option, color = fg, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                    Text(count.toString(), color = fg, style = MaterialTheme.typography.labelLarge)
                }
                Box(Modifier.padding(start = 26.dp, top = 4.dp).fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(fg.copy(alpha = 0.18f))) {
                    Box(Modifier.fillMaxWidth(share).fillMaxHeight().clip(RoundedCornerShape(2.dp)).background(fg.copy(alpha = 0.8f)))
                }
            }
        }
        Text(
            if (total == 1) "1 vote" else "$total votes",
            color = fg.copy(alpha = 0.7f), style = MaterialTheme.typography.labelSmall
        )
    }
}

/** Ask a question with 2 to 6 answers. */
@Composable
private fun PollDialog(onDismiss: () -> Unit, onSend: (String, List<String>) -> Unit) {
    var question by remember { mutableStateOf("") }
    val options = remember { mutableStateListOf("", "") }
    val ready = question.isNotBlank() && options.count { it.isNotBlank() } >= 2
    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text("New poll") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                GlassInputField(
                    value = question, onValueChange = { question = it.take(300) },
                    label = { Text("Question") }, maxLines = 3, modifier = Modifier.fillMaxWidth()
                )
                options.forEachIndexed { i, o ->
                    GlassInputField(
                        value = o, onValueChange = { options[i] = it.take(ChatRepository.POLL_OPTION_MAX) },
                        label = { Text("Answer ${i + 1}") }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                        trailingIcon = if (options.size > 2) {
                            { IconButton(onClick = { options.removeAt(i) }) { Icon(Icons.Outlined.Close, "Remove answer") } }
                        } else null
                    )
                }
                if (options.size < ChatRepository.POLL_MAX) TextButton(onClick = { options.add("") }) {
                    Icon(Icons.Outlined.Add, null)
                    Spacer(Modifier.width(4.dp))
                    Text("Add answer")
                }
                Text(
                    "Everyone in this chat can vote once and change their vote. Chat members can see who voted for what.",
                    style = MaterialTheme.typography.bodySmall
                )
            }
        },
        confirmButton = {
            TextButton(enabled = ready, onClick = { onSend(question.trim(), options.map { it.trim() }.filter { it.isNotEmpty() }) }) {
                Text("Send", fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

/** A short notice for a chat change that could not be saved (reactions, pins, retries), instead of failing silently. */
private fun chatToast(ctx: Context, text: String) = android.widget.Toast.makeText(ctx, text, android.widget.Toast.LENGTH_SHORT).show()
