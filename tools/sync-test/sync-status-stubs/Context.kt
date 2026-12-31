package android.content

import android.net.ConnectivityManager

/** Test-only stand-in for the Android system service lookup. */
class Context(private val connectivity: ConnectivityManager) {
    fun <T> getSystemService(serviceClass: Class<T>): T? =
        if (serviceClass.isInstance(connectivity)) serviceClass.cast(connectivity) else null
}
