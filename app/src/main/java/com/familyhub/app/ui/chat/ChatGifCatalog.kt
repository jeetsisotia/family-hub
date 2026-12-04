package com.familyhub.app.ui.chat

/** Offline GIF reactions shipped with the app, no external API or account needed. */
object ChatGifCatalog {
    data class Gif(val id: String, val label: String, val keywords: String)
    val all = listOf(
        Gif("hello", "Hello", "hi wave greetings"),
        Gif("thanks", "Thank you", "grateful appreciate"),
        Gif("cheers", "Cheers", "celebration party"),
        Gif("love", "Love", "heart affection"),
        Gif("birthday", "Happy birthday", "cake party"),
        Gif("morning", "Good morning", "sunrise hello"),
        Gif("night", "Good night", "sleep moon"),
        Gif("coffee", "Coffee time", "chai tea break"),
        Gif("well-done", "Well done", "proud congratulations"),
        Gif("hugs", "Big hugs", "support comfort"),
        Gif("yes", "Yes!", "agree approve"),
        Gif("wow", "Wow!", "surprised amazing")
    )
    fun search(query: String): List<Gif> {
        val parts = query.trim().lowercase().split(Regex("\\s+")).filter { it.isNotBlank() }
        return all.filter { gif -> parts.all { it in gif.label.lowercase() || it in gif.keywords } }
    }
    fun contains(id: String): Boolean = all.any { it.id == id }
}
