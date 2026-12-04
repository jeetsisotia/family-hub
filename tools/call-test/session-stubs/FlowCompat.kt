@file:Suppress("UNUSED_PARAMETER")
package kotlinx.coroutines.flow
// Kotlin 1.9.24's bundled coroutines predates this extension; production uses the library's same CAS operation.
inline fun <T> MutableStateFlow<T>.update(function: (T) -> T) {
    while (true) { val previous = value; if (compareAndSet(previous, function(previous))) return }
}
