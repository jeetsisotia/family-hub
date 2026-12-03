@file:Suppress("UNUSED_PARAMETER")
package org.webrtc
class PeerConnection { enum class PeerConnectionState { NEW, CONNECTING, CONNECTED, DISCONNECTED, FAILED, CLOSED } }
class VideoTrack(val name: String)
