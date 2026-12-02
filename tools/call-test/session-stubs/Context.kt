@file:Suppress("UNUSED_PARAMETER")
package android.content
open class Context {
    open val applicationContext: Context get() = this
    companion object { const val MODE_PRIVATE = 0 }
    private val stores = mutableMapOf<String, SharedPreferences>()
    fun getSharedPreferences(name: String, mode: Int): SharedPreferences = stores.getOrPut(name) { SharedPreferences() }
}
class SharedPreferences {
    private val values = mutableMapOf<String, Set<String>>()
    private val flags = mutableMapOf<String, Boolean>()
    fun getStringSet(key: String, default: Set<String>?): Set<String>? = values[key]?.toSet() ?: default
    fun getBoolean(key: String, default: Boolean): Boolean = flags[key] ?: default
    fun edit() = Editor(values, flags)
    class Editor(private val values: MutableMap<String, Set<String>>, private val flags: MutableMap<String, Boolean>) {
        fun putStringSet(key: String, value: Set<String>): Editor { values[key] = value.toSet(); return this }
        fun putBoolean(key: String, value: Boolean): Editor { flags[key] = value; return this }
        fun apply() {}
    }
}
