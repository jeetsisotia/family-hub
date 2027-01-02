import com.familyhub.app.health.Drinks
import com.familyhub.app.health.Drinks.Drink

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    fun d(kind: String, ml: Int, at: Long = 1) = Drink("$kind$at", kind, ml, at)
    check("usual kinds can be saved as they are", Drinks.KINDS.all { Drinks.problem(it.first, it.second) == null && Drinks.clean(it.first) == it.first } && Drinks.KINDS.map { it.first }.distinct().size == Drinks.KINDS.size)
    check("own words", Drinks.clean("  green \n  tea ") == "Green tea" && Drinks.clean("COFFEE") == "Coffee" && Drinks.clean("x".repeat(60)).length == 30 && Drinks.clean("छाछ") == "छाछ")
    check("what cannot be saved", Drinks.problem(" ", 100) != null && Drinks.problem("Tea", null) != null && Drinks.problem("Tea", 0) != null && Drinks.problem("Tea", 3001) != null && Drinks.problem("Tea", 3000) == null)
    val saved = mapOf("b" to mapOf("kind" to "Coffee", "ml" to 150L, "at" to 20L), "a" to mapOf("kind" to "Tea", "ml" to 150.0, "at" to 10L), "c" to mapOf("kind" to "", "ml" to 1, "at" to 1), "d" to "x", "e" to mapOf("kind" to "Tea", "ml" to 99999, "at" to 1), "f" to mapOf("kind" to "Tea", "ml" to 100))
    check("read in the order of time, broken ones left out", Drinks.read(saved) == listOf(Drink("a", "Tea", 150, 10), Drink("b", "Coffee", 150, 20)))
    check("nothing saved", Drinks.read(null).isEmpty() && Drinks.read("x").isEmpty() && Drinks.day(emptyList()) == "" && Drinks.history(emptyList()).isEmpty())
    check("amounts", listOf(50, 999, 1000, 1050, 1500, 2345).map(Drinks::amount) == listOf("50 ml", "999 ml", "1 l", "1.05 l", "1.5 l", "2.34 l"))
    check("a day, the most first", Drinks.day(listOf(d("Coffee", 150), d("Tea", 150), d("tea", 150, 2))) == "Tea 2 (300 ml), Coffee 1 (150 ml)")
    check("several days", Drinks.history(listOf(listOf(d("Tea", 500), d("Tea", 500, 2)), listOf(d("Tea", 250), d("Milk", 200)), emptyList())) == listOf("Tea: 3 times on 2 days, 1.25 l", "Milk: 1 time on 1 day, 200 ml"))
    println("Drinks: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
