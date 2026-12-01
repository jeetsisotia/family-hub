package android.content

import java.util.concurrent.ConcurrentHashMap

/** In-memory preferences adapter; tests do not claim to verify Android persistence. */
open class Context {
    companion object { const val MODE_PRIVATE = 0 }
    private val preferences = ConcurrentHashMap<String, SharedPreferences>()
    @Suppress("UNUSED_PARAMETER")
    fun getSharedPreferences(name: String, mode: Int): SharedPreferences =
        preferences.computeIfAbsent(name) { SharedPreferences() }
}
class Intent
class SharedPreferences {
    private val values = ConcurrentHashMap<String, Boolean>()
    fun getBoolean(key: String, fallback: Boolean): Boolean = values[key] ?: fallback
    fun edit() = Editor()
    inner class Editor {
        private val changes = mutableMapOf<String, Boolean>()
        fun putBoolean(key: String, value: Boolean): Editor { changes[key] = value; return this }
        fun apply() { values.putAll(changes) }
    }
}
