package com.familyhub.app.data.remote

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Whether the phone is online and the pending rows reported by the record listeners currently open.
 * The count is not an account-wide acknowledgement or a complete count of Firestore's offline write queue.
 */
object SyncStatus {
    data class State(val online: Boolean = true, val pending: Int = 0) {
        val text get() = SyncMath.text(online, pending)
        val level get() = SyncMath.level(online, pending)
    }
    private val pendingByList = HashMap<PendingListener, Int>()
    private val state = MutableStateFlow(State())
    val flow: StateFlow<State> = state

    private var demo = false

    /** A report belongs to one actual subscription, not its collection name or a reusable hash.
     * Closing and reporting share the SyncStatus monitor so an already-running callback cannot
     * resurrect a closed subscription's count.
     */
    class PendingListener internal constructor() {
        private var closed = false

        fun report(count: Int) {
            synchronized(SyncStatus) {
                if (closed) return
                SyncStatus.reportPending(this, count)
            }
        }

        fun close() {
            synchronized(SyncStatus) {
                if (closed) return
                closed = true
                SyncStatus.reportPending(this, 0)
            }
        }
    }

    fun openPendingListener() = PendingListener()

    @Synchronized private fun reportPending(listener: PendingListener, count: Int) {
        if (demo) return
        if (count == 0) pendingByList.remove(listener) else pendingByList[listener] = count
        state.value = state.value.copy(pending = pendingByList.values.sum())
    }

    // All state mutations use the same monitor: a concurrent pending-count update cannot undo a connectivity update.
    @Synchronized fun setOnline(on: Boolean) { if (!demo && state.value.online != on) state.value = state.value.copy(online = on) }

    /** Test screens only. */
    @Synchronized fun showForDemo(online: Boolean, pending: Int) { demo = true; state.value = State(online, pending) }

    fun watch(ctx: Context) {
        val cm = ctx.getSystemService(ConnectivityManager::class.java) ?: return
        val callback = object : ConnectivityManager.NetworkCallback() {
            private var currentNetwork: Network? = null
            private var sawCallback = false

            @Synchronized fun initialize(network: Network?, available: Boolean) {
                // An initial snapshot must not overwrite a callback received while reading it.
                if (sawCallback) return
                currentNetwork = network
                setOnline(available)
            }

            @Synchronized override fun onAvailable(network: Network) {
                sawCallback = true
                currentNetwork = network
                setOnline(true)
            }

            @Synchronized override fun onLost(network: Network) {
                // A late loss of the previous default network must not hide its live replacement.
                if (currentNetwork != null && currentNetwork != network) return
                sawCallback = true
                currentNetwork = null
                setOnline(false)
            }
        }
        // Subscribe before taking the snapshot, so no transition can fall into the registration gap.
        // If registration fails, still make the best-effort initial observation.
        runCatching { cm.registerDefaultNetworkCallback(callback) }
        val initiallyActive = cm.activeNetwork
        val caps = cm.getNetworkCapabilities(initiallyActive)
        callback.initialize(initiallyActive,
            caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true ||
                caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true)
    }
}
