package android.content

/** Minimal Android preference boundary; the production PlannerFocusStore is compiled unchanged. */
interface SharedPreferences {
    fun getString(key: String, fallback: String?): String?
    fun edit(): Editor
    interface Editor {
        fun putString(key: String, value: String?): Editor
        fun apply()
        fun commit(): Boolean
    }
}
