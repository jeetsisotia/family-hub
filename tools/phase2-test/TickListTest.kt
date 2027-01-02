import com.familyhub.app.family.TickList
import com.familyhub.app.family.TickList.Add
import com.familyhub.app.family.TickList.Item
import com.familyhub.app.family.TickList.Remove
import com.familyhub.app.family.TickList.Tick

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val list = "Passport\n[x] Charger\n\n✓ Shoes\n[ ] Towel\n[X]Socks"
    val i = TickList.items(list)
    check("read as people wrote it", i == listOf(Item(0, "Passport", false), Item(1, "Charger", true), Item(3, "Shoes", true), Item(4, "Towel", false), Item(5, "Socks", true)))
    check("counted", TickList.count(list) == "3 of 5" && TickList.count(" \n ") == "" && TickList.items("[x]  ").isEmpty())
    check("ticking touches one line", TickList.apply(list, Tick(i[0], true)) == "[x] Passport\n[x] Charger\n\n✓ Shoes\n[ ] Towel\n[X]Socks")
    check("unticking", TickList.apply(list, Tick(i[2], false)) == "Passport\n[x] Charger\n\nShoes\n[ ] Towel\n[X]Socks" && TickList.apply(list, Tick(i[3], true))!!.lines()[4] == "[x] Towel")
    check("already so: nothing changes", TickList.apply(list, Tick(i[1], true)) == list)
    check("removing", TickList.apply(list, Remove(i[1])) == "Passport\n\n✓ Shoes\n[ ] Towel\n[X]Socks")
    check("adding", TickList.apply("", Add(" Sun\n cream ")) == "Sun cream" && TickList.apply("A\n\n", Add("[x] B")) == "A\nB" && TickList.apply("A", Add("  ")) == null)
    // Two people at once: the second change is made on what the first one left.
    val first = TickList.apply(list, Remove(i[0]))!!
    check("found again when lines moved", TickList.apply(first, Tick(i[3], true)) == "[x] Charger\n\n✓ Shoes\n[x] Towel\n[X]Socks")
    check("both ticks stay", TickList.count(TickList.apply(TickList.apply(list, Tick(i[0], true))!!, Tick(i[3], true))!!) == "5 of 5")
    check("gone meanwhile", TickList.apply(first, Tick(i[0], true)) == null && TickList.apply(first, Remove(i[0])) == null)
    check("the same words twice: the nearest", TickList.apply("Socks\nA\nSocks", Tick(Item(2, "Socks", false), true)) == "Socks\nA\n[x] Socks")
    check("full", TickList.apply((1..200).joinToString("\n") { "a$it" }, Add("b")) == null)
    check("for the next trip nothing is packed", TickList.fresh(list) == "Passport\nCharger\nShoes\nTowel\nSocks" && TickList.fresh(" ") == "")
    println("TickList: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
