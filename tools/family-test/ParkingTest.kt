import com.familyhub.app.family.Parking
import com.familyhub.app.family.Parking.Spot

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val s = Parking.spot(1_000, " Level B2 |\n pillar 14 ", 12.9716, 77.5946, 11.2)!!
    check("a place with a note", s == Spot(1_000, "Level B2 | pillar 14", 12.9716, 77.5946, 11.2))
    check("kept and read again", Parking.decode(Parking.encode(s)) == s)
    val only = Parking.spot(5, "near gate 3", null, null, null)!!
    check("a note alone", !only.placed && Parking.decode(Parking.encode(only)) == only)
    check("nothing to find it by", Parking.spot(5, " ", null, null, 4.0) == null)
    check("impossible positions count as none", listOf(91.0 to 0.1, 1.0 to 181.0, 0.0 to 0.0, Double.NaN to 1.0).all { (a, b) -> Parking.spot(5, "", a, b, 1.0) == null && Parking.spot(5, "x", a, b, 1.0) == Spot(5, "x") })
    check("damaged text", listOf(null, "", "x|1|2|3|a", "5|||", "5||||").all { Parking.decode(it) == null })
    check("never sounds too exact", Parking.nearText(s) == "Position within about 15 m" && "2 km" in Parking.nearText(s.copy(accuracy = 1500.0)) && "only your note" in Parking.nearText(only) && "not said" in Parking.nearText(s.copy(accuracy = null)))
    val m = 60_000L
    check("how long ago", listOf(0L to "just now", -5 * m to "just now", 5 * m to "5 min ago", 60 * m to "1 h ago", 200 * m to "3 h 20 min ago", 1440 * m to "1 day ago", 3000 * m to "2 days ago").all { (d, t) -> Parking.since(0, d) == t })
    for (f in listOf("backup_rules", "data_extraction_rules")) check("not in the backup of the phone: $f", "parking" !in java.io.File("app/src/main/res/xml/$f.xml").readText())
    println("Parking: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
