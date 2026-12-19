package com.familyhub.app.health.inventory

import java.math.BigDecimal
import java.time.LocalDate

/**
 * Pure allocation model for medicine stock batches. It never recommends whether a medicine
 * should be taken; it only allocates an amount already entered by the person.
 *
 * Allocation is deterministic and uses the first-expiry-first-out rule. A batch expiring on
 * [onDate] remains eligible for that date, an already-expired batch is never selected, and an
 * unknown expiry is selected only after every eligible dated batch. Incompatible units are
 * reported instead of guessed. The returned per-batch allocation is intended to be stored with
 * the existing take event so replay and undo use exactly the same stock, not a fresh selection.
 */
data class MedicineBatch(
    val id: String,
    val unit: String,
    val remaining: BigDecimal,
    val expiresOn: LocalDate? = null,
    val receivedOn: LocalDate? = null,
) {
    init {
        require(Ids.ID.matches(id)) { "batch id" }
        require(unit.isNotBlank()) { "batch unit" }
        require(remaining.signum() >= 0) { "batch remaining" }
    }
}

data class BatchAllocation(val batchId: String, val quantity: BigDecimal)

data class BatchPlan(
    val takeId: String,
    val onDate: LocalDate,
    val unit: String,
    val requested: BigDecimal,
    val allocations: List<BatchAllocation>,
    val allocated: BigDecimal,
    val shortBy: BigDecimal,
    val expiredBatchIds: List<String>,
    val incompatibleBatchIds: List<String>,
    val expiringSoonBatchIds: List<String>,
) {
    init {
        require(Ids.ID.matches(takeId))
        require(unit.isNotBlank())
        require(requested.signum() > 0)
        require(allocated.signum() >= 0 && shortBy.signum() >= 0)
        require(allocations.all { it.quantity.signum() > 0 })
        require(allocations.map { it.batchId }.distinct().size == allocations.size)
        require(allocations.fold(BigDecimal.ZERO) { total, it -> total + it.quantity }.compareTo(allocated) == 0)
        require((allocated + shortBy).compareTo(requested) == 0)
    }

    val fullyCovered: Boolean get() = shortBy.signum() == 0

    /** Canonical event payload: used to distinguish an exact retry from an ID collision. */
    fun payload(): String = listOf(
        "take=$takeId",
        "date=$onDate",
        "unit=${unit.trim().lowercase()}",
        "requested=${Qty.text(requested)}",
        "alloc=" + allocations.sortedBy { it.batchId }
            .joinToString(",") { "${it.batchId}:${Qty.text(it.quantity)}" },
    ).joinToString("|")
}

data class BatchApplyResult(
    val batches: List<MedicineBatch>,
    val processedPlans: Map<String, String>,
    val duplicate: Boolean,
    val conflict: Boolean = false,
)

object MedicineBatches {
    private fun exact(value: BigDecimal): BigDecimal = value.stripTrailingZeros().let {
        if (it.signum() == 0) BigDecimal.ZERO else it
    }

    private val BATCH_ORDER = compareBy<MedicineBatch>(
        { it.expiresOn == null },
        { it.expiresOn ?: LocalDate.MAX },
        { it.receivedOn == null },
        { it.receivedOn ?: LocalDate.MAX },
        { it.id },
    )

    /**
     * Selects stock for [requested] in [unit]. A negative warning window is invalid; zero means
     * only batches expiring today are marked as expiring soon. Quantities are exact BigDecimal.
     */
    fun plan(
        takeId: String,
        batches: Collection<MedicineBatch>,
        requested: BigDecimal,
        unit: String,
        onDate: LocalDate,
        expiringSoonDays: Long = 30,
    ): BatchPlan {
        require(requested.signum() > 0) { "requested quantity" }
        require(Ids.ID.matches(takeId)) { "take id" }
        require(unit.isNotBlank()) { "requested unit" }
        require(expiringSoonDays >= 0) { "expiry warning days" }
        require(batches.map { it.id }.distinct().size == batches.size) { "duplicate batch id" }

        val expired = batches.filter { it.remaining.signum() > 0 && it.expiresOn?.isBefore(onDate) == true }
            .map { it.id }.sorted()
        val incompatible = batches.filter { it.remaining.signum() > 0 && !Units.compatible(it.unit, unit) }
            .map { it.id }.sorted()
        val warningEnd = onDate.plusDays(expiringSoonDays)
        val soon = batches.filter {
            it.remaining.signum() > 0 && it.expiresOn != null && !it.expiresOn.isBefore(onDate) && !it.expiresOn.isAfter(warningEnd)
        }.map { it.id }.sorted()

        val exactRequested = exact(requested)
        var left = exactRequested
        val allocations = ArrayList<BatchAllocation>()
        batches.asSequence()
            .filter { it.remaining.signum() > 0 }
            .filter { it.expiresOn?.isBefore(onDate) != true }
            .filter { Units.compatible(it.unit, unit) }
            .sortedWith(BATCH_ORDER)
            .forEach { batch ->
                if (left.signum() == 0) return@forEach
                val available = Units.convert(batch.remaining, batch.unit, unit)!!
                val used = minOf(left, available)
                if (used.signum() > 0) {
                    allocations += BatchAllocation(batch.id, exact(used))
                    left = exact(left - used)
                }
            }
        val allocated = exact(exactRequested - left)
        return BatchPlan(takeId, onDate, unit.trim(), exactRequested, allocations, allocated, exact(left), expired, incompatible, soon)
    }

    /**
     * Replays a previously stored take allocation. The original allocation date is part of the
     * payload, so replay months later does not reinterpret whether the stock was expired then.
     * [processedPlans] must be stored/replayed atomically with the existing medicine ledger;
     * this helper is not a direct database read-modify-write API.
     */
    fun replay(batches: Collection<MedicineBatch>, processedPlans: Map<String, String>, plan: BatchPlan): BatchApplyResult? {
        val seen = processedPlans[plan.takeId]
        if (seen != null) return if (seen == plan.payload()) {
            BatchApplyResult(batches.toList(), processedPlans, duplicate = true)
        } else {
            BatchApplyResult(batches.toList(), processedPlans, duplicate = false, conflict = true)
        }
        val byId = batches.associateBy { it.id }
        if (byId.size != batches.size) return null
        val used = plan.allocations.associateBy { it.batchId }
        if (used.size != plan.allocations.size) return null
        if (used.keys.any { it !in byId }) return null
        val result = ArrayList<MedicineBatch>(batches.size)
        for (batch in batches) {
            val allocation = used[batch.id]
            if (allocation == null) {
                result += batch
                continue
            }
            if (batch.expiresOn?.isBefore(plan.onDate) == true) return null
            val inBatchUnit = Units.convert(allocation.quantity, plan.unit, batch.unit) ?: return null
            if (inBatchUnit.signum() <= 0 || inBatchUnit > batch.remaining) return null
            result += batch.copy(remaining = batch.remaining - inBatchUnit)
        }
        return BatchApplyResult(result, processedPlans + (plan.takeId to plan.payload()), duplicate = false)
    }
}
