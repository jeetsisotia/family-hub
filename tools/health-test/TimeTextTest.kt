import com.familyhub.app.health.TimeText
private var fails = 0
private fun check(n: String, ok: Boolean, d: Any? = null) { println((if (ok) "PASS " else "FAIL ") + n + (if (ok) "" else " -> $d")); if (!ok) fails++ }
private fun t(h: Int, m: Int = 0) = h to m
fun main() {
    fun read(s: String) = TimeText.parse(s)
    check("plain list", read("08:00, 20:30").times == listOf(t(8), t(20, 30)) && read("08:00, 20:30").clean)
    check("am/pm with spaces", read("8 am, 9:15pm").times == listOf(t(8), t(21, 15)))
    check("12am/12pm", read("12am, 12pm, 12:30 am").times == listOf(t(0), t(0, 30), t(12)))
    check("dot minutes two digits", read("8.30; 20.45").times == listOf(t(8, 30), t(20, 45)))
    check("a.m./p.m.", read("9 a.m. / 9 p.m.").times == listOf(t(9), t(21)))
    check("TIME-1 space separated 24h is two times, not 08:20", read("08:00 20:00").times == listOf(t(8), t(20)))
    check("TIME-1 8am 8pm", read("8am 8pm").times == listOf(t(8), t(20)))
    check("TIME-1 and", read("8am and 8pm").times == listOf(t(8), t(20)))
    check("TIME-2 trailing full stop", read("8pm.").times == listOf(t(20)))
    check("TIME-3 four digits", read("0800, 2000").times == listOf(t(8), t(20)))
    check("TIME-4 13pm is not accepted", read("13pm").times.isEmpty() && read("13pm").unread == listOf("13pm"))
    check("TIME-5 8.5 is not accepted", read("8.5").times.isEmpty() && !read("8.5").clean)
    check("TIME-6 Devanagari digits read", read("\u096E:\u0969\u0966").times == listOf(t(8, 30)))
    check("TIME-7 a range is not accepted", read("08:00 - 20:00").times.isEmpty() && !read("08:00 - 20:00").clean)
    check("bare numbers separated by space are ambiguous", !read("8 9").clean)
    check("0am rejected", !read("0am").clean)
    check("25:00 rejected", !read("25:00").clean && read("25:00").times.isEmpty())
    check("one bad fragment never hides a good one but is reported", read("08:00, banana, 20:00").times == listOf(t(8), t(20)) && read("08:00, banana, 20:00").unread == listOf("banana"))
    check("duplicates removed and sorted", read("20:00, 08:00, 8am").times == listOf(t(8), t(20)))
    check("blank is clean and empty", read("  ").clean && read("").times.isEmpty())
    check("canonical", TimeText.canonical(listOf(t(20), t(8, 5))) == "08:05, 20:00")
    check("review: old misreading flagged", TimeText.needsReview("08:00 20:00") && TimeText.needsReview("8am 8pm") && TimeText.needsReview("banana"))
    check("review: ordinary schedules are not flagged", !TimeText.needsReview("08:00, 20:30") && !TimeText.needsReview("8 am, 9:15pm") && !TimeText.needsReview(""))
    check("TIME-8 saved '08:00 20:00' keeps ringing as before until reviewed", TimeText.activeTimes("08:00 20:00") == TimeText.legacyReading("08:00 20:00"))
    check("TIME-8 clean schedule uses the strict reading", TimeText.activeTimes("8:00, 20:30") == listOf(8 to 0, 20 to 30))
    check("TIME-8 saved canonical text is clean after a review", !TimeText.needsReview(TimeText.canonical(TimeText.parse("08:00 20:00").times)))
    println(if (fails == 0) "ALL PASSED" else "FAILURES: $fails"); if (fails > 0) System.exit(1)
}
