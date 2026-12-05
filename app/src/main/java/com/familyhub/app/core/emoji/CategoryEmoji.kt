package com.familyhub.app.core.emoji

import java.util.Locale

/**
 * Emoji for category icons (D01): keyword search over money and everyday-life emoji, and a check that typed or
 * pasted text is really an emoji. The full Unicode library (categories, skin tones, recents) comes from the
 * AndroidX emoji picker; this file is plain Kotlin so it can be unit tested.
 */
object CategoryEmoji {
    /** Emoji with search words. Words are lower case; an emoji can be found by any of them. */
    val ENTRIES: List<Pair<String, String>> = listOf(
        "🛒" to "groceries grocery shopping cart supermarket kirana", "🥦" to "vegetables veg groceries sabzi", "🍎" to "fruit apple groceries",
        "🥛" to "milk dairy", "🍞" to "bread bakery", "🥚" to "eggs", "🍚" to "rice grains", "🧂" to "spices masala salt",
        "🍽️" to "dining food restaurant eat meal", "🍕" to "pizza food takeaway", "🍔" to "burger fast food", "🍛" to "curry food thali",
        "🍜" to "noodles food", "🥡" to "takeaway delivery swiggy zomato", "☕" to "coffee tea chai cafe", "🍺" to "beer drinks bar", "🍷" to "wine drinks",
        "🍰" to "dessert cake sweets", "🍬" to "sweets candy mithai", "🍦" to "ice cream",
        "🚗" to "car transport vehicle", "⛽" to "fuel petrol diesel gas", "🚕" to "taxi cab uber ola", "🛺" to "auto rickshaw", "🚌" to "bus transport",
        "🚆" to "train railway irctc metro", "🚇" to "metro subway", "✈️" to "flight travel airplane", "🛵" to "scooter bike two-wheeler",
        "🏍️" to "motorbike bike", "🚲" to "bicycle cycle", "🅿️" to "parking", "🛣️" to "toll fastag highway road", "🔧" to "repair service car maintenance",
        "🏠" to "home rent house", "🏢" to "office building society maintenance", "🔑" to "rent deposit keys", "🛋️" to "furniture home",
        "💡" to "electricity power utilities bill", "🚰" to "water bill utilities", "🔥" to "gas cylinder lpg", "📶" to "internet wifi broadband",
        "📱" to "mobile phone recharge", "📺" to "tv dth cable", "💻" to "laptop computer electronics software",
        "🧹" to "cleaning household maid", "🧺" to "laundry household", "🛠️" to "tools hardware repairs", "🪴" to "plants garden",
        "💊" to "medicine pharmacy medical", "🏥" to "hospital health doctor", "🩺" to "doctor checkup health", "🦷" to "dentist teeth", "👓" to "glasses eye",
        "🏋️" to "gym fitness exercise", "🧘" to "yoga wellness", "💆" to "spa salon massage", "💇" to "haircut salon saloon barber", "💄" to "beauty cosmetics makeup",
        "🎓" to "education school college fees", "📚" to "books study education", "✏️" to "stationery school", "🧑‍🏫" to "tuition coaching class",
        "👶" to "baby kids child", "🧸" to "toys kids", "🍼" to "baby food", "🎒" to "school bag kids",
        "👕" to "clothes clothing apparel", "👟" to "shoes footwear", "👜" to "bag accessories", "⌚" to "watch accessories", "💍" to "jewellery jewelry gold",
        "🎬" to "movies cinema entertainment", "🎮" to "games gaming entertainment", "🎵" to "music spotify", "📖" to "reading kindle", "🎟️" to "tickets events",
        "🎁" to "gift gifts presents", "🎉" to "party celebration", "🎂" to "birthday cake", "🪔" to "diwali festival pooja", "🙏" to "donation charity religion temple",
        "🐶" to "pet dog", "🐱" to "pet cat", "🐾" to "pets vet",
        "💼" to "work business office salary", "💰" to "money salary income savings", "💵" to "cash", "🏦" to "bank emi loan", "💳" to "card credit card bill",
        "🧾" to "bills receipt invoice", "📈" to "investment stocks mutual fund sip", "📉" to "loss", "🪙" to "gold coin", "🏛️" to "tax government",
        "🛡️" to "insurance policy premium", "📄" to "documents subscription", "🔁" to "subscription recurring", "📦" to "delivery parcel amazon flipkart",
        "🏨" to "hotel stay travel", "🏖️" to "holiday vacation beach", "🗺️" to "trip travel", "🧳" to "luggage travel",
        "❤️" to "love family", "👨‍👩‍👧" to "family", "🤝" to "settle split friends", "🎯" to "goal target savings", "🧩" to "other misc miscellaneous"
    )

    /** Emoji matching every word of [query] (by keyword or the emoji itself), at most [limit]. */
    fun search(query: String, limit: Int = 60): List<String> {
        val terms = query.trim().lowercase(Locale.ROOT).split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (terms.isEmpty()) return emptyList()
        return ENTRIES.asSequence()
            .filter { (symbol, words) -> terms.all { t -> symbol == t || words.split(' ').any { it.startsWith(t) } } }
            .map { it.first }.distinct().take(limit).toList()
    }

    private fun isEmojiCodePoint(cp: Int): Boolean =
        cp in 0x1F000..0x1FAFF || cp in 0x2600..0x27BF || cp in 0x2300..0x23FF || cp in 0x2B00..0x2BFF ||
            cp in 0x1F1E6..0x1F1FF || cp in 0x2190..0x21FF || cp in 0x2900..0x297F || cp == 0x3030 || cp == 0x303D ||
            cp == 0x3297 || cp == 0x3299 || cp == 0x00A9 || cp == 0x00AE || cp == 0x203C || cp == 0x2049 || cp == 0x2122 || cp == 0x2139

    /** True when [cluster] (one user-perceived character) is an emoji, including keycaps like 1️⃣. */
    fun isEmoji(cluster: String): Boolean {
        if (cluster.isBlank()) return false
        val cps = cluster.codePoints().toArray()
        if (cps.any { it == 0x20E3 }) return true // keycap
        val first = cps.first()
        if (!isEmojiCodePoint(first)) return false
        // A few symbols (©, ®, ™, arrows) are only emoji when followed by the emoji style selector.
        val textByDefault = first < 0x2190 || first in 0x2190..0x21FF || first == 0x2122 || first == 0x2139
        return !textByDefault || cps.contains(0xFE0F)
    }

    private fun isRegional(cp: Int) = cp in 0x1F1E6..0x1F1FF
    private fun isModifier(cp: Int) = cp == 0xFE0F || cp == 0xFE0E || cp == 0x20E3 || cp in 0x1F3FB..0x1F3FF || cp in 0xE0020..0xE007F

    /**
     * Length (in chars) of the user-perceived character starting at [start]: a base code point plus its variation
     * selectors, skin tones, keycap and tag marks, joined (ZWJ) parts, or a pair of flag letters. Done by hand so it
     * behaves the same on every Java version and on Android.
     */
    private fun clusterEnd(text: String, start: Int): Int {
        var i = start
        val first = text.codePointAt(i); i += Character.charCount(first)
        if (isRegional(first) && i < text.length && isRegional(text.codePointAt(i))) return i + Character.charCount(text.codePointAt(i))
        while (i < text.length) {
            val cp = text.codePointAt(i)
            when {
                isModifier(cp) -> i += Character.charCount(cp)
                cp == 0x200D && i + 1 < text.length -> { i += 1; val next = text.codePointAt(i); i += Character.charCount(next) }
                else -> return i
            }
        }
        return i
    }

    /** The first emoji in [text], or null when it has none (D01: typing "smile" or "am" no longer sets an icon). */
    fun firstEmoji(text: String): String? {
        var i = 0
        while (i < text.length) {
            val end = clusterEnd(text, i)
            val cluster = text.substring(i, end)
            if (isEmoji(cluster)) return cluster
            i = end
        }
        return null
    }
}
