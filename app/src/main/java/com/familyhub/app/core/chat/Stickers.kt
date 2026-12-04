package com.familyhub.app.core.chat

/**
 * Family chat stickers, made in the app (no sticker service, nothing downloaded, no text in the pictures).
 * A sticker travels as a short code in the message text ("[sticker:love]"), so it needs no new database
 * fields or rules and older app versions still see a readable word.
 */
object Stickers {
    /** [emoji] is drawn large on a soft two-colour badge ([from] to [to], ARGB). [label] is read out by TalkBack. */
    data class Sticker(val id: String, val emoji: String, val from: Long, val to: Long, val label: String)

    val ALL = listOf(
        Sticker("love", "❤️", 0xFFFF8FA3, 0xFFFF4D6D, "Love"),
        Sticker("thanks", "🙏", 0xFFFFE29F, 0xFFFFA99F, "Thank you"),
        Sticker("ok", "👍", 0xFF9BE15D, 0xFF00C9A7, "OK"),
        Sticker("lol", "😂", 0xFFFFF59D, 0xFFFFCA28, "Laughing"),
        Sticker("party", "🎉", 0xFFE0C3FC, 0xFF8EC5FC, "Celebrate"),
        Sticker("birthday", "🎂", 0xFFFBC2EB, 0xFFA6C1EE, "Happy birthday"),
        Sticker("hug", "🤗", 0xFFFFD3A5, 0xFFFD6585, "Hug"),
        Sticker("chai", "☕", 0xFFD7B98E, 0xFF8D6E63, "Chai time"),
        Sticker("food", "🍽️", 0xFFFFE0B2, 0xFFFF8A65, "Food is ready"),
        Sticker("onmyway", "🚗", 0xFF89F7FE, 0xFF66A6FF, "On my way"),
        Sticker("home", "🏠", 0xFFC2E9FB, 0xFFA1C4FD, "Reached home"),
        Sticker("strong", "💪", 0xFFFFCC80, 0xFFFF7043, "You can do it"),
        Sticker("sad", "😢", 0xFFB3E5FC, 0xFF4FC3F7, "Sad"),
        Sticker("morning", "🌞", 0xFFFFF176, 0xFFFFB74D, "Good morning"),
        Sticker("night", "🌙", 0xFF5C6BC0, 0xFF1A237E, "Good night"),
        Sticker("sleep", "😴", 0xFFD1C4E9, 0xFF9575CD, "Sleepy")
    )

    private val CODE = Regex("""^\[sticker:([a-z]+)]$""")

    fun code(s: Sticker): String = "[sticker:${s.id}]"

    /** The sticker a message shows, or null for an ordinary message. */
    fun parse(text: String): Sticker? {
        val id = CODE.matchEntire(text.trim())?.groupValues?.get(1) ?: return null
        return ALL.firstOrNull { it.id == id }
    }

    /** What the chat list and notifications show for a message. */
    fun preview(text: String): String = parse(text)?.let { "${it.emoji} Sticker" } ?: SharedGifs.preview(text) ?: text
}
