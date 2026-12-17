// Universal search: matching, ranking, highlighting, suggestions, recent searches (run by the Unit tests workflow).
import com.familyhub.app.core.search.SearchIndex
import com.familyhub.app.core.search.SearchIndex.Doc
import com.familyhub.app.core.search.SearchSeed

var failures = 0
fun check(name: String, cond: Boolean, detail: Any? = null) { if (cond) println("PASS $name") else { failures++; println("FAIL $name ${detail ?: ""}") } }

fun main() {
    val docs = listOf(
        Doc("1", "Finance", "transactions", "DMart groceries", "Groceries · UPI", "weekly shopping", 1_000L, 1250.0),
        Doc("2", "Finance", "transactions", "Uber", "Transport", "office cab", 3_000L, 220.0),
        Doc("3", "Documents", "documents", "Car insurance policy", "Insurance · Ravi", "renew before march", 2_000L),
        Doc("4", "Shopping", "shopping", "Milk", "Groceries · Main list", "", 4_000L, 60.0),
        Doc("5", "People", "family", "Ravi Kumar", "Brother · ravi@example.com"),
        Doc("6", "Maintenance", "maintenance", "Car service", "Vehicles", "next due in April", 5_000L, 4500.0),
        Doc("7", "Finance", "transactions", "Insurance premium", "Insurance", "LIC", 6_000L, 12000.0)
    )
    fun ids(q: String, sec: String? = null) = SearchIndex.search(q, docs, sec).map { it.doc.id }

    check("finds by title word", ids("uber") == listOf("2"))
    check("case and spacing ignored", ids("  DMART  ") == listOf("1"))
    check("every word must match (car + insurance → only the policy)", ids("car insurance") == listOf("3"), ids("car insurance"))
    check("words can be in any field (notes, subtitle)", ids("renew march") == listOf("3"))
    check("amount found with ₹ and commas", ids("₹1,250") == listOf("1") && ids("12000") == listOf("7"), ids("₹1,250"))
    check("searches across sections (people, documents, maintenance, finance)", ids("ravi").toSet() == setOf("3", "5"), ids("ravi"))
    check("title starting with the words ranks first", ids("car").first() == "3" || ids("car").first() == "6", ids("car"))
    check("title matches rank above matches elsewhere", ids("insurance").take(2).toSet() == setOf("3", "7") && ids("groceries").first() == "1", ids("groceries"))
    check("section filter keeps one section", ids("groceries", "Shopping") == listOf("4"))
    check("no words, no results", ids("   ").isEmpty())
    check("nothing matching, nothing returned", ids("zorbing").isEmpty())

    val hit = SearchIndex.search("car ins", docs).first { it.doc.id == "3" }
    check("highlight: ranges for every word in the title", hit.titleRanges == listOf(0..2, 4..6), hit.titleRanges)
    check("highlight: overlapping words merge", SearchIndex.ranges("Insurance", listOf("ins", "nsu")) == listOf(0..3))

    check("suggestions: titles starting with the text first", SearchIndex.suggestions("ca", docs) == listOf("Car insurance policy", "Car service"), SearchIndex.suggestions("ca", docs))
    check("suggestions: need 2 letters", SearchIndex.suggestions("c", docs).isEmpty())

    var recent = listOf("milk", "uber")
    recent = SearchIndex.remember(recent, "Uber")
    check("recent: newest first, repeat moved up (case ignored)", recent == listOf("Uber", "milk"), recent)
    recent = (1..15).fold(recent) { r, i -> SearchIndex.remember(r, "query $i") }
    check("recent: at most 10 kept", recent.size == 10 && recent.first() == "query 15")
    check("recent: one letter is not saved", SearchIndex.remember(listOf("a1"), "x") == listOf("a1"))

    val secs = SearchIndex.sections(SearchIndex.search("groceries", docs), listOf("Shopping", "Finance"))
    check("filter chips: sections in app order with counts", secs == listOf("Shopping" to 1, "Finance" to 1), secs)

    SearchSeed.put("acctA", "documents", "Car insurance policy")
    check("seed: the opened screen gets the search once", SearchSeed.take("acctA", "documents") == "Car insurance policy" && SearchSeed.take("acctA", "documents") == "")
    SearchSeed.put("acctA", "documents", "Passport")
    check("seed: another account never receives it", SearchSeed.take("acctB", "documents") == "" && SearchSeed.take("acctA", "documents") == "")

    // A02 search privacy: nothing leaves the phone while typing.
    val P = com.familyhub.app.core.search.SearchPrivacy
    check("privacy: typing sends nothing anywhere", P.allowed("hdfc statement", null, connectedApps = 3).isEmpty())
    check("privacy: a tap sends to that one place only", P.allowed("hdfc statement", com.familyhub.app.core.search.SearchPrivacy.Dest.WIKIPEDIA, 3) == setOf(com.familyhub.app.core.search.SearchPrivacy.Dest.WIKIPEDIA))
    check("privacy: connected apps only when one is connected", P.allowed("q", com.familyhub.app.core.search.SearchPrivacy.Dest.CONNECTED_APPS, 0).isEmpty() && P.allowed("q", com.familyhub.app.core.search.SearchPrivacy.Dest.CONNECTED_APPS, 1) == setOf(com.familyhub.app.core.search.SearchPrivacy.Dest.CONNECTED_APPS))
    check("privacy: blank words go nowhere", P.allowed("  ", com.familyhub.app.core.search.SearchPrivacy.Dest.WEB, 1).isEmpty())
    check("privacy: results are dropped when the words change", P.stillValid("tax", "tax ") && !P.stillValid("tax", "taxi") && !P.stillValid("", ""))
    check("privacy: recent searches kept per account, none when signed out", P.recentSlot("abc") == "recent_abc" && P.recentSlot("abc") != P.recentSlot("xyz") && P.recentSlot(null) == null && P.recentSlot("") == null)
    check("privacy: the old shared list is a different slot", P.recentSlot("abc") != P.LEGACY_SLOT)

    println(if (failures == 0) "ALL PASSED" else "$failures FAILED")
    if (failures > 0) kotlin.system.exitProcess(1)
}
