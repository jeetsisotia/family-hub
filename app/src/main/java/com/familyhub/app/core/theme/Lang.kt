package com.familyhub.app.core.theme

import android.content.Context
import androidx.compose.runtime.mutableStateOf

/**
 * English or हिन्दी for the main screens (tabs, Home, Search or ask, Tasks, You). Saved on this phone.
 * The AI already answers in the language you write in (English, Hindi or Hinglish).
 */
object Lang {
    val hindi = mutableStateOf(false)
    private fun p(c: Context) = c.applicationContext.getSharedPreferences("fh_lang", Context.MODE_PRIVATE)
    fun init(c: Context) { hindi.value = p(c).getBoolean("hi", false) }
    fun set(c: Context, on: Boolean) { p(c).edit().putBoolean("hi", on).apply(); hindi.value = on }
    fun t(en: String, hi: String): String = if (hindi.value) hi else en

    private val WORDS = mapOf(
        "Home" to "होम", "Chats" to "चैट", "AI" to "AI", "Browse" to "ब्राउज़", "You" to "आप",
        "Today" to "आज", "Calendar" to "कैलेंडर", "Quick actions" to "झटपट काम", "Edit" to "बदलें",
        "Add expense" to "खर्च जोड़ें", "Ask AI" to "AI से पूछें", "Google" to "Google", "Reminder" to "रिमाइंडर", "Scan" to "स्कैन",
        "Cab" to "कैब", "Do it for me" to "मेरे लिए करो", "Do it" to "करो", "Expense" to "खर्च", "Due bills" to "बकाया बिल", "Health" to "सेहत", "My day" to "मेरा दिन",
        "Trip" to "यात्रा", "SOS" to "SOS", "Shopping" to "खरीदारी", "Calculator" to "कैलकुलेटर", "QR" to "QR",
        "Money" to "पैसा", "Family" to "परिवार", "Tasks" to "काम", "Search or ask" to "खोजें या पूछें",
        "Profile" to "प्रोफ़ाइल", "Families" to "परिवार", "Approvals" to "मंज़ूरियाँ", "Personal sharing" to "निजी शेयरिंग",
        "Children & guardians" to "बच्चे और अभिभावक", "Privacy centre" to "प्राइवेसी सेंटर", "AI (free Gemini key)" to "AI (मुफ़्त Gemini key)",
        "More AI providers (optional)" to "और AI (वैकल्पिक, मुफ़्त भी)", "Data & backup" to "डेटा और बैकअप", "Settings" to "सेटिंग्स", "Themes" to "थीम"
    )
    /** A known label in the chosen language (unknown text stays as it is). */
    fun w(en: String): String = if (hindi.value) WORDS[en] ?: en else en
}
