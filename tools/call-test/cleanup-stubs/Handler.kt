@file:Suppress("UNUSED_PARAMETER")

package android.os

class Looper { companion object { fun getMainLooper() = Looper() } }
class Handler(looper: Looper) {
    fun postDelayed(action: Runnable, delayMillis: Long): Boolean = false
    fun removeCallbacksAndMessages(token: Any?) { }
}
