package android.content

import java.util.concurrent.ConcurrentHashMap

/** In-memory Android settings adapter; encryption and Android persistence have separate tests. */
class Context {
    companion object { const val MODE_PRIVATE = 0 }
    val applicationContext: Context get() = this
    private val preferences = ConcurrentHashMap<String, SharedPreferences>()
    @Suppress("UNUSED_PARAMETER")
    fun getSharedPreferences(name: String, mode: Int): SharedPreferences = preferences.computeIfAbsent(name) { SharedPreferences() }
}

class SharedPreferences {
    private val values = ConcurrentHashMap<String, Any>()
    fun getString(key: String, fallback: String?): String? = values[key] as? String ?: fallback
    fun getInt(key: String, fallback: Int): Int = values[key] as? Int ?: fallback
    fun getLong(key: String, fallback: Long): Long = values[key] as? Long ?: fallback
    fun getFloat(key: String, fallback: Float): Float = values[key] as? Float ?: fallback
    @Suppress("UNCHECKED_CAST")
    fun getStringSet(key: String, fallback: Set<String>): Set<String> = values[key] as? Set<String> ?: fallback
    fun edit() = Editor()
    inner class Editor {
        private val changes = linkedMapOf<String, Any?>()
        fun putString(key: String, value: String?) = apply { changes[key] = value }
        fun putInt(key: String, value: Int) = apply { changes[key] = value }
        fun putLong(key: String, value: Long) = apply { changes[key] = value }
        fun putFloat(key: String, value: Float) = apply { changes[key] = value }
        fun putStringSet(key: String, value: Set<String>) = apply { changes[key] = value.toSet() }
        fun apply() { changes.forEach { (key, value) -> if (value == null) values.remove(key) else values[key] = value } }
    }
}
