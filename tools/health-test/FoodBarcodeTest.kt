import com.familyhub.app.health.FoodBarcode
import java.io.File

var fails = 0; var n = 0
fun check(c: Boolean, what: String) { n++; if (!c) { fails++; println("FAIL $what") } }

fun main() {
    // Barcodes: the last digit checks the others
    check(FoodBarcode.code("3017620422003") == "3017620422003", "EAN-13")
    check(FoodBarcode.code(" 8 901058 000290 ") == "8901058000290", "spaces from the packet")
    check(FoodBarcode.code("96385074") == "96385074" && FoodBarcode.code("036000291452") == "036000291452", "EAN-8 and UPC-A")
    for (bad in listOf("", "1234", "3017620422004", "301762042200A", "3017620422003/../x", "301762-0422003", "३०१७६२०४२२००३", "000000000000000")) check(FoodBarcode.code(bad) == null, "not a barcode: $bad")

    // What the database says
    fun p(name: String?, kcal: Any?, kj: Any? = null, brands: String? = "Brand, Other") = FoodBarcode.product("96385074", name, brands, kcal, kj, "30 g")
    check(p("Biscuits", 450)?.let { it.kcal100 == 450.0 && it.brand == "Brand" && it.title == "Biscuits (Brand)" && !it.oddEnergy } == true, "plain")
    check(p("Brand Biscuits", "450.5")?.let { it.kcal100 == 450.5 && it.title == "Brand Biscuits" } == true, "a number as text, brand in the name")
    check(p("Juice", null, 180)?.kcal100?.let { kotlin.math.abs(it - 43.02) < 0.01 } == true, "only kJ")
    check(p("Water", 0)?.kcal100 == 0.0, "zero is a value")
    check(p("Odd", 4500)?.let { it.kcal100 == null && it.oddEnergy } == true, "an impossible value is not used, and said")
    check(p("Odd", -1)?.kcal100 == null, "negative")
    check(p("Unknown energy", null)?.let { it.kcal100 == null && !it.oddEnergy } == true, "none")
    check(p("  ", 100) == null && p(null, 100) == null, "no name, nothing to show")
    check(p("A\nB" + "x".repeat(300), 1)?.name?.let { '\n' !in it && it.length == 120 } == true, "long and odd names are cut")

    // What was eaten
    check(FoodBarcode.amount("30") == 30.0 && FoodBarcode.amount(" 12,5 ") == 12.5, "amounts")
    for (bad in listOf("", "0", "-5", "abc", "30g", "999999", "NaN", "Infinity")) check(FoodBarcode.amount(bad) == null, "not an amount: $bad")
    check(FoodBarcode.kcal(539.0, 30.0) == 162 && FoodBarcode.kcal(0.0, 250.0) == 0, "kcal")

    // Only the number leaves the phone
    val client = File("app/src/main/java/com/familyhub/app/core/connectors/FreeData.kt").readText().substringAfter("suspend fun food(").substringBefore("// ----")
    check("require(FoodBarcode.code(code) == code)" in client, "only a checked number is put in the address")
    check(client.substringAfter("https://").substringBefore("\"").let { Regex("\\$[A-Za-z]+").findAll(it).map { m -> m.value }.toList() == listOf("\$code") }, "nothing else is in the address")
    check("p.optString(" !in client, "an empty field must not become the word null")
    val ui = File("app/src/main/java/com/familyhub/app/ui/health/FoodBarcodeAdd.kt").readText()
    check(Regex("asciiDigits\\(\\)").findAll(ui).count() == 3, "Hindi digits work in every field")
    check("Only the barcode number is sent" in ui && "Data from Open Food Facts" in ui, "said and credited")

    check(Regex("by remember \\{").findAll(ui).count() == 1 && "var busy by remember {" in ui, "turning the phone keeps all but the running lookup")
    val screen = File("app/src/main/java/com/familyhub/app/ui/modules/ModuleScreen.kt").readText()
    check("if (canAdd) com.familyhub.app.ui.health.FoodBarcodeButton" in screen && "canAdd = !viewOnly" in screen, "hidden for view-only, like the + button")

    println("FoodBarcode: $n checks, $fails failures")
    if (fails == 0) println("ALL PASSED") else kotlin.system.exitProcess(1)
}
