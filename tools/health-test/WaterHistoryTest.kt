import com.familyhub.app.health.WaterHistory

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    fun of(vararg v: Pair<Int, Long>) = WaterHistory(8, List(30) { i -> v.toMap()[i] })
    check("nothing noted", of().text() == "No water noted in these 30 days." && of().compare() == null)
    check("a day without a note is not zero", of(0 to 8L, 29 to 5L).text() == "Noted on 2 of 30 days, on average 6.5 glasses on those days. Your goal of 8 was reached on 1 day.")
    val h = of(0 to 4L, 1 to 4L, 2 to 4L, 23 to 8L, 24 to 9L, 29 to 8L)
    check("the last 7 beside the ones before", h.compare() == "Last 7 days: 8.3 glasses a day (3 days noted). The 23 days before: 4 glasses (3 days noted).")
    check("goal reached", h.reached == 3); check("too few days are not compared", of(0 to 4L, 1 to 4L, 29 to 8L, 28 to 8L, 27 to 8L).compare() == null)
    check("one glass", of(3 to 1L).text().contains("1 glass on")); check("no goal, none reached", WaterHistory(0, listOf(3L)).reached == 0)
    println("WaterHistory: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
