import com.familyhub.app.ui.common.parseTimes

/**
 * QA probe of the app's medicine/appointment time reader `ui/common/parseTimes` (synthetic text only). It decides when medicine reminders fire,
 * so a misread time or a silently dropped time is a safety matter. FINDING lines are report-only; QA_STRICT_TIMES=1 makes them fail.
 * Requirement: a typed time is either read as the person meant it or NOT accepted (never silently turned into a different time).
 */
private var findings = 0; private var checks = 0
private fun t(h: Int, m: Int = 0) = h to m
private fun expect(id: String, text: String, want: List<Pair<Int, Int>>) {
    checks++
    val got = parseTimes(text)
    if (got == want) println("PASS $id '$text' -> $got")
    else { findings++; println("FINDING $id '$text' -> read as $got, expected $want") }
}
fun main() {
    expect("T-1", "08:00, 20:30", listOf(t(8), t(20, 30)))
    expect("T-2", "8 am, 9:15pm", listOf(t(8), t(21, 15)))
    expect("T-3", "12am, 12pm, 12:30 am", listOf(t(0), t(0, 30), t(12)))
    expect("T-4", "8.30; 20.45", listOf(t(8, 30), t(20, 45)))
    expect("T-5", "9 a.m. / 9 p.m.", listOf(t(9), t(21)))
    // inputs people really type
    expect("T-6", "08:00 20:00", listOf(t(8), t(20)))          // space between two times
    expect("T-7", "8am 8pm", listOf(t(8), t(20)))
    expect("T-8", "8am and 8pm", listOf(t(8), t(20)))
    expect("T-9", "8pm.", listOf(t(20)))                       // trailing full stop
    expect("T-10", "0800, 2000", listOf(t(8), t(20)))          // four digits, no colon
    expect("T-11", "13pm", emptyList())                        // impossible: not accepted rather than read as 13:00
    expect("T-12", "8.5", emptyList())                         // ambiguous: must not become 08:05
    expect("T-13", "\u096E:\u0969\u0966", listOf(t(8, 30)))      // Devanagari digits 8:30 (Hindi keyboard)
    expect("T-14", "08:00 - 20:00", emptyList())               // a range is not a list of times: not accepted
    println(if (findings == 0) "ALL PASSED ($checks checks)" else "FINDINGS: $findings of $checks")
    if (findings > 0 && System.getenv("QA_STRICT_TIMES") == "1") System.exit(1)
}
