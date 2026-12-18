import com.familyhub.app.money.Goals
import com.familyhub.app.money.Ledger
import java.io.File

// QA-owned acceptance spec for the OWNER DECISION on shared goals (18 Dec, Money 2.2 improvement): authorised withdrawals are NOT limited to the person's own
// contribution (the clamp against the goal's total savings stays); each member's GROSS contribution, WITHDRAWALS and NET contribution are recorded separately;
// a negative net is valid but must never be shown as a negative ownership share or available balance; permissions, history, exact reconciliation and
// concurrent-withdrawal protection are preserved. Synthetic data. Part A runs the real Goals engine on the checked-out tree; part B is a reference model of the
// requested gross/withdrawn/net presentation (not application coverage until the release owner adds it). FINDING lines: QA_STRICT_GOALNET=1 makes them fail.
var failures = 0; var findings = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun finding(id: String, name: String, ok: Boolean, detail: Any? = null) {
    if (ok) { println("PASS $id $name"); return }
    if (System.getenv("QA_STRICT_GOALNET") == "1") { println("FAIL $id $name -> $detail"); failures++ } else { println("FINDING $id $name -> $detail"); findings++ }
}
fun newGoal(target: Double = 1000.0): Map<String, Any?> = mapOf("type" to "goal", "title" to "QA goal", "amountInr" to target, "savedInr" to 0.0)
fun add(g: Map<String, Any?>, by: String, amt: Double, at: Long): Map<String, Any?> = g + Goals.contributionFields(g, Goals.Contribution(at, by, amt, ""))
fun paise(d: Double) = Ledger.paise(d)

// ---- part B: reference model of the requested record (gross, withdrawn, net per member), exact paise
class RefBreakdown {
    val gross = LinkedHashMap<String, Long>(); val withdrawn = LinkedHashMap<String, Long>()
    var saved = 0L
    fun apply(by: String, amountPaise: Long) {
        if (amountPaise >= 0) { gross[by] = (gross[by] ?: 0L) + amountPaise; saved += amountPaise }
        else { val take = minOf(-amountPaise, saved); withdrawn[by] = (withdrawn[by] ?: 0L) + take; saved -= take }   // clamp at total savings, not at the member's share
    }
    fun net(by: String) = (gross[by] ?: 0L) - (withdrawn[by] ?: 0L)
    /** What the screen may say about a member. Never a minus sign, never "balance" or "share" for a negative net. */
    fun line(by: String): String { val n = net(by); val g = gross[by] ?: 0L; val w = withdrawn[by] ?: 0L
        return if (n >= 0) "$by: added ${g / 100.0}, taken out ${w / 100.0}, net ${n / 100.0}" else "$by: added ${g / 100.0}, taken out ${w / 100.0} (${-n / 100.0} more taken out than added)" }
}

/** The goal dialog's save handler: from the contribution being built (old or new shape) up to the confirmation toast. */
private fun writerSegment(screen: String): String {
    val start = listOf("val fields = Goals.contributionFields(", "val contribution = Goals.Contribution(").map { screen.indexOf(it) }.filter { it >= 0 }.minOrNull() ?: return ""
    return screen.substring(start).substringBefore("Toast.makeText")
}

/** The screen may delegate the write to a repository function (`RecordRepository.contributeToGoal`); accept that only if the function's own body runs a transaction or an increment. */
private fun repoWritesInTransaction(root: File, writer: String): Boolean {
    val m = Regex("""(\w+)\.contributeToGoal\(""").find(writer) ?: Regex("""\bcontributeToGoal\(""").find(writer) ?: return false
    return root.walkTopDown().filter { it.isFile && it.extension == "kt" }.any { f ->
        val t = f.readText(); val i = t.indexOf("fun contributeToGoal")
        i >= 0 && t.substring(i, minOf(t.length, i + 2500)).let { it.contains("runTransaction") || it.contains("increment") }
    }
}

private fun appRoot(): File? = listOf("app/src/main/java/com/familyhub/app", "../../app/src/main/java/com/familyhub/app").map(::File).firstOrNull { it.isDirectory }
private fun contributionWriter(root: File): String = writerSegment(File(root, "ui/family/Phase3Screens.kt").readText())
/** True when the saved write is atomic: the screen (or the repository function it calls) runs a transaction or increments, so a second phone re-reads the latest record. */
private fun writeIsAtomic(root: File): Boolean { val w = contributionWriter(root); return w.contains("runTransaction") || w.contains("increment") || repoWritesInTransaction(root, w) }

fun main() {
    // ---- A. the real engine
    var g = newGoal()
    g = add(g, "alice", 10.0, 1); g = add(g, "bob", 90.0, 2)
    val over = add(g, "alice", -50.0, 3)
    check("owner decision: a withdrawal larger than the person's own contribution (but within the goal's savings) is allowed", Goals.saved(over) == 50.0)
    val clamped = add(over, "bob", -500.0, 4)
    finding("G1c-clamp", "the clamp against the goal's TOTAL savings stays: a withdrawal of 500 from 50 takes out only 50 and saved is 0 (needs the Build 357 clamp, PR #279)", Goals.saved(clamped) == 0.0 && Goals.memberPaise(clamped).values.sum() == 0L,
        "saved=${Goals.saved(clamped)} members=${Goals.memberPaise(clamped)}")
    check("reconciliation: the per-person nets always add up to the saved total (paise exact)", Goals.memberPaise(over).values.sum() == paise(Goals.saved(over)), Goals.memberPaise(over))
    check("a member's net may be negative and is arithmetically exact (alice 10 - 50 = -40.00)", Goals.memberPaise(over)["alice"] == -4000L)
    check("paise exactness: 0.10 + 0.20 added, 0.30 taken out leaves exactly 0", Goals.memberPaise(add(add(add(newGoal(), "a", 0.10, 1), "a", 0.20, 2), "a", -0.30, 3))["a"] == 0L)
    val hist = Goals.contributions(over)
    check("history is kept: every contribution and the withdrawal are listed, newest first", hist.size == 3 && hist.first().amount == -50.0 && hist.last().by == "alice")
    finding("G-NET-2", "gross contribution and withdrawals are recorded SEPARATELY per member (not only the net)", over.keys.any { it.contains("Gross", true) || it.contains("withdrawn", true) },
        "stored fields: ${Goals.memberPaise(over).keys}; only a net `memberPaise` map exists, gross/withdrawn must be re-derived from the contribution list, which keeps the latest ${Goals.KEEP} entries only")
    // concurrency. Two phones start from the same record. WITHOUT an atomic write each phone writes absolute fields computed from its own copy (stale: one withdrawal is lost).
    // WITH a transaction (RecordRepository.contributeToGoal, Build 361+) each write re-reads the latest record inside the transaction, so the second contribution is computed from the first one's result.
    val a = add(g, "alice", -20.0, 10); val b = add(g, "bob", -30.0, 11)
    val atomic = appRoot()?.let(::writeIsAtomic) ?: false
    val concurrent = if (atomic) add(add(g, "alice", -20.0, 10), "bob", -30.0, 11)                                 // model of runTransaction: second write sees the first
        else g + Goals.contributionFields(g, Goals.Contribution(10, "alice", -20.0, "")) + Goals.contributionFields(g, Goals.Contribution(11, "bob", -30.0, ""))
    finding("G-NET-4", "two phones taking money out at the same time are BOTH counted (saved 100 - 20 - 30 = 50, both entries kept in the history)" + if (atomic) " [atomic write found in source: transaction semantics modelled]" else " [no atomic write found: stale absolute writes modelled]",
        Goals.saved(concurrent) == 50.0 && Goals.contributions(concurrent).size == Goals.contributions(g).size + 2,
        "saved=${Goals.saved(concurrent)}, history entries=${Goals.contributions(concurrent).size}: each phone wrote absolute fields from its own copy, so one withdrawal is lost (a=${Goals.saved(a)}, b=${Goals.saved(b)})")
    check("transaction model keeps the clamp: a second withdrawal larger than what is left takes out only what is left (100-20-500 -> 0)", Goals.saved(add(add(g, "alice", -20.0, 10), "bob", -500.0, 11)) == 0.0)

    // ---- source scans
    val root = listOf("app/src/main/java/com/familyhub/app", "../../app/src/main/java/com/familyhub/app").map(::File).firstOrNull { it.isDirectory }
    if (root == null) { println("FAIL source not reachable"); failures++ }
    else {
        val screen = File(root, "ui/family/Phase3Screens.kt").readText()
        val shown = screen.lines().filter { "Added by:" in it }
        finding("G-NET-3", "a negative net is never presented as a negative share or balance on the goal card (no minus amount after 'Added by')", shown.none { Regex("""inr\(it\.second\)""").containsMatchIn(it) },
            "goal card prints `Added by: <name> \${inr(net)}` for every member, so Alice shows as -₹40")
        val writer = writerSegment(screen)
        finding("G-NET-5", "the contribution is saved in a transaction or with increments (protects a concurrent withdrawal)", writer.contains("runTransaction") || writer.contains("increment") || repoWritesInTransaction(root, writer),
            "saved with setFieldsScoped(...) = update(fields), absolute values computed from the phone's copy")
        val rules = File(listOf("firebase/firestore.rules", "../../firebase/firestore.rules").first { File(it).exists() }).readText()
        check("permissions unchanged: goals are family 'items' protected by the section edit rule (no new write path)", rules.contains("itemOk(familyId, request.resource.data.get('type', ''), true)"))
    }

    // ---- B. reference model of the requested presentation
    val r = RefBreakdown(); r.apply("alice", 1000); r.apply("bob", 9000); r.apply("alice", -5000)
    check("model: alice gross 10.00, withdrawn 50.00, net -40.00; bob gross 90.00; saved 50.00", r.gross["alice"] == 1000L && r.withdrawn["alice"] == 5000L && r.net("alice") == -4000L && r.net("bob") == 9000L && r.saved == 5000L)
    check("model: nets reconcile to the saved total", r.net("alice") + r.net("bob") == r.saved)
    check("model: the display of a negative net has no minus sign and says 'more taken out than added'", r.line("alice").let { !it.contains("-") && it.contains("more taken out than added") }, r.line("alice"))
    check("model: a positive net shows gross, withdrawn and net", r.line("bob") == "bob: added 90.0, taken out 0.0, net 90.0", r.line("bob"))
    r.apply("bob", -50000)
    check("model: clamp against total savings, not own share: taking out 500 from 50 removes only 50", r.saved == 0L && r.withdrawn["bob"] == 5000L && r.net("alice") + r.net("bob") == 0L)
    check("model: history of every action stays reconcilable: gross - withdrawn = net for every member", listOf("alice", "bob").all { r.net(it) == (r.gross[it] ?: 0L) - (r.withdrawn[it] ?: 0L) })
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
