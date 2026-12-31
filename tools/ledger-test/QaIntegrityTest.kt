import com.familyhub.app.money.Ledger
import com.familyhub.app.money.MerchantRecategorize as MR
import com.familyhub.app.money.Reconciliation
import com.familyhub.app.money.Recategorize
import java.util.Calendar

// QA-owned adversarial acceptance tests (synthetic data only) for #264 merchant recategorisation and reconciliation.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun day(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0, 0) }.timeInMillis
fun t(id: String, cat: String?, amt: Double, conf: Boolean? = null, priv: Boolean = false, title: String = "Meghana Foods", type: String = "EXPENSE", d: Long = day(2026, 12, 1)) =
    buildMap<String, Any?> {
        put("id", id); put("type", type); put("title", title); put("amountInr", amt); put("dateMillis", d)
        if (cat != null) put("category", cat); if (conf != null) put("categoryConfirmed", conf); if (priv) put("_private", true)
    }

fun main() {
    val orig = t("o", "Other", 217.36)
    val all = listOf(orig, t("a", "Other", 105.0), t("b", "Dining", 50.0, conf = true), t("c", "Groceries", 90.0, conf = true),
        t("d", null, 20.0), t("e", "Other", 7.0, type = "INCOME"), t("f", "Other", 5.0, title = "Zomato"),
        t("g", "Other", 9.0, priv = true), t("g", "Other", 9.5))
    val rows = MR.rows(orig, all, "Dining")
    val byId = rows.groupBy { it.id }
    check("source excluded; income and other merchants excluded", rows.none { it.id == "o" || it.id == "e" || it.id == "f" }, rows.map { it.id })
    check("already-correct row flagged and never selected", byId["b"]!![0].alreadyCorrect && byId["b"]!![0].key !in MR.defaultSelection(rows, MR.Mode.ALL_ELIGIBLE))
    check("manual exception in another category protected by default", byId["c"]!![0].manual && byId["c"]!![0].key !in MR.defaultSelection(rows, MR.Mode.ALL_ELIGIBLE))
    check("untouched Other is selected in ALL_ELIGIBLE", byId["a"]!![0].key in MR.defaultSelection(rows, MR.Mode.ALL_ELIGIBLE))
    check("UNCATEGORISED mode selects only uncategorised", MR.defaultSelection(rows, MR.Mode.UNCATEGORISED).all { k -> rows.first { it.key == k }.uncategorised })
    check("same id in Personal and Family stays two distinct rows", (byId["g"]?.size ?: 0) == 2 && byId["g"]!![0].key != byId["g"]!![1].key, byId["g"]?.map { it.key })
    val sel = MR.defaultSelection(rows, MR.Mode.ALL_ELIGIBLE) + rows.first { it.id == "c" }.key
    val plan = MR.plan(orig, false, rows, sel, "Dining", now = 5L)
    check("hand-selecting a protected exception writes it", plan.changes.any { it.rec["id"] == "c" })
    check("plan writes only category fields (category, subcategory, confirmed, updatedAt)", plan.changes.all { c -> c.fields.keys.all { it in setOf("category", "subcategory", "categoryConfirmed", "updatedAt") } }, plan.changes.map { it.fields.keys })
    check("each change carries Undo values", plan.changes.all { it.undo.isNotEmpty() })
    val personal = plan.changes.single { it.rec["id"] == "g" && Ledger.isPersonal(it.rec) }
    val written = personal.rec + personal.fields
    val family = written - "_private"
    fun restore(vararg records: Map<String, Any?>) = Recategorize.safeUndo(listOf(personal), records.toList(), 9L)
    check("Server review accepts an unchanged row independent of field order",
        Recategorize.matchesReview(written, written.entries.reversed().associate { it.toPair() }))
    check("Server review rejects absent or differently scoped records",
        !Recategorize.matchesReview(written, null) && !Recategorize.matchesReview(written, family))
    check("Server review rejects unstamped edits and changed versions", listOf(
        "category" to "Travel", "subcategory" to "Cafe", "amountInr" to 71.0,
        "categoryConfirmed" to false, "updatedAt" to 6L, "isDeleted" to true
    ).none { Recategorize.matchesReview(written, written + it) })
    val future = orig + ("updatedAt" to 50L)
    check("Category write advances a future revision despite clock skew",
        Recategorize.forIds(listOf(future), setOf("o"), "Dining", 3L).changes.single().fields["updatedAt"] == 51L)
    val twins = listOf(family, written)
    val mine = Ledger.instrumentRouteKey(written)
    val shared = Ledger.instrumentRouteKey(family)
    check("Manual category selection keeps only the personal row",
        Recategorize.forRoutes(twins, setOf(mine), "Travel").changes.single().rec == written)
    check("Select all includes both scopes with the same ID",
        Recategorize.forRoutes(twins, setOf(mine, shared), "Travel").count == 2)
    check("A missing personal selection never falls through to family",
        Recategorize.forRoutes(listOf(family), setOf(mine), "Travel").skipped == 1)
    check("Ambiguous selections are skipped",
        Recategorize.forRoutes(twins + written, setOf(mine), "Travel").skipped == 1)
    val reviewedRows = Recategorize.forRoutes(twins, setOf(mine, shared), "Travel").changes +
        List(50) { personal.copy(rec = written + ("id" to "extra$it")) }
    val progress = Recategorize.CheckedProgress(reviewedRows)
    var attempts = 0
    val interrupted = runCatching {
        progress.applyBatches {
            if (++attempts == 2) error("offline")
            setOf(mine)
        }
    }
    check("Interruption stops further writes and preserves the unconfirmed tail",
        interrupted.isFailure && attempts == 2 && progress.pending == reviewedRows.drop(25))
    check("Only confirmed scoped rows enter Undo and conflicts stay out of retry",
        progress.committed.single().rec == written && progress.skipped == 24)
    val retryProgress = Recategorize.CheckedProgress(progress.pending)
    retryProgress.applyBatches { batch -> batch.map { Ledger.instrumentRouteKey(it.rec) }.toSet() }
    check("Reconnect commits only remaining rows across batch boundaries",
        retryProgress.committed == reviewedRows.drop(25) && retryProgress.pending.isEmpty() && retryProgress.skipped == 0)
    val restored = restore(written, family).single()
    check("Undo restores the exact previous fields with a fresh timestamp", restored.first == written &&
        restored.second == personal.undo + ("updatedAt" to 9L))
    check("Undo rejects missing, wrong scope and ambiguous records", restore().isEmpty() &&
        restore(family).isEmpty() && restore(written, written).isEmpty())
    check("Undo skips later edits, deletions and transfers", listOf(
        "category" to "Travel", "subcategory" to "Tea", "categoryConfirmed" to false,
        "updatedAt" to 6L, "isDeleted" to true, "type" to "TRANSFER"
    ).all { restore(written + it).isEmpty() })
    check("Undo cannot be replayed", restore(written + restored.second).isEmpty())
    val tot = MR.totals(rows, sel)
    check("selected total is exact paise and skips already-correct", tot.paise == rows.filter { it.key in sel && !it.alreadyCorrect }.sumOf { Ledger.paiseOf(it.rec) }, tot)
    val big = (1..1203).map { t("x$it", "Other", it + 0.07) }
    val bigRows = MR.rows(big[0], big, "Dining"); val bigPlan = MR.plan(big[0], false, bigRows, MR.defaultSelection(bigRows, MR.Mode.ALL_ELIGIBLE), "Dining")
    val batches = MR.batches(bigPlan)
    check("1203 matches: every batch within the 450-write limit and none lost", batches.all { it.size <= 450 } && batches.sumOf { it.size } == 1203, batches.map { it.size })
    check("batch size is clamped", MR.batches(bigPlan, 99999).all { it.size <= 450 } && MR.batches(bigPlan, 0).all { it.size == 1 })
    val half = batches.first().map { it.rec["id"] }.toSet()
    val fresh = big.map { r -> if (r["id"] in half) r + mapOf("category" to "Dining", "categoryConfirmed" to true) else r }
    val rest = MR.remaining(bigPlan, fresh, "Dining")
    check("Retry after partial failure writes only what is left (nothing twice)", rest.size == 1203 - half.size && rest.none { it.rec["id"] in half }, rest.size)
    val deleted = fresh.map { if (it["id"] == "x700") it + ("isDeleted" to true) else it }
    check("Retry skips tombstones", MR.remaining(bigPlan, deleted, "Dining").none { it.rec["id"] == "x700" })
    val newer = fresh.map { if (it["id"] == "x700") it + mapOf("category" to "Travel", "categoryConfirmed" to true) else it }
    val safeRetry = MR.remaining(bigPlan, newer, "Dining")
    check("Retry preserves a newer manual choice and still writes unchanged rows",
        safeRetry == rest.filterNot { it.rec["id"] == "x700" } && safeRetry.size == rest.size - 1)
    val moved = fresh.map { if (it["id"] == "x700") it + ("_private" to true) else it }
    check("Retry never follows a transaction into another scope", MR.remaining(bigPlan, moved, "Dining").none { it.rec["id"] == "x700" })
    check("Retry skips an entry deleted meanwhile", MR.remaining(bigPlan, fresh.filter { it["id"] != "x700" }, "Dining").none { it.rec["id"] == "x700" })
    check("transfers and card repayments are not eligible", !MR.eligible(t("t1", "Other", 1.0, type = "TRANSFER")) && !MR.eligible(t("t2", "Other", 1.0, type = "CARD_PAYMENT")))
    check("blank merchant is not eligible", !MR.eligible(t("t3", "Other", 1.0, title = "   ")))
    check("case/whitespace variant of the target counts as already correct", MR.rows(orig, listOf(orig, t("v", "dining ", 1.0, conf = true)), "Dining").first().alreadyCorrect)

    // Real-life empty-merchant case shown in the Orbgen Tech screenshot.
    val solo = t("solo", "Other", 249.0, title = "Orbgen Tech")
    val soloRows = MR.rows(solo, listOf(solo), "Entertainment")
    val soloPlan = MR.plan(solo, false, soloRows, emptySet(), "Entertainment", now = 7L)
    check("no other merchant payments produces no bulk choices", soloRows.isEmpty())
    check("no-other-payments case changes only the current payment", soloPlan.count == 1 &&
        soloPlan.changes.single().rec["id"] == "solo" &&
        soloPlan.changes.single().fields["category"] == "Entertainment", soloPlan)
    check("empty merchant review cannot accidentally select unrelated transactions",
        MR.rows(solo, listOf(solo, t("other", "Other", 50.0, title = "Different Shop")), "Entertainment").isEmpty())

    // Reconciliation
    val open = day(2026, 11, 1); val rep = day(2026, 12, 10)
    val acct = mapOf<String, Any?>("id" to "a1", "type" to "account", "title" to "Synthetic Savings", "openingBalance" to 10000.0, "openingDateMillis" to open)
    val tx = listOf(
        mapOf<String, Any?>("id" to "i1", "type" to "INCOME", "title" to "Pay", "amountInr" to 5000.10, "dateMillis" to day(2026, 11, 5), "accountId" to "a1"),
        mapOf<String, Any?>("id" to "e1", "type" to "EXPENSE", "title" to "Shop", "amountInr" to 1234.56, "dateMillis" to day(2026, 11, 20), "accountId" to "a1"))
    val r = Reconciliation.account(acct, tx, emptyList(), 13765.54, rep)
    check("exact paise: 10000+5000.10-1234.56 reconciles to zero", r.matches && r.calculatedPaise == 1376554L, r)
    val off = Reconciliation.account(acct, tx, emptyList(), 13800.00, rep)
    check("difference reported in exact paise", off.differencePaise == 3446L, off.differencePaise)
    check("matching report offers no adjustment", Reconciliation.adjustmentPreview(acct, r, rep + 1000) == null)
    val p1 = Reconciliation.adjustmentPreview(acct, off, rep + 1000); val p2 = Reconciliation.adjustmentPreview(acct, off, rep + 99_000_000)
    check("adjustment preview shows before/after and amount", p1 != null && p1.amountPaise == 3446L && p1.beforePaise == 1376554L && p1.afterPaise == 1380000L, p1)
    check("repeated submission has the same document id (no duplicate adjustment)", p1?.documentId == p2?.documentId && p1?.documentId != null)
    val pend = tx + mapOf<String, Any?>("id" to "p1", "type" to "EXPENSE", "title" to "Pending", "amountInr" to 999.0, "dateMillis" to day(2026, 12, 2), "accountId" to "a1", "status" to "PENDING")
    check("pending/failed entries excluded from calculated balance", Reconciliation.account(acct, pend, emptyList(), 13765.54, rep).matches)
    val dup = tx + tx[1].plus("id" to "e1dup")
    check("same amount same day is flagged as a possible duplicate", Reconciliation.account(acct, dup, emptyList(), 13765.54, rep).causes.any { it.kind == "duplicates" })
    check("unlinked spending is detected, cash/FASTag/transfers are not", Reconciliation.unlinked(t("u", "Other", 1.0)) && !Reconciliation.unlinked(t("u2", "Other", 1.0, type = "TRANSFER")) &&
        !Reconciliation.unlinked(t("u3", "Other", 1.0).plus("paymentMethod" to "FASTag")) && !Reconciliation.unlinked(t("u4", "Other", 1.0).plus("paymentMethod" to "Cash")))
    val rejected = runCatching { Reconciliation.adjustmentPreview(acct, off.copy(reportedAt = day(2026, 10, 1)), rep) }
    check("adjustment dated before the opening date is rejected", rejected.isFailure || rejected.getOrNull() == null)

    // Category-rule management (#265): disabled rules, coverage, dependents after rename/merge/delete
    val R = com.familyhub.app.money.MerchantRules
    val rule = R.ruleData("Swiggy", "Dining", 1L) + ("id" to "mrule_swiggy")
    val inst = R.ruleData("Swiggy Instamart", "Groceries", 2L) + ("id" to "mrule_swiggy_instamart")
    val offRule = R.ruleData("Zomato", "Dining", 3L) + ("id" to "mrule_zomato") + ("disabled" to true)
    val gone = R.ruleData("Old", "Dining", 4L) + ("id" to "mrule_old") + ("isDeleted" to true)
    val rules = listOf(rule, inst, offRule, gone)
    check("turned-off rules are kept in the list but categorise nothing", R.all(rules).size == 3 && R.active(rules).size == 2 && R.categoryFor("Zomato", rules) == null, R.categoryFor("Zomato", rules))
    check("deleted rules are neither listed nor used", R.all(rules).none { it["id"] == "mrule_old" } && R.categoryFor("Old", rules) == null)
    check("most specific rule wins (Swiggy Instamart over Swiggy)", R.categoryFor("Swiggy Instamart Bangalore", rules) == "Groceries" && R.categoryFor("Swiggy", rules) == "Dining")
    val txs = listOf(t("s1", "Other", 1.0, title = "Swiggy"), t("s2", "Other", 1.0, title = "Swiggy Instamart Bangalore"), t("s3", "Other", 1.0, title = "Swiggy Instamart").plus("isDeleted" to true), t("s4", "Other", 1.0, title = "Zomato"))
    check("Reapply scope: Instamart rule covers Instamart entries only, not plain Swiggy; deleted excluded", R.covered(inst, txs).map { it["id"] } == listOf("s2"), R.covered(inst, txs).map { it["id"] })
    check("Swiggy rule covers every Swiggy-named live entry", R.covered(rule, txs).map { it["id"] }.toSet() == setOf("s1", "s2"), R.covered(rule, txs).map { it["id"] })
    val cats = listOf(mapOf<String, Any?>("id" to "c1", "type" to "category", "title" to "Cafe", "parent" to "Dining"), mapOf<String, Any?>("id" to "c2", "type" to "category", "title" to "Dining"))
    val items = rules + cats
    val ren = Recategorize.dependents(items, "Dining", "Eating out", 9L)
    check("rename: live rules and subcategories follow; disabled rule too, deleted rule untouched", ren.map { it.first["id"] }.toSet() == setOf("mrule_swiggy", "mrule_zomato", "c1"), ren.map { it.first["id"] })
    check("rename writes only category/parent and updatedAt", ren.all { (_, f) -> f.keys.all { it in setOf("category", "parent", "updatedAt") } })
    val del = Recategorize.dependents(items, "Dining", null, 9L)
    check("delete without replacement turns rules off (kept) and promotes subcategories", del.filter { it.first["type"] == R.TYPE }.all { it.second["disabled"] == true && "category" !in it.second } && del.first { it.first["id"] == "c1" }.second["parent"] == "None")
    check("renaming to the same name changes nothing", Recategorize.dependents(items, "Dining", " Dining ").isEmpty() && Recategorize.dependents(items, "  ", "X").isEmpty())
    val selfMerge = Recategorize.dependents(items, "Dining", "Cafe", 9L)
    check("merging into one's own subcategory never nests it inside itself", selfMerge.none { it.first["id"] == "c1" })
    val ruleAfter = rule + ren.first { it.first["id"] == "mrule_swiggy" }.second
    check("after a rename, new imports use the new category name", R.categoryFor("Swiggy", listOf(ruleAfter)) == "Eating out")
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures")
    if (failures != 0) kotlin.system.exitProcess(1)
}
