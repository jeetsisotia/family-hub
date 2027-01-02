package com.familyhub.app.calling

import android.content.Context
import com.familyhub.app.data.remote.CallRepository
import com.familyhub.app.data.remote.GroupCall
import com.familyhub.app.data.remote.GroupCallRepository
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.update
import org.webrtc.PeerConnection
import org.webrtc.VideoTrack

enum class GroupPhase { IDLE, RINGING, IN_CALL, ENDED }

data class GroupUi(
    val phase: GroupPhase = GroupPhase.IDLE,
    val callId: String = "",
    val hostUid: String = "",
    val hostName: String = "",
    val video: Boolean = false,
    val names: Map<String, String> = emptyMap(),
    val invited: List<String> = emptyList(),
    val joined: List<String> = emptyList(),
    /** Each other person's connection: connecting, connected, reconnecting, failed. */
    val peerStates: Map<String, String> = emptyMap(),
    val quality: Map<String, GroupCallMath.Quality> = emptyMap(),
    val speaking: String? = null,
    val muted: Boolean = false,
    val cameraOn: Boolean = false,
    val speaker: Boolean = false,
    val startedAt: Long = 0,
    val message: String = ""
)

/**
 * Runs family group calls (up to 4 people, each pair connected directly). One-to-one calls stay in
 * [CallManager]; a phone in one kind of call does not ring for the other.
 */
object GroupCallManager {
    private val repo = GroupCallRepository()
    private val _ui = MutableStateFlow(GroupUi())
    val ui: StateFlow<GroupUi> = _ui.asStateFlow()
    private val _videos = MutableStateFlow<Map<String, VideoTrack>>(emptyMap())
    val remoteVideos: StateFlow<Map<String, VideoTrack>> = _videos.asStateFlow()
    private val _history = MutableStateFlow<List<GroupCall>>(emptyList())
    val history: StateFlow<List<GroupCall>> = _history.asStateFlow()

    private class Owner(val context: Context, val lease: CallSessions.Lease, var name: String) {
        val job = SupervisorJob()
        val scope = CoroutineScope(job + Dispatchers.Main)
    }
    private class Call(val owner: Owner, val id: String) {
        val name = owner.name
        val job = SupervisorJob(owner.job)
        val scope = CoroutineScope(job + Dispatchers.Main)
        val peers = mutableMapOf<String, Peer>()
        val retries = mutableMapOf<String, Int>()
        var joining = false
    }
    private class Peer(val call: Call, val uid: String) {
        var job: Job? = null
        var nonce = ""
        var answered = ""
    }

    var engine: GroupCallEngine? = null
        private set
    private var owner: Owner? = null
    private var call: Call? = null
    private var listJob: Job? = null
    private var endedMarker: Any? = null
    private val dismissed = mutableSetOf<String>()

    private fun current(o: Owner) = owner === o && o.lease.isCurrent()
    private fun current(c: Call) = call === c && current(c.owner)
    private fun current(p: Peer) = current(p.call) && p.call.peers[p.uid] === p
    private fun requireOwner(o: Owner) { if (!current(o)) throw CancellationException("The group call account or family changed.") }
    private fun requireCall(c: Call) { if (!current(c)) throw CancellationException("The group call ended or changed.") }
    private suspend fun checkpoint(o: Owner) { currentCoroutineContext().ensureActive(); requireOwner(o) }
    private suspend fun checkpoint(c: Call) { currentCoroutineContext().ensureActive(); requireCall(c) }
    private suspend fun checkpoint(p: Peer) {
        currentCoroutineContext().ensureActive()
        if (!current(p)) throw CancellationException("The group call peer changed.")
    }
    private fun selected(lease: CallSessions.Lease?): Owner? = owner?.takeIf { it.lease === lease && current(it) }
    fun hasLiveCall(): Boolean = call?.let(::current) == true

    fun attach(context: Context, fid: String, uid: String, name: String, lease: CallSessions.Lease) {
        if (!lease.isCurrent() || lease.familyId != fid || lease.uid != uid) return
        val existing = owner
        if (existing != null && existing.lease === lease && current(existing)) {
            existing.name = name
            if (listJob?.isActive != true) watch(existing)
            return
        }
        resetSession()
        if (!lease.isCurrent()) return
        MissedCalls.clearLegacyNotifications(context.applicationContext)
        val o = Owner(context.applicationContext, lease, name)
        owner = o
        watch(o)
        o.scope.launch {
            var ringingId = ""
            _ui.collect { u ->
                checkpoint(o)
                if (u.phase == GroupPhase.RINGING && u.callId != ringingId) {
                    ringingId = u.callId
                    com.familyhub.app.work.Notifier.ringing(o.context,
                        u.hostName.ifBlank { "A family member" } + " started a group call",
                        if (u.video) "Video · open SARAH AI to join" else "Voice · open SARAH AI to join", slot = 1)
                } else if (u.phase != GroupPhase.RINGING && ringingId.isNotEmpty()) {
                    ringingId = ""
                    com.familyhub.app.work.Notifier.stopRinging(o.context, slot = 1)
                }
            }
        }
    }

    private fun watch(o: Owner) {
        listJob?.cancel()
        listJob = o.scope.launch {
            repo.observeMine(o.lease.familyId, o.lease.uid).collect { list -> checkpoint(o); onCalls(o, list) }
        }
    }

    fun detach() = resetSession()

    internal fun resetSession() {
        val old = owner
        owner = null
        call = null
        endedMarker = null
        old?.job?.cancel()
        listJob = null
        val oldEngine = engine
        engine = null
        oldEngine?.listener = null
        oldEngine?.close()
        _videos.value = emptyMap()
        _history.value = emptyList()
        _ui.value = GroupUi()
        dismissed.clear()
        old?.let {
            com.familyhub.app.work.Notifier.stopRinging(it.context, slot = 1)
            CallService.stop(it.context)
            MissedCalls.clearNotifications(it.context, it.lease)
        }
    }

    private fun onCalls(o: Owner, list: List<GroupCall>) {
        requireOwner(o)
        _history.value = list
        val now = System.currentTimeMillis()
        val cur = _ui.value
        if (call == null && (cur.phase == GroupPhase.IDLE || cur.phase == GroupPhase.ENDED)) {
            val busy = CallManager.hasLiveCall()
            val ring = list.firstOrNull { GroupCallMath.rings(o.lease.uid, it.hostUid, it.memberUids, it.joined, it.state, it.clientAt, now, dismissed, it.id) }
            if (ring != null && !busy) {
                call = Call(o, ring.id)
                endedMarker = null
                _ui.value = GroupUi(GroupPhase.RINGING, ring.id, ring.hostUid, ring.hostName, ring.video, ring.names, ring.memberUids, ring.joined)
            }
        }
        if (cur.phase == GroupPhase.RINGING) {
            val record = list.firstOrNull { it.id == cur.callId }
            if (record == null || record.state != "open" || now - record.clientAt > GroupCallMath.RING_MS) {
                call?.takeIf { current(it) && it.id == cur.callId }?.let { finish(it, "", silent = true) }
                if (record != null && o.lease.uid !in record.joined) MissedCalls.notify(o.context, o.lease, record.id, record.hostName, group = true)
            }
        }
        list.filter { it.hostUid != o.lease.uid && o.lease.uid in it.memberUids && o.lease.uid !in it.joined && (it.state == "ended" || now - it.clientAt > GroupCallMath.RING_MS) && now - it.clientAt < 86_400_000L }
            .forEach { MissedCalls.notify(o.context, o.lease, it.id, it.hostName, group = true) }
    }

    fun start(invited: Map<String, String>, video: Boolean, expectedLease: CallSessions.Lease? = CallSessions.captureCurrent()): String? {
        val o = selected(expectedLease) ?: return "The account or family changed. Review the call again."
        val invitees = invited.toMap()
        GroupCallMath.canStart(o.lease.uid, invitees.keys.toList())?.let { return it }
        if (call != null || _ui.value.phase == GroupPhase.IN_CALL) return "You are already in a group call."
        if (CallManager.hasLiveCall()) return "You are already in a call."
        val c = Call(o, CallRepository().newCallId())
        call = c
        endedMarker = null
        c.joining = true
        c.scope.launch {
            try {
                checkpoint(c)
                repo.start(o.lease.familyId, c.id, o.lease.uid, c.name, invitees, video)
                checkpoint(c)
                enter(c, video, o.lease.uid, c.name, invitees + (o.lease.uid to c.name), listOf(o.lease.uid) + invitees.keys)
                c.scope.launch {
                    delay(GroupCallMath.RING_MS); checkpoint(c)
                    val u = _ui.value
                    if (u.phase == GroupPhase.IN_CALL && u.joined.none { it != o.lease.uid }) {
                        try { repo.end(o.lease.familyId, c.id) }
                        catch (cancelled: CancellationException) { throw cancelled }
                        catch (_: Exception) { }
                        checkpoint(c)
                        finish(c, "No one answered.")
                    }
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (current(c)) finish(c, "Could not start the group call. Check your internet and try again.") }
        }
        return null
    }

    fun accept(expectedCallId: String = _ui.value.callId, expectedLease: CallSessions.Lease? = CallSessions.captureCurrent()) {
        val o = selected(expectedLease) ?: return
        val c = call?.takeIf { current(it) && it.id == expectedCallId && it.owner === o } ?: return
        val u = _ui.value
        if (u.phase != GroupPhase.RINGING || c.joining || CallManager.hasLiveCall()) return
        c.joining = true
        c.scope.launch {
            try {
                checkpoint(c)
                repo.join(o.lease.familyId, c.id, o.lease.uid)
                checkpoint(c)
                enter(c, u.video, u.hostUid, u.hostName, u.names.toMap(), u.invited.toList())
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (current(c)) finish(c, "Could not join the call.") }
        }
    }

    fun decline() {
        val c = call?.takeIf { current(it) } ?: return
        if (_ui.value.phase != GroupPhase.RINGING) return
        finish(c, "", silent = true)
    }

    private fun enter(c: Call, video: Boolean, hostUid: String, hostName: String, names: Map<String, String>, invited: List<String>) {
        requireCall(c)
        val o = c.owner
        val e = GroupCallEngine(o.context)
        engine = e
        e.listener = object : GroupCallEngine.Listener {
            override fun onPeerState(uid: String, state: PeerConnection.PeerConnectionState) {
                c.scope.launch { checkpoint(c); onPeerState(c, uid, state) }
            }
            override fun onRemoteVideo(uid: String, track: VideoTrack?) {
                c.scope.launch { checkpoint(c); _videos.update { if (track == null) it - uid else it + (uid to track) } }
            }
        }
        try { e.prepare(video); requireCall(c) }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { if (current(c)) finish(c, "Could not use the microphone or camera."); return }
        MissedCalls.markSeen(o.context, o.lease, c.id)
        CallService.start(o.context, "Group call")
        c.joining = false
        _ui.value = GroupUi(GroupPhase.IN_CALL, c.id, hostUid, hostName, video, names, invited, listOf(o.lease.uid),
            cameraOn = video, speaker = video, startedAt = System.currentTimeMillis())
        c.scope.launch { statsLoop(c, e) }
        c.scope.launch {
            repo.observe(o.lease.familyId, c.id).collect { record ->
                checkpoint(c)
                if (record == null) return@collect
                if (record.state == "ended") { finish(c, "The call has ended."); return@collect }
                onJoined(c, e, record.joined)
                _ui.update { it.copy(joined = record.joined, names = it.names + record.names) }
            }
        }
    }

    private fun onJoined(c: Call, e: GroupCallEngine, joined: List<String>) {
        requireCall(c)
        GroupCallMath.gone(joined, c.peers.keys.toList()).forEach { dropPeer(c, e, it) }
        joined.filter { it != c.owner.lease.uid && it !in c.peers }.forEach { uid ->
            val p = Peer(c, uid)
            c.peers[uid] = p
            _ui.update { it.copy(peerStates = it.peerStates + (uid to "connecting")) }
            p.job = c.scope.launch {
                try {
                    checkpoint(p)
                    val lease = c.owner.lease
                    if (GroupCallMath.isOfferer(lease.uid, uid)) {
                        val sdp = e.offerTo(uid)
                        checkpoint(p)
                        if (sdp == null) { markFailed(p); return@launch }
                        p.nonce = java.util.UUID.randomUUID().toString().take(8)
                        try { repo.sendSignal(lease.familyId, c.id, lease.uid, uid, "offer", sdp, p.nonce) }
                        catch (cancelled: CancellationException) { throw cancelled }
                        catch (_: Exception) { }
                        checkpoint(p)
                        repo.observeSignal(lease.familyId, c.id, uid, lease.uid, "answer").collect { answer ->
                            checkpoint(p)
                            if (answer != null && answer.nonce == p.nonce) {
                                p.nonce = ""
                                val applied = e.applyAnswer(uid, answer.sdp)
                                checkpoint(p)
                                if (!applied) markFailed(p)
                            }
                        }
                    } else {
                        repo.observeSignal(lease.familyId, c.id, uid, lease.uid, "offer").collect { offer ->
                            checkpoint(p)
                            if (offer != null && offer.nonce != p.answered) {
                                p.answered = offer.nonce
                                val answer = e.answer(uid, offer.sdp)
                                checkpoint(p)
                                if (answer == null) markFailed(p) else {
                                    try { repo.sendSignal(lease.familyId, c.id, lease.uid, uid, "answer", answer, offer.nonce) }
                                    catch (cancelled: CancellationException) { throw cancelled }
                                    catch (_: Exception) { }
                                    checkpoint(p)
                                }
                            }
                        }
                    }
                } catch (cancelled: CancellationException) { throw cancelled }
                catch (_: Exception) { if (current(p)) markFailed(p) }
            }
        }
    }

    private fun dropPeer(c: Call, e: GroupCallEngine, uid: String) {
        requireCall(c)
        c.peers.remove(uid)?.job?.cancel()
        c.retries.remove(uid)
        e.closePeer(uid)
        _ui.update { it.copy(peerStates = it.peerStates - uid, quality = it.quality - uid) }
    }

    private fun markFailed(p: Peer) {
        if (current(p)) _ui.update { it.copy(peerStates = it.peerStates + (p.uid to "failed")) }
    }

    private fun onPeerState(c: Call, uid: String, state: PeerConnection.PeerConnectionState) {
        requireCall(c)
        val p = c.peers[uid] ?: return
        val label = when (state) {
            PeerConnection.PeerConnectionState.CONNECTED -> "connected"
            PeerConnection.PeerConnectionState.DISCONNECTED -> "reconnecting"
            PeerConnection.PeerConnectionState.FAILED -> "failed"
            PeerConnection.PeerConnectionState.CLOSED -> return
            else -> "connecting"
        }
        _ui.update { it.copy(peerStates = it.peerStates + (uid to label)) }
        if (state == PeerConnection.PeerConnectionState.FAILED && GroupCallMath.isOfferer(c.owner.lease.uid, uid)) {
            val n = (c.retries[uid] ?: 0) + 1
            c.retries[uid] = n
            if (n <= 2) c.scope.launch {
                delay(3_000); checkpoint(p)
                val e = engine ?: return@launch
                c.peers.remove(uid)?.job?.cancel()
                onJoined(c, e, _ui.value.joined)
            }
        }
    }

    private suspend fun statsLoop(c: Call, e: GroupCallEngine) {
        while (current(c) && _ui.value.phase == GroupPhase.IN_CALL) {
            delay(2_000); checkpoint(c)
            val stats = try { e.stats() }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { checkpoint(c); continue }
            checkpoint(c)
            _ui.update { it.copy(quality = stats.mapValues { v -> GroupCallMath.quality(v.value.rttMs, v.value.loss) },
                speaking = GroupCallMath.activeSpeaker(stats.mapValues { v -> v.value.audioLevel })) }
        }
    }

    /** Emulator check screens only: inert sample state, with no connection. */
    fun showForDemo(u: GroupUi) { _ui.value = u }

    fun toggleMute() { if (call?.let(::current) != true) return; val m = !_ui.value.muted; engine?.setMuted(m); _ui.update { it.copy(muted = m) } }
    fun toggleCamera() { if (call?.let(::current) != true) return; val on = !_ui.value.cameraOn; engine?.setCameraOn(on); _ui.update { it.copy(cameraOn = on) } }
    fun switchCamera() { if (call?.let(::current) == true) engine?.switchCamera() }
    fun toggleSpeaker() { if (call?.let(::current) != true) return; val on = !_ui.value.speaker; engine?.setSpeaker(on); _ui.update { it.copy(speaker = on) } }

    fun leave(endForAll: Boolean = false) {
        val c = call?.takeIf { current(it) } ?: return
        val o = c.owner
        val u = _ui.value
        if (u.phase != GroupPhase.IN_CALL) return
        val others = u.joined.filter { it != o.lease.uid }
        o.scope.launch {
            try {
                checkpoint(o)
                try { repo.leave(o.lease.familyId, c.id, o.lease.uid) }
                catch (cancelled: CancellationException) { throw cancelled }
                catch (_: Exception) { }
                checkpoint(o)
                if ((endForAll && u.hostUid == o.lease.uid) || others.isEmpty()) {
                    try { repo.end(o.lease.familyId, c.id) }
                    catch (cancelled: CancellationException) { throw cancelled }
                    catch (_: Exception) { }
                    checkpoint(o)
                }
                repo.cleanUp(o.lease.familyId, c.id, o.lease.uid, u.invited.toList()) { requireOwner(o) }
                checkpoint(o)
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { }
        }
        finish(c, "You left the call.")
    }

    private fun finish(c: Call, message: String, silent: Boolean = false) {
        if (!current(c)) return
        call = null
        c.job.cancel()
        val oldEngine = engine
        engine = null
        oldEngine?.listener = null
        oldEngine?.close()
        _videos.value = emptyMap()
        com.familyhub.app.work.Notifier.stopRinging(c.owner.context, slot = 1)
        CallService.stop(c.owner.context)
        dismissed += c.id
        val marker = Any()
        endedMarker = marker
        _ui.value = if (silent) GroupUi() else GroupUi(phase = GroupPhase.ENDED, message = message)
        c.owner.scope.launch {
            delay(2_500); checkpoint(c.owner)
            if (endedMarker === marker && call == null && _ui.value.phase == GroupPhase.ENDED) _ui.value = GroupUi()
        }
    }
}

/** Account/family-scoped de-duplication; legacy unowned IDs are preserved but never assigned to a user. */
object MissedCalls {
    private const val PREFS = "missed_calls"
    /** The missed calls have a range of their own. Up to Build 400 it was 4400 to 5423, among the numbers of other notices. */
    private const val FIRST_NOTE = 4_400_000
    fun noteNumber(id: Int): Int = FIRST_NOTE + (id and 0xFFFF)
    private const val LEGACY_CLEARED = "legacy_notifications_cleared_v2"
    private fun key(lease: CallSessions.Lease) = "ids:" + lease.uid.length + ":" + lease.uid + ":" + lease.familyId
    private fun notificationId(lease: CallSessions.Lease, callId: String) = (key(lease) + ":" + callId).hashCode()

    /** Retire only known pre-isolation notification IDs once, before any scoped notification is posted. */
    @Synchronized
    fun clearLegacyNotifications(ctx: Context) {
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (prefs.getBoolean(LEGACY_CLEARED, false)) return
        for (id in prefs.getStringSet("ids", emptySet()).orEmpty()) runCatching {
            androidx.core.app.NotificationManagerCompat.from(ctx).cancel(4400 + (id.hashCode() and 0x3FF))
        }
        // Preserve the unowned IDs; do not assign them to the next user or repeat cancellation later.
        prefs.edit().putBoolean(LEGACY_CLEARED, true).apply()
    }

    fun markSeen(ctx: Context, lease: CallSessions.Lease, callId: String) {
        lease.requireCurrent()
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val seen = prefs.getStringSet(key(lease), emptySet()).orEmpty()
        if (callId !in seen) prefs.edit().putStringSet(key(lease), (seen + callId).toList().takeLast(200).toSet()).apply()
    }

    fun notify(ctx: Context, lease: CallSessions.Lease, callId: String, fromName: String, group: Boolean) {
        lease.requireCurrent()
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (callId in prefs.getStringSet(key(lease), emptySet()).orEmpty()) return
        markSeen(ctx, lease, callId)
        lease.requireCurrent()
        val who = fromName.ifBlank { "A family member" }
        com.familyhub.app.work.Notifier.missedCall(ctx, notificationId(lease, callId),
            if (group) "Missed group call" else "Missed call", if (group) who + " started a group call" else who + " called you")
    }

    fun clearNotifications(ctx: Context, lease: CallSessions.Lease) {
        val seen = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet(key(lease), emptySet()).orEmpty()
        for (id in seen) runCatching {
            // Only the numbers of this person's missed calls; the second one for a call missed before the update to Build 401.
            val notes = androidx.core.app.NotificationManagerCompat.from(ctx)
            notes.cancel(noteNumber(notificationId(lease, id)))
            notes.cancel(4400 + (notificationId(lease, id) and 0x3FF))
        }
    }
}
