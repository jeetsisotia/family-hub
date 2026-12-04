package android.content

import java.io.File

// Only the Context and SharedPreferences members PosthogTelemetry uses; no platform behaviour is simulated.

open class Context {
    companion object {
        const val MODE_PRIVATE = 0
    }

    open val applicationContext: Context get() = this
    open val cacheDir: File get() = error("stub")
    open fun getSharedPreferences(name: String, mode: Int): SharedPreferences = error("stub")
    open fun deleteSharedPreferences(name: String): Boolean = false
    open fun getDir(name: String, mode: Int): File = error("stub")
}

interface SharedPreferences {
    fun getBoolean(key: String, defValue: Boolean): Boolean
    fun getString(key: String, defValue: String?): String?
    fun edit(): Editor

    interface Editor {
        fun putBoolean(key: String, value: Boolean): Editor
        fun putString(key: String, value: String?): Editor
        fun clear(): Editor
        fun commit(): Boolean
    }
}
