package com.familyhub.app.ui.chat

/** Small, offline, searchable emoji shortcuts; AndroidX picker still provides the full catalog. */
object ChatEmojiLookup {
    private val entries = listOf(
        "😀" to "happy smile face", "😃" to "smile", "😂" to "laugh tears joy",
        "🤣" to "laugh funny", "😊" to "happy blush", "🥰" to "love", "😍" to "love hearts",
        "😘" to "kiss", "😭" to "cry sad", "🥺" to "pleading", "😎" to "cool",
        "🤔" to "thinking", "😴" to "sleep night", "🥳" to "party birthday",
        "🙏" to "thank you prayer", "👍" to "yes good", "👎" to "no bad",
        "👏" to "clap congratulations", "🙌" to "celebrate", "🤝" to "handshake",
        "🫶" to "love heart hands", "❤️" to "heart love red", "💙" to "heart blue",
        "💚" to "heart green", "💛" to "heart yellow", "💜" to "heart purple",
        "💔" to "heart broken sad", "🔥" to "fire hot", "✨" to "sparkles",
        "⭐" to "star", "🎉" to "party celebration", "🎂" to "birthday cake",
        "🎁" to "birthday gift", "🎈" to "balloon birthday", "💐" to "flowers",
        "🪔" to "diwali light diya festival", "🎆" to "diwali light fireworks",
        "🪷" to "lotus flower", "🌹" to "rose love", "☀️" to "sun",
        "🌙" to "moon night", "🌧️" to "rain weather", "🌈" to "rainbow",
        "☕" to "coffee chai tea", "🍕" to "pizza food", "🍔" to "burger food",
        "🥭" to "mango fruit", "🍛" to "curry food", "🚗" to "car vehicle",
        "🛵" to "scooter vehicle", "✈️" to "airplane travel", "🚆" to "train travel",
        "🏠" to "home house", "📍" to "location map", "📞" to "phone call",
        "📷" to "camera photo", "🎥" to "video movie", "🎞️" to "gif film video",
        "💬" to "chat message", "✅" to "done yes", "❌" to "no cross",
        "📅" to "calendar date", "⏰" to "alarm reminder", "💰" to "money cash",
        "👨‍👩‍👧‍👦" to "family parents children", "🏃" to "running fitness",
        "🏋️" to "exercise fitness", "🧘" to "yoga health", "🐶" to "dog pet",
        "🐱" to "cat pet"
    )
    fun search(query: String, limit: Int = 84): List<String> {
        val terms = query.trim().lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (terms.isEmpty()) return emptyList()
        return entries.asSequence().filter { (symbol, words) ->
            terms.all { word -> word in words || word in symbol }
        }.map { it.first }.distinct().take(limit.coerceIn(0, 84)).toList()
    }
}
