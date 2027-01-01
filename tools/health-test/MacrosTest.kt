import com.familyhub.app.health.FoodBarcode
import com.familyhub.app.health.Macros

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val m = Macros(6.3, 57.5, 30.9)
    check("what was eaten of 100 g values", m.eaten(200.0) == Macros(12.6, 115.0, 61.8) && m.eaten(30.0) == Macros(1.9, 17.3, 9.3) && Macros(1.0).eaten(50.0) == Macros(0.5))
    check("saved and read again", Macros.read(m.fields()) == m && Macros.read(Macros(protein = 5.0).fields()) == Macros(protein = 5.0))
    check("unknown is not zero", Macros.read(emptyMap()) == Macros() && !Macros().known && Macros(0.0).known && Macros().text() == "")
    check("broken values are not read", Macros.read(mapOf("proteinG" to -1, "carbsG" to "x", "fatG" to Double.NaN)) == Macros() && Macros.read(mapOf("proteinG" to 1001)) == Macros())
    check("words", Macros(12.0, 40.5, 0.0).text() == "Protein 12 g, carbs 40.5 g, fat 0 g" && Macros(fat = 3.0).text() == "Fat 3 g")
    check("typed", Macros.typed("12,5") == 12.5 && Macros.typed(" 0 ") == 0.0 && listOf("", "x", "-1", "1001", "NaN", "1.2.3").all { Macros.typed(it) == null })
    check("from the database", Macros.per100(6.3, "57.5", 30.9) == m && Macros.per100(null, 5, null) == Macros(carbs = 5.0))
    check("impossible data is not used", Macros.per100(101, 0, 0) == Macros() && Macros.per100(40, 40, 40) == Macros() && Macros.per100(-1, 5, 5) == Macros())
    val t = Macros.totals(listOf(Macros(10.0, 20.0, null), Macros(5.5, null, null), Macros(1.0, 2.0, 3.0)), listOf(60, null, 0))
    check("totals say what is missing", t.map { it.text() } == listOf("Protein: 16.5 g of 60 g", "Carbs: 22 g, not known for 1 meal", "Fat: 3 g, not known for 2 meals"))
    fun p(a: Any?, b: Any?, c: Any?) = FoodBarcode.product("96385074", "Biscuits", "", 450, null, "", a, b, c)!!
    check("a product carries them", p(6.3, 57.5, 30.9).macros100 == m && !p(null, null, null).macros100.known)
    println("Macros: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
