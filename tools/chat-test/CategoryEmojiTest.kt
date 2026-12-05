import com.familyhub.app.core.emoji.CategoryEmoji

fun main() {
    var n = 0
    fun ok(c: Boolean, what: String) { check(c) { "FAILED: $what" }; n++ }

    // D01: typed text that is not an emoji does not become an icon.
    ok(CategoryEmoji.firstEmoji("smile") == null, "plain word is rejected")
    ok(CategoryEmoji.firstEmoji("am") == null, "two letters are rejected")
    ok(CategoryEmoji.firstEmoji("123") == null, "digits alone are rejected")
    ok(CategoryEmoji.firstEmoji("") == null, "empty is rejected")
    ok(CategoryEmoji.firstEmoji("©") == null, "text-style copyright sign is rejected")
    // Real emoji, pasted alone or with text, are kept whole.
    ok(CategoryEmoji.firstEmoji("🛒") == "🛒", "simple emoji")
    ok(CategoryEmoji.firstEmoji("food 🍕 yum") == "🍕", "emoji inside text")
    ok(CategoryEmoji.firstEmoji("👍🏽") == "👍🏽", "skin tone kept")
    ok(CategoryEmoji.firstEmoji("👨‍👩‍👧") == "👨‍👩‍👧", "family ZWJ sequence kept")
    ok(CategoryEmoji.firstEmoji("🇮🇳") == "🇮🇳", "flag kept")
    ok(CategoryEmoji.firstEmoji("✈️") == "✈️", "variation selector kept")
    ok(CategoryEmoji.firstEmoji("☕") == "☕", "BMP emoji")
    ok(CategoryEmoji.firstEmoji("1️⃣") == "1️⃣", "keycap")
    ok(CategoryEmoji.firstEmoji("🪔🎁") == "🪔", "only the first of two")
    ok(CategoryEmoji.firstEmoji("🇮🇳🇺🇸") == "🇮🇳", "two flags split correctly")
    ok(CategoryEmoji.firstEmoji("ab👩🏽‍💻cd") == "👩🏽‍💻", "skin-toned ZWJ inside text")

    // Keyword search for money and life categories.
    ok(CategoryEmoji.search("fuel").contains("⛽"), "fuel")
    ok(CategoryEmoji.search("PETROL").contains("⛽"), "case-insensitive")
    ok(CategoryEmoji.search("fastag").contains("🛣️"), "fastag")
    ok(CategoryEmoji.search("emi").contains("🏦"), "emi")
    ok(CategoryEmoji.search("salon").contains("💇"), "salon")
    ok(CategoryEmoji.search("insur").contains("🛡️"), "prefix match")
    ok(CategoryEmoji.search("food takeaway").contains("🍕"), "all words must match")
    ok(CategoryEmoji.search("no-such-word").isEmpty(), "no match")
    ok(CategoryEmoji.search("  ").isEmpty(), "blank query")
    ok(CategoryEmoji.search("food", 2).size <= 2, "limit")
    // Every catalog entry is itself a valid emoji, and none repeats.
    ok(CategoryEmoji.ENTRIES.all { CategoryEmoji.firstEmoji(it.first) == it.first }, "catalog entries are emoji")
    ok(CategoryEmoji.ENTRIES.map { it.first }.toSet().size == CategoryEmoji.ENTRIES.size, "no duplicate entries")

    println("ALL PASSED ($n): category emoji search and emoji-only entry (D01)")
}
