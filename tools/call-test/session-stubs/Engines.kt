@file:Suppress("UNUSED_PARAMETER")
package com.familyhub.app.calling
import android.content.Context
import callfixture.Fixture
import org.webrtc.PeerConnection
import org.webrtc.VideoTrack

class CallEngine(val context: Context) {
    interface Listener {
        fun onConnectionState(state: PeerConnection.PeerConnectionState)
        fun onRemoteVideo(track: VideoTrack?)
    }
    companion object { val created = mutableListOf<CallEngine>() }
    init { created += this }
    var listener: Listener? = null
    var closed = false; private set
    var closes = 0; private set
    var prepared = false; private set
    var answerApplications = 0; private set
    fun startAudioMode() {}
    fun prepare(video: Boolean) { check(!closed); prepared = true }
    suspend fun makeOffer(): String? = Fixture.await("call.offer", "offer")
    suspend fun makeAnswer(sdp: String): String? = Fixture.await("call.answer", "answer")
    suspend fun applyAnswer(sdp: String): Boolean { answerApplications++; return Fixture.await("call.apply", true) }
    fun setSpeaker(value: Boolean) {}
    fun setBluetooth(value: Boolean) {}
    fun setMuted(value: Boolean) {}
    fun setCameraOn(value: Boolean) {}
    fun switchCamera() {}
    fun hasBluetoothHeadset() = false
    fun close() { if (!closed) { closed=true; closes++ } }
}
class GroupCallEngine(val context: Context) {
    interface Listener {
        fun onPeerState(uid: String, state: PeerConnection.PeerConnectionState)
        fun onRemoteVideo(uid: String, track: VideoTrack?)
    }
    data class PeerStats(val rttMs: Double?, val loss: Double?, val audioLevel: Double)
    companion object { val created = mutableListOf<GroupCallEngine>() }
    init { created += this }
    var listener: Listener? = null
    var closed = false; private set
    var closes = 0; private set
    var prepared = false; private set
    var offerCount = 0; private set
    var answerCount = 0; private set
    var answerApplications = 0; private set
    val closedPeers = mutableListOf<String>()
    fun prepare(video: Boolean) { check(!closed); prepared=true }
    suspend fun offerTo(uid: String): String? { offerCount++; return Fixture.await("group.offer", "offer") }
    suspend fun answer(uid: String, sdp: String): String? { answerCount++; return Fixture.await("group.answer", "answer") }
    suspend fun applyAnswer(uid: String, sdp: String): Boolean { answerApplications++; return Fixture.await("group.apply", true) }
    suspend fun stats(): Map<String, PeerStats> = Fixture.await("group.stats", emptyMap())
    fun closePeer(uid: String) { closedPeers += uid }
    fun setMuted(value: Boolean) {}
    fun setCameraOn(value: Boolean) {}
    fun switchCamera() {}
    fun setSpeaker(value: Boolean) {}
    fun close() { if (!closed) { closed=true; closes++ } }
}
object CallService {
    fun start(ctx: Context, name: String) { Fixture.service=true }
    fun stop(ctx: Context) { Fixture.service=false; Fixture.serviceStops++ }
}
