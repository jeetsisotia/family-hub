package com.familyhub.app.calling

import android.content.Context
import com.familyhub.app.data.remote.CallRecord
import com.familyhub.app.data.remote.CallRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.webrtc.PeerConnection
import org.webrtc.VideoTrack

enum class CallPhase { IDLE, INCOMING, CALLING, CONNECTING, ACTIVE, ENDED }

data class CallUi(
    val phase: CallPhase = CallPhase.IDLE,
    val callId: String = "",
    val peerUid: String = "",
    val peerName: String = "",
    val video: Boolean = false,
    val outgoing: Boolean = false,
    val muted: Boolean = false,
    val cameraOn: Boolean = true,
    val speaker: Boolean = false,
    val bluetooth: Boolean = false,
    val reconnecting: Boolean = false,
    val connectedAt: Long = 0L,
    val message: String = ""
)

/**
 * Runs the one call that can be active at a time. Beta: calls only ring while Family Hub is open, and without
 * a relay server some networks cannot connect (the call then ends with a clear message).
 */
object CallManager {
    private val repo = CallRepository()
    private val _ui = MutableStateFlow(CallUi())
    val ui: StateFlow<CallUi> = _ui.asStateFlow()
    private val _remoteVideo = MutableStateFlow<VideoTrack?>(null)
    val remoteVideo: StateFlow<VideoTrack?> = _remoteVideo.asStateFlow()
    private val _history = MutableStateFlow<List<CallRecord>>(emptyList())
    val history: StateFlow<List<CallRecord>> = _history.asStateFlow()

    private class Owner(val context: Context, val lease: CallSessions.Lease, var name: String) {
        val job = SupervisorJob()
        val scope = CoroutineScope(job + Dispatchers.Main)
    }
    private class Call(val owner: Owner, val id: String) {
        val name = owner.name
        val job = SupervisorJob(owner.job)
        val scope = CoroutineScope(job + Dispatchers.Main)
        var timeout: Job? = null
        var disconnected: Job? = null
        var connectTimeout: Job? = null
    }

    var engine: CallEngine? = null
        private set
    private var owner: Owner? = null
    private var call: Call? = null
    private var watchJob: Job? = null
    private val dismissed = mutableSetOf<String>()

    private fun current(o: Owner) = owner === o && o.lease.isCurrent()
    private fun current(c: Call) = call === c && current(c.owner)
    private fun requireOwner(o: Owner) {
        if (!current(o)) throw CancellationException("The call account or family changed.")
    }
    private fun requireCall(c: Call) {
        if (!current(c)) throw CancellationException("The call ended or changed.")
    }
    private suspend fun checkpoint(o: Owner) { currentCoroutineContext().ensureActive(); requireOwner(o) }
    private suspend fun checkpoint(c: Call) { currentCoroutineContext().ensureActive(); requireCall(c) }
    private fun selected(lease: CallSessions.Lease?): Owner? = owner?.takeIf { it.lease === lease && current(it) }
    fun hasLiveCall(): Boolean = call?.let(::current) == true

    /** Reattaching the same process-owned lease preserves an ongoing background/PiP call. */
    fun attach(context: Context, familyId: String, uid: String, name: String, lease: CallSessions.Lease) {
        if (!lease.isCurrent() || lease.familyId != familyId || lease.uid != uid) return
        val existing = owner
        if (existing != null && existing.lease === lease && current(existing)) {
            existing.name = name
            if (watchJob?.isActive != true) watch(existing)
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
                if (u.phase == CallPhase.INCOMING && u.callId != ringingId) {
                    ringingId = u.callId
                    com.familyhub.app.work.Notifier.ringing(o.context,
                        u.peerName.ifBlank { "A family member" } + " is calling",
                        if (u.video) "Video call · open SARAH AI to answer" else "Voice call · open SARAH AI to answer")
                } else if (u.phase != CallPhase.INCOMING && ringingId.isNotEmpty()) {
                    ringingId = ""
                    com.familyhub.app.work.Notifier.stopRinging(o.context)
                }
            }
        }
    }

    private fun watch(o: Owner) {
        watchJob?.cancel()
        watchJob = o.scope.launch {
            repo.observeMyCalls(o.lease.familyId, o.lease.uid).collect { list ->
                checkpoint(o)
                _history.value = list
                onRecords(o, list)
            }
        }
    }

    /** Account/family/access teardown only; ordinary UI disposal must not call this. */
    fun detach() = resetSession()

    internal fun resetSession() {
        val old = owner
        owner = null
        call = null
        old?.job?.cancel()
        watchJob = null
        val oldEngine = engine
        engine = null
        oldEngine?.listener = null
        oldEngine?.close()
        _remoteVideo.value = null
        _history.value = emptyList()
        _ui.value = CallUi()
        dismissed.clear()
        old?.let {
            com.familyhub.app.work.Notifier.stopRinging(it.context)
            CallService.stop(it.context)
            MissedCalls.clearNotifications(it.context, it.lease)
        }
    }

    private fun onRecords(o: Owner, list: List<CallRecord>) {
        requireOwner(o)
        val cur = _ui.value
        val now = System.currentTimeMillis()
        list.filter { it.calleeUid == o.lease.uid && it.state in setOf("missed", "cancelled", "busy") && now - it.clientAt < 86_400_000L }
            .forEach { MissedCalls.notify(o.context, o.lease, it.id, it.callerName, group = false) }
        val inGroup = GroupCallManager.hasLiveCall()
        if ((cur.phase == CallPhase.IDLE || cur.phase == CallPhase.ENDED) && !inGroup) {
            val ring = list.firstOrNull {
                it.calleeUid == o.lease.uid && it.state == "ringing" && it.id !in dismissed && now - it.clientAt < 60_000
            }
            if (ring != null) {
                call = Call(o, ring.id)
                _ui.value = CallUi(CallPhase.INCOMING, ring.id, ring.callerUid, ring.callerName,
                    ring.video, outgoing = false, cameraOn = ring.video)
                return
            }
        }
        if ((cur.phase != CallPhase.IDLE && cur.phase != CallPhase.ENDED) || inGroup) {
            list.firstOrNull { it.calleeUid == o.lease.uid && it.state == "ringing" && it.id != cur.callId && it.id !in dismissed && now - it.clientAt < 60_000 }
                ?.let { other ->
                    dismissed += other.id
                    write(o) { repo.setState(o.lease.familyId, other.id, "busy") }
                }
        }
        val c = call?.takeIf { current(it) } ?: return
        val mine = list.firstOrNull { it.id == c.id } ?: return
        when {
            cur.phase == CallPhase.INCOMING && mine.state != "ringing" -> finish(c, "The call ended before you answered.", cleanup = false)
            cur.outgoing && cur.phase == CallPhase.CALLING && mine.state == "declined" -> finish(c, cur.peerName.ifBlank { "They" } + " declined the call.")
            cur.outgoing && cur.phase == CallPhase.CALLING && mine.state == "busy" -> finish(c, cur.peerName.ifBlank { "They" } + " is on another call.")
            (cur.phase == CallPhase.CONNECTING || cur.phase == CallPhase.ACTIVE) && mine.state == "ended" -> finish(c, "Call ended.")
        }
    }

    fun startCall(calleeUid: String, calleeName: String, video: Boolean, expectedLease: CallSessions.Lease? = CallSessions.captureCurrent()) {
        val o = selected(expectedLease) ?: return
        if (calleeUid.isBlank() || calleeUid == o.lease.uid) return
        if (_ui.value.phase != CallPhase.IDLE && _ui.value.phase != CallPhase.ENDED) return
        if (GroupCallManager.hasLiveCall()) return
        val c = Call(o, repo.newCallId())
        call = c
        _ui.value = CallUi(CallPhase.CALLING, c.id, calleeUid, calleeName, video,
            outgoing = true, cameraOn = video, speaker = video)
        CallService.start(o.context, calleeName)
        c.scope.launch {
            try {
                checkpoint(c)
                val e = newEngine(c, video)
                val offer = e.makeOffer()
                checkpoint(c)
                if (offer == null) { finish(c, "Could not start the call on this phone.", cleanup = false); return@launch }
                repo.start(o.lease.familyId, c.id, o.lease.uid, c.name, calleeUid, calleeName, video, offer)
                checkpoint(c)
                c.timeout = c.scope.launch {
                    delay(45_000)
                    checkpoint(c)
                    if (_ui.value.phase == CallPhase.CALLING) {
                        try { repo.setState(o.lease.familyId, c.id, "missed") }
                        catch (cancelled: CancellationException) { throw cancelled }
                        catch (_: Exception) { }
                        checkpoint(c)
                        finish(c, "No answer.")
                    }
                }
                repo.observeAnswer(o.lease.familyId, c.id).collect { sdp ->
                    checkpoint(c)
                    if (sdp != null && _ui.value.phase == CallPhase.CALLING) {
                        _ui.update { it.copy(phase = CallPhase.CONNECTING) }
                        c.timeout?.cancel()
                        val applied = e.applyAnswer(sdp)
                        checkpoint(c)
                        if (!applied) finish(c, "The connection could not be set up.") else armConnectTimeout(c)
                    }
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (current(c)) finish(c, "Could not start the call. Check your internet and try again.", cleanup = false) }
        }
    }

    fun accept(expectedCallId: String = _ui.value.callId, expectedLease: CallSessions.Lease? = CallSessions.captureCurrent()) {
        val o = selected(expectedLease) ?: return
        val c = call?.takeIf { current(it) && it.id == expectedCallId && it.owner === o } ?: return
        val cur = _ui.value
        if (cur.phase != CallPhase.INCOMING || GroupCallManager.hasLiveCall()) return
        _ui.update { it.copy(phase = CallPhase.CONNECTING) }
        CallService.start(o.context, cur.peerName)
        c.scope.launch {
            try {
                checkpoint(c)
                val offer = repo.readSignal(o.lease.familyId, c.id, "offer")
                checkpoint(c)
                if (offer == null) { finish(c, "The call is no longer available."); return@launch }
                val e = newEngine(c, cur.video)
                val answer = e.makeAnswer(offer)
                checkpoint(c)
                if (answer == null) { finish(c, "The connection could not be set up."); return@launch }
                repo.accept(o.lease.familyId, c.id, o.lease.uid, answer)
                checkpoint(c)
                armConnectTimeout(c)
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (current(c)) finish(c, "Could not answer the call. Check your internet and try again.") }
        }
    }

    private fun write(o: Owner, block: suspend () -> Unit) {
        o.scope.launch {
            try { checkpoint(o); block(); checkpoint(o) }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { }
        }
    }

    fun decline() {
        val c = call?.takeIf { current(it) } ?: return
        if (_ui.value.phase != CallPhase.INCOMING) return
        write(c.owner) { repo.setState(c.owner.lease.familyId, c.id, "declined") }
        finish(c, "", cleanup = false, silent = true)
    }

    fun hangUp() {
        val c = call?.takeIf { current(it) } ?: return
        val state = when (_ui.value.phase) {
            CallPhase.CALLING -> "cancelled"
            CallPhase.CONNECTING, CallPhase.ACTIVE -> "ended"
            else -> null
        }
        if (state != null) write(c.owner) { repo.setState(c.owner.lease.familyId, c.id, state) }
        finish(c, "", silent = true)
    }

    fun clearEnded() { if (_ui.value.phase == CallPhase.ENDED && owner?.let(::current) == true) _ui.value = CallUi() }

    private fun newEngine(c: Call, video: Boolean): CallEngine {
        requireCall(c)
        val e = CallEngine(c.owner.context)
        engine = e
        e.listener = object : CallEngine.Listener {
            override fun onConnectionState(state: PeerConnection.PeerConnectionState) {
                c.scope.launch { checkpoint(c); onConnection(c, state) }
            }
            override fun onRemoteVideo(track: VideoTrack?) {
                c.scope.launch { checkpoint(c); _remoteVideo.value = track }
            }
        }
        e.startAudioMode()
        requireCall(c)
        e.prepare(video)
        requireCall(c)
        e.setSpeaker(video)
        return e
    }

    private fun onConnection(c: Call, state: PeerConnection.PeerConnectionState) {
        requireCall(c)
        when (state) {
            PeerConnection.PeerConnectionState.CONNECTED -> {
                c.disconnected?.cancel(); c.connectTimeout?.cancel()
                _ui.update { it.copy(phase = CallPhase.ACTIVE, reconnecting = false,
                    connectedAt = if (it.connectedAt == 0L) System.currentTimeMillis() else it.connectedAt) }
            }
            PeerConnection.PeerConnectionState.DISCONNECTED -> {
                _ui.update { it.copy(reconnecting = true) }
                c.disconnected?.cancel()
                c.disconnected = c.scope.launch {
                    delay(15_000); checkpoint(c)
                    if (_ui.value.reconnecting) endWithFailure(c)
                }
            }
            PeerConnection.PeerConnectionState.FAILED -> endWithFailure(c)
            else -> {}
        }
    }

    private fun armConnectTimeout(c: Call) {
        requireCall(c)
        c.connectTimeout?.cancel()
        c.connectTimeout = c.scope.launch {
            delay(25_000); checkpoint(c)
            if (_ui.value.phase == CallPhase.CONNECTING) endWithFailure(c)
        }
    }

    private fun endWithFailure(c: Call) {
        if (!current(c)) return
        write(c.owner) { repo.setState(c.owner.lease.familyId, c.id, "ended") }
        finish(c, "The call could not connect. Calls without a relay server do not work on every network, especially mobile data. Try both phones on the same Wi-Fi.")
    }

    fun toggleMute() { if (call?.let(::current) != true) return; val m = !_ui.value.muted; engine?.setMuted(m); _ui.update { it.copy(muted = m) } }
    fun toggleCamera() { if (call?.let(::current) != true) return; val on = !_ui.value.cameraOn; engine?.setCameraOn(on); _ui.update { it.copy(cameraOn = on) } }
    fun switchCamera() { if (call?.let(::current) == true) engine?.switchCamera() }
    fun toggleSpeaker() {
        if (call?.let(::current) != true) return
        val s = !_ui.value.speaker
        engine?.setBluetooth(false); engine?.setSpeaker(s)
        _ui.update { it.copy(speaker = s, bluetooth = false) }
    }
    fun toggleBluetooth() {
        if (call?.let(::current) != true) return
        val e = engine ?: return
        val b = !_ui.value.bluetooth
        if (b) e.setSpeaker(false)
        e.setBluetooth(b)
        _ui.update { it.copy(bluetooth = b, speaker = false) }
    }
    fun hasBluetooth(): Boolean = if (call?.let(::current) == true) engine?.hasBluetoothHeadset() ?: false else false

    private fun finish(c: Call, message: String, cleanup: Boolean = true, silent: Boolean = false) {
        if (!current(c)) return
        val cur = _ui.value
        call = null
        c.job.cancel()
        val oldEngine = engine
        engine = null
        oldEngine?.listener = null
        oldEngine?.close()
        _remoteVideo.value = null
        com.familyhub.app.work.Notifier.stopRinging(c.owner.context)
        CallService.stop(c.owner.context)
        dismissed += c.id
        _ui.value = if (silent || message.isBlank()) CallUi() else CallUi(phase = CallPhase.ENDED, peerName = cur.peerName, message = message)
        if (cleanup) write(c.owner) {
            delay(2000)
            checkpoint(c.owner)
            repo.cleanUp(c.owner.lease.familyId, c.id) { requireOwner(c.owner) }
        }
    }
}
