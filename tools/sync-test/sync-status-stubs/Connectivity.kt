package android.net

data class Network(val id: Int)

class NetworkCapabilities(private val capabilities: Set<Int>) {
    fun hasCapability(capability: Int) = capability in capabilities
    companion object {
        const val NET_CAPABILITY_INTERNET = 12
        const val NET_CAPABILITY_VALIDATED = 16
    }
}

/** Minimal test-only service; callers choose the callback order explicitly. */
class ConnectivityManager(var activeNetwork: Network? = null) {
    private var callback: NetworkCallback? = null
    var beforeRegistration: (() -> Unit)? = null
    var afterCapabilitiesRead: (() -> Unit)? = null
    var rejectRegistration = false

    fun getNetworkCapabilities(network: Network?): NetworkCapabilities? {
        val result = if (network != null && network == activeNetwork)
            NetworkCapabilities(setOf(NetworkCapabilities.NET_CAPABILITY_INTERNET))
        else null
        afterCapabilitiesRead?.invoke()
        return result
    }

    fun registerDefaultNetworkCallback(value: NetworkCallback) {
        beforeRegistration?.invoke()
        if (rejectRegistration) error("test registration failure")
        callback = value
    }
    fun available(network: Network) { activeNetwork = network; callback?.onAvailable(network) }
    fun lost(network: Network) {
        if (activeNetwork == network) activeNetwork = null
        callback?.onLost(network)
    }

    open class NetworkCallback {
        open fun onAvailable(network: Network) {}
        open fun onLost(network: Network) {}
    }
}
