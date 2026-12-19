import com.familyhub.app.health.inventory.BatchAllocation
import com.familyhub.app.health.inventory.BatchPlan
import com.familyhub.app.health.inventory.MedicineBatch
import com.familyhub.app.health.inventory.MedicineBatches
import java.math.BigDecimal
import java.time.LocalDate

private var checks = 0
private fun check(name: String, ok: Boolean) {
    checks++
    if (!ok) error("FAIL $name")
}
private fun q(text: String) = BigDecimal(text)

fun main() {
    val day = LocalDate.of(2026, 12, 20)
    val batches = listOf(
        MedicineBatch("expired", "mL", q("50"), day.minusDays(1), day.minusMonths(2)),
        MedicineBatch("today", "mL", q("5"), day, day.minusMonths(1)),
        MedicineBatch("soon", "mL", q("10"), day.plusDays(2), day.minusDays(5)),
        MedicineBatch("later", "mL", q("20"), day.plusMonths(4), day.minusDays(2)),
        MedicineBatch("unknown", "mL", q("100"), null, day.minusDays(20)),
        MedicineBatch("tablet", "tablet", q("10"), day.plusYears(1), day),
        MedicineBatch("empty", "mL", BigDecimal.ZERO, day.plusDays(1), day),
    )
    val p = MedicineBatches.plan("take-1", batches, q("25"), "mL", day)
    check("expired stock is reported", p.expiredBatchIds == listOf("expired"))
    check("expired stock is not allocated", p.allocations.none { it.batchId == "expired" })
    check("batch expiring today remains eligible", p.allocations.first() == BatchAllocation("today", q("5")))
    check("earliest expiry is used next", p.allocations[1] == BatchAllocation("soon", q("10")))
    check("later dated batch precedes unknown expiry", p.allocations[2] == BatchAllocation("later", q("10")))
    check("unknown expiry waits", p.allocations.none { it.batchId == "unknown" })
    check("incompatible unit reported", p.incompatibleBatchIds == listOf("tablet"))
    check("empty stock is not reported incompatible", "empty" !in p.incompatibleBatchIds)
    check("expiring soon includes today and soon", p.expiringSoonBatchIds == listOf("soon", "today"))
    check("allocation is exact", p.allocated == q("25") && p.shortBy == BigDecimal.ZERO && p.fullyCovered)

    val appliedResult = MedicineBatches.replay(batches, emptyMap(), p)!!
    val applied = appliedResult.batches
    check("today batch exhausted", applied.single { it.id == "today" }.remaining == BigDecimal.ZERO)
    check("soon batch exhausted", applied.single { it.id == "soon" }.remaining == BigDecimal.ZERO)
    check("later batch reduced exactly", applied.single { it.id == "later" }.remaining == q("10"))
    check("expired batch remains unchanged", applied.single { it.id == "expired" }.remaining == q("50"))
    check("application conserves other batches", applied.single { it.id == "unknown" }.remaining == q("100"))

    val shortage = MedicineBatches.plan("take-2", batches.filter { it.id != "unknown" }, q("100"), "mL", day)
    check("shortage allocates all eligible stock", shortage.allocated == q("35"))
    check("shortage is exact", shortage.shortBy == q("65") && !shortage.fullyCovered)
    check("shortage plan still applies", MedicineBatches.replay(batches.filter { it.id != "unknown" }, emptyMap(), shortage) != null)

    val converted = MedicineBatches.plan("take-3",
        listOf(MedicineBatch("litre", "L", q("0.1"), day.plusDays(10))),
        q("25"), "mL", day,
    )
    check("compatible volume converts exactly", converted.allocated == q("25") && converted.shortBy == BigDecimal.ZERO)
    check("stored allocation uses plan unit", converted.allocations == listOf(BatchAllocation("litre", q("25"))))
    check("apply converts back to batch unit", MedicineBatches.replay(listOf(MedicineBatch("litre", "L", q("0.1"), day.plusDays(10))), emptyMap(), converted)!!.batches.single().remaining == q("0.075"))

    val reversedInput = MedicineBatches.plan("take-1", batches.reversed(), q("25"), "mL", day)
    check("selection is independent of input order", reversedInput == p)
    check("same input is deterministic", MedicineBatches.plan("take-1", batches, q("25"), "mL", day) == p)
    check("decimal scale does not change the plan", MedicineBatches.plan("take-1", batches, q("25.000"), "mL", day) == p)
    check("zero-day warning only marks today", MedicineBatches.plan("take-4", batches, q("1"), "mL", day, 0).expiringSoonBatchIds == listOf("today"))

    val duplicate = MedicineBatches.replay(applied, appliedResult.processedPlans, p)!!
    check("same take id replays once", duplicate.duplicate && duplicate.batches == applied)
    check("processed take payload is retained", duplicate.processedPlans == mapOf("take-1" to p.payload()))
    val replayLater = MedicineBatches.replay(batches, emptyMap(), p)!!
    check("replay uses original allocation date", replayLater.batches == applied)

    fun conflict(changed: BatchPlan) = MedicineBatches.replay(applied, appliedResult.processedPlans, changed)?.conflict == true
    check("same ID with changed date conflicts", conflict(p.copy(onDate = day.plusDays(1))))
    check("same ID with changed unit conflicts", conflict(p.copy(unit = "L")))
    check("same ID with changed quantity conflicts", conflict(p.copy(requested = q("26"), allocated = q("25"), shortBy = q("1"))))
    val changedAllocation = p.copy(allocations = listOf(BatchAllocation("later", q("25"))))
    check("same ID with changed batch conflicts", conflict(changedAllocation))

    val missing = BatchPlan("take-5", day, "mL", q("26"), p.allocations + BatchAllocation("missing", q("1")), q("26"), BigDecimal.ZERO, emptyList(), emptyList(), emptyList())
    check("missing batch fails closed", MedicineBatches.replay(batches, emptyMap(), missing) == null)
    val overdraw = BatchPlan("take-6", day, "mL", q("30"), listOf(BatchAllocation("today", q("30"))), q("30"), BigDecimal.ZERO, emptyList(), emptyList(), emptyList())
    check("stored overdraw fails closed", MedicineBatches.replay(batches, emptyMap(), overdraw) == null)
    val changedUnit = batches.map { if (it.id == "today") it.copy(unit = "tablet") else it }
    check("changed incompatible batch fails closed", MedicineBatches.replay(changedUnit, emptyMap(), p) == null)
    val expiredAfterPlan = batches.map { if (it.id == "today") it.copy(expiresOn = day.minusDays(1)) else it }
    check("batch that was expired on original date fails closed", MedicineBatches.replay(expiredAfterPlan, emptyMap(), p) == null)
    check("result keeps stable input ordering", applied.map { it.id } == batches.map { it.id })

    println("ALL PASSED ($checks checks)")
}
