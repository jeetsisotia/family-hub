import com.familyhub.app.health.Macros
import com.familyhub.app.health.MealsAgain

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    fun r(title: String, at: Long, vararg more: Pair<String, Any?>) = mapOf("title" to title, "meal" to "Lunch", "dateMillis" to at) + more
    val dal = r("Dal and rice", 10, "kcal" to 400.0, "proteinG" to 12.0)
    val l = MealsAgain.list(listOf(dal, dal + ("dateMillis" to 30L) + ("title" to "dal and rice "), r("Roti", 20), dal + ("kcal" to 300.0)))
    check("the same meal once, the latest first", l.map { it.title to it.times } == listOf("dal and rice" to 2, "Roti" to 1, "Dal and rice" to 1))
    check("other calories are another meal", l[0].kcal == 400.0 && l[2].kcal == 300.0)
    check("unknown stays unknown", l[1].kcal == null && !l[1].macros.known && l[1].fields().keys == setOf("title", "meal", "kcal", "notes"))
    check("values are copied", l[0].fields().let { it["kcal"] == 400.0 && it["proteinG"] == 12.0 && "fatG" !in it && "dateMillis" !in it })
    check("zero is kept as zero", MealsAgain.list(listOf(r("Water", 1, "kcal" to 0))).single().fields()["kcal"] == 0.0)
    check("search by every word", MealsAgain.list(listOf(dal, r("Roti", 1)), " RICE dal ").single().title == "Dal and rice" && MealsAgain.list(listOf(dal), "xyz").isEmpty())
    check("deleted, nameless and dateless ones are left out", MealsAgain.list(listOf(dal + ("isDeleted" to true), r(" ", 1), mapOf("title" to "x"))).isEmpty())
    check("words", l[0].text() == "Lunch, 400 kcal, protein 12 g" && l[1].text() == "Lunch")
    println("MealsAgain: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
