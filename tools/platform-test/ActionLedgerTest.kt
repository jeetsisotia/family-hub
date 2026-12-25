import com.familyhub.app.core.platform.ActionEvent
import com.familyhub.app.core.platform.ActionLedger
import com.familyhub.app.core.platform.ActionLedger.Outcome
import com.familyhub.app.core.platform.ActionLedger.Receipt
import com.familyhub.app.core.platform.ActionRegistry
import java.io.File
import kotlin.system.exitProcess

private var fails = 0
private fun check(name: String, ok: Boolean) { println("CHECK $name: " + if (ok) "PASS" else "FAIL"); if (!ok) fails++ }
private fun r(o: Outcome, id: String = "a", kind: String = "water", at: Long = 1L) = Receipt(id, kind, "Water", o, at)
private fun steps(vararg o: Outcome) = o.fold(emptyList<Receipt>()) { l, x -> ActionLedger.record(l, r(x)) }

/** args[0]: AiActions.kt. The registry must know exactly the kinds that applyAction can run. */
fun main(args: Array<String>) {
    val src = File(args[0]).readText()
    val body = src.substringAfter("suspend fun applyAction(").substringBefore("suspend fun runAiAction(")
    val branch = Regex("(?m)^        ((?:\"[a-z_]+\"(?:, )?)+|FinanceActions\\.KIND) ->")
    val kinds = branch.findAll(body).flatMap { m ->
        if (m.groupValues[1] == "FinanceActions.KIND") sequenceOf("recategorize") else Regex("[a-z_]+").findAll(m.groupValues[1]).map { it.value }
    }.toSet()
    val known = ActionRegistry.ALL.map { it.kind }
    check("the source was read (${kinds.size} kinds)", kinds.size > 20)
    check("every action the app can run is registered, missing ${kinds - known.toSet()}", kinds.all { it in known })
    check("nothing is registered that the app cannot run, extra ${known.toSet() - kinds}", known.all { it in kinds })
    check("no kind is registered twice", known.size == known.toSet().size)

    check("nothing sent means nothing changed", ActionLedger.unsuccessful(false, null) == Outcome.FAILED && ActionLedger.unsuccessful(false, "UNAVAILABLE") == Outcome.FAILED)
    check("a refusal is a failure", listOf("PERMISSION_DENIED", "UNAUTHENTICATED", "INVALID_ARGUMENT").all { ActionLedger.unsuccessful(true, it) == Outcome.FAILED })
    check("no answer after sending is not a failure", listOf(null, "UNAVAILABLE", "DEADLINE_EXCEEDED", "CANCELLED", "UNKNOWN", "INTERNAL", "ABORTED", "something new").all { ActionLedger.unsuccessful(true, it) == Outcome.UNCONFIRMED })
    check("a refusal among several writes proves nothing about the others", ActionLedger.unsuccessful(true, "PERMISSION_DENIED", severalWrites = true) == Outcome.UNCONFIRMED)

    check("unconfirmed water is never repeated", !ActionLedger.mayRetry("water", Outcome.UNCONFIRMED))
    check("an unconfirmed dose is never repeated", !ActionLedger.mayRetry("medicine_taken", Outcome.UNCONFIRMED))
    check("an unconfirmed expense may be repeated", ActionLedger.mayRetry("expense", Outcome.UNCONFIRMED))
    check("an unknown action is never repeated after an unclear end", !ActionLedger.mayRetry("new_kind", Outcome.UNCONFIRMED))
    check("a real failure may always be retried", known.all { ActionLedger.mayRetry(it, Outcome.FAILED) })
    check("saving, done and undone never offer Retry", listOf(Outcome.STARTED, Outcome.DONE, Outcome.UNDONE).none { o -> known.any { ActionLedger.mayRetry(it, o) } })
    check("the text never says failed or done when it is unclear", known.all { k -> ActionLedger.text(k, Outcome.UNCONFIRMED).let { "Not confirmed" in it && "Done" !in it && "Nothing was changed" !in it } })
    check("the text invites a retry only when the button exists", known.all { ("Trying again" in ActionLedger.text(it, Outcome.UNCONFIRMED)) == ActionLedger.mayRetry(it, Outcome.UNCONFIRMED) })

    check("one card keeps one receipt", steps(Outcome.STARTED, Outcome.FAILED, Outcome.STARTED, Outcome.DONE).let { it.size == 1 && it[0].outcome == Outcome.DONE })
    check("a late failure does not undo a finished save", steps(Outcome.STARTED, Outcome.DONE, Outcome.FAILED).single().outcome == Outcome.DONE)
    check("a late answer settles an unclear end", steps(Outcome.STARTED, Outcome.UNCONFIRMED, Outcome.DONE).single().outcome == Outcome.DONE)
    check("a refused retry leaves the unclear first try unclear", steps(Outcome.STARTED, Outcome.UNCONFIRMED, Outcome.STARTED, Outcome.FAILED).single().outcome == Outcome.UNCONFIRMED)
    check("a failed first try stays a plain failure", steps(Outcome.STARTED, Outcome.FAILED, Outcome.STARTED, Outcome.FAILED).single().outcome == Outcome.FAILED)
    check("only a finished action can be undone", steps(Outcome.STARTED, Outcome.UNDONE).single().outcome == Outcome.STARTED && steps(Outcome.UNDONE).isEmpty() && steps(Outcome.STARTED, Outcome.DONE, Outcome.UNDONE).single().outcome == Outcome.UNDONE)
    check("an undone action cannot come back", steps(Outcome.STARTED, Outcome.DONE, Outcome.UNDONE, Outcome.DONE).single().outcome == Outcome.UNDONE)
    check("another kind cannot reuse an id", ActionLedger.record(steps(Outcome.STARTED), r(Outcome.DONE, kind = "task")).single().outcome == Outcome.STARTED)
    check("a receipt needs an id", ActionLedger.record(emptyList(), r(Outcome.DONE, id = " ")).isEmpty())
    val many = (1..80).fold(emptyList<Receipt>()) { l, i -> ActionLedger.record(l, r(Outcome.DONE, id = "$i", at = i.toLong())) }
    check("the list keeps the newest 50", many.size == 50 && many.first().id == "31" && many.last().id == "80")
    check("after a restart, saving becomes not confirmed", ActionLedger.afterRestart(steps(Outcome.STARTED)).single().outcome == Outcome.UNCONFIRMED)
    check("a restart leaves finished receipts alone", ActionLedger.afterRestart(many) == many)

    check("saving is not announced", ActionLedger.event(r(Outcome.STARTED)) == null)
    check("each ending has its own event", ActionLedger.event(r(Outcome.DONE)) is ActionEvent.Done && ActionLedger.event(r(Outcome.FAILED)) is ActionEvent.Failed &&
        ActionLedger.event(r(Outcome.UNCONFIRMED)) is ActionEvent.Unconfirmed && ActionLedger.event(r(Outcome.UNDONE)) is ActionEvent.Undone)
    check("events carry no label", Outcome.values().mapNotNull { ActionLedger.event(r(it)) }.none { "Water" in it.toString() })

    if (fails > 0) { println("$fails FAILED"); exitProcess(1) }
    println("ALL PASS")
}
