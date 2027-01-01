package com.familyhub.app.ui.ai

import android.content.Context
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.ui.graphics.vector.ImageVector
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.StepTracker
import com.familyhub.app.money.TxnParser
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.atTime
import com.familyhub.app.ui.common.dayKey
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.common.parseTimes
import com.familyhub.app.ui.modules.DAY_MS
import com.familyhub.app.ui.modules.PAYMENT_METHODS
import com.familyhub.app.ui.modules.financeCategories
import com.familyhub.app.ui.modules.localNoon
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.num
import com.familyhub.app.ui.modules.startOfDay
import com.familyhub.app.ui.modules.str
import com.familyhub.app.ui.money.inr
import com.google.firebase.firestore.FieldValue
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/** Something the assistant offers to add; added only when the user taps Add (or Add all). */
data class AiAction(
    val kind: String,
    val title: String,
    val dateMillis: Long? = null,
    val time: String = "",
    val amount: Double? = null,
    val category: String = "",
    val method: String = "",
    val account: String = "",
    val payee: String = "",
    val member: String = "",
    val repeat: String = "",
    val private: Boolean = false,
    val flow: String = "",
    val symptoms: List<String> = emptyList(),
    val value: String = "",
    val vitalKind: String = "",
    val minutes: Int? = null,
    val count: Int? = null,
    /** For "open": the app or site (see SmartLinks.SERVICES) and its details. */
    val service: String = "",
    val query: String = "",
    val place: String = "",
    val origin: String = "",
    val phone: String = "",
    val upi: String = "",
    val dateText: String = "",
    /** Understood on the phone and never sent to the AI (health). */
    val local: Boolean = false,
    /** For tidy-up actions made on the phone: the records they change and where those live. */
    val collection: String = "",
    val refs: List<Rec> = emptyList(),
    var state: String = "new", // new, added, dismissed, failed, undone
    var error: String = "",
    /** The (last) new record this action created, for Undo. */
    var created: com.familyhub.app.data.remote.RecordRepository.Created? = null,
    /** For a category change: the change-log entry, used for Undo. */
    var undoAt: Long? = null,
    /** Fixed for this card: every attempt to save it (first try, Retry) writes the same record id, so no second copy. */
    val attemptId: String = java.util.UUID.randomUUID().toString().replace("-", ""),
    val contactOffer: com.familyhub.app.data.remote.ContactOffer? = null
) {
    /** The record id this card saves under. */
    fun recordId(): String = AiRecordId.forAttempt(attemptId)

    // Failed/cancelled cards may retry in this session, but never rebuild the original
    // expense with a new date, account or scope. Unexecuted cards expire on restart.
    internal data class ExpenseDraft(val uid: String, val familyId: String, val personal: Boolean, val data: Rec)
    internal var expenseDraft: ExpenseDraft? = null
    internal val expenseLock = Mutex()
}

internal fun AiAction.isExpenseCreation() = kind in setOf("expense", "income", "bill")

private val DONE_CLAIM = Regex(
    "\\b(i've|i have|i'?ve now|has been|have been|is now|are now|done|booked|added|applied|logged|saved|set up|searched|ordered|sent)\\b",
    RegexOption.IGNORE_CASE
)

private fun offerText(acts: List<AiAction>): String {
    val add = acts.any { it.kind != "open" }
    val open = acts.any { it.kind == "open" }
    return when {
        add && open -> "Tap Add to save, or Open to continue in the app:"
        open -> "Tap Open to continue in the app; you confirm there:"
        else -> "Here's what I can add. Tap Add to save:"
    }
}

private val AI_KINDS = setOf("shopping", "task", "event", "reminder", "expense", "income", "bill", "note", "open", FinanceActions.KIND)

fun parseAiDate(s: String): Long? {
    if (s.isBlank()) return null
    return try {
        val f = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
        f.parse(s.trim())?.time?.let { localNoon(it) }
    } catch (e: Exception) {
        null
    }
}

private fun JSONObject.text(vararg keys: String): String =
    keys.asSequence().map { optString(it).trim() }.firstOrNull { it.isNotEmpty() && it != "null" }.orEmpty()

fun parseAiReply(text: String): ChatMsg {
    val raw = text.trim().removePrefix("```json").removePrefix("```").removeSuffix("```").trim()
    return try {
        val o = JSONObject(raw)
        val acts = ArrayList<AiAction>()
        val arr = o.optJSONArray("actions") ?: JSONArray()
        for (i in 0 until arr.length()) {
            val a = arr.optJSONObject(i) ?: continue
            val kind = a.optString("kind").lowercase(Locale.ROOT).trim()
            val service = a.text("service", "app").lowercase(Locale.ROOT)
            if (kind == "open" && service !in SmartLinks.SERVICES) continue
            val title = a.text("title", "query", "payee", "category").ifBlank { if (kind == "open") SmartLinks.label(service) else "" }
            if (title.isBlank() || kind !in AI_KINDS) continue
            val vis = a.text("visibility").lowercase(Locale.ROOT)
            acts.add(
                AiAction(
                    kind = kind,
                    title = title.take(120),
                    dateMillis = parseAiDate(a.optString("date")),
                    time = a.optString("time").trim().take(5).takeIf { it != "null" }.orEmpty(),
                    amount = a.optDouble("amount").takeIf { !it.isNaN() && it > 0 },
                    category = a.text("category"),
                    method = a.text("method", "payment_method", "paymentMethod"),
                    account = a.text("account", "bank", "card"),
                    payee = if (kind == "open") a.text("payee") else a.text("payee", "to", "from"),
                    member = a.text("member", "for", "assignee"),
                    repeat = a.text("repeat"),
                    private = a.optBoolean("private", false) || vis == "private" || vis == "only me",
                    service = service,
                    query = a.text("query", "message", "keywords", "transaction"),
                    place = a.text("to", "destination", "place", "location"),
                    origin = a.text("from_place", "origin", "pickup"),
                    phone = a.text("phone"),
                    upi = a.text("upi", "vpa"),
                    dateText = a.text("date")
                )
            )
        }
        var reply = o.optString("reply").trim()
        // The actions are only offers, so a short reply claiming they are done is replaced.
        if (acts.isNotEmpty() && reply.length < 200 && DONE_CLAIM.containsMatchIn(reply)) reply = ""
        ChatMsg(false, reply.ifBlank { if (acts.isEmpty()) raw else offerText(acts) }, acts.take(15))
    } catch (e: Exception) {
        ChatMsg(false, raw)
    }
}

/** Maps what the person said ("travel", "petrol", "swiggy") to one of the Finance categories. */
fun normalizeCategory(raw: String, title: String = "", custom: List<String> = emptyList()): String {
    val r = raw.trim()
    // D01: the family's own categories (for example "Saloon") are matched first, exactly as named.
    custom.firstOrNull { it.equals(r, ignoreCase = true) }?.let { return it }
    financeCategories.firstOrNull { it.equals(r, ignoreCase = true) }?.let { return it }
    val x = "$r $title".lowercase(Locale.ROOT)
    val map = listOf(
        "Travel" to listOf("travel", "trip", "flight", "hotel", "holiday", "tour"),
        "Transport" to listOf("cab", "taxi", "auto", "uber", "ola", "rapido", "bus", "metro", "train", "parking", "toll"),
        "Fuel" to listOf("petrol", "diesel", "fuel", "cng"),
        "Dining" to listOf("food", "lunch", "dinner", "breakfast", "restaurant", "cafe", "tea", "coffee", "swiggy", "zomato", "snack"),
        "Groceries" to listOf("grocery", "groceries", "vegetable", "fruit", "milk", "ration", "kirana"),
        "Health" to listOf("medicine", "doctor", "hospital", "pharmacy", "clinic", "test", "lab"),
        "Utilities" to listOf("electricity", "recharge", "mobile", "internet", "wifi", "broadband", "gas", "water bill", "dth"),
        "Education" to listOf("school", "fees", "tuition", "books", "course", "college"),
        "Entertainment" to listOf("movie", "netflix", "concert", "game", "outing"),
        "Shopping" to listOf("clothes", "shopping", "amazon", "flipkart", "shoes", "gift"),
        "Rent" to listOf("rent"),
        "EMI" to listOf("emi", "loan"),
        "Insurance" to listOf("insurance", "premium", "policy"),
        "Salary" to listOf("salary")
    )
    map.firstOrNull { (_, words) -> words.any { it in x } }?.let { return it.first }
    return TxnParser.guessCategory(x) ?: "Other"
}

fun normalizeMethod(raw: String, account: String): String {
    val x = "$raw $account".lowercase(Locale.ROOT)
    return when {
        Regex("upi|gpay|google pay|phonepe|paytm upi|bhim").containsMatchIn(x) -> "UPI"
        "credit" in x || Regex("\\bcc\\b").containsMatchIn(x) -> "Credit card"
        "debit" in x || "atm" in x -> "Debit card"
        "cash" in x -> "Cash"
        Regex("net ?banking|neft|imps|rtgs|bank transfer").containsMatchIn(x) -> "Net banking"
        "wallet" in x -> "Wallet"
        raw.isNotBlank() -> PAYMENT_METHODS.firstOrNull { it.equals(raw, true) } ?: "Other"
        else -> ""
    }
}

fun actionLabel(a: AiAction): String {
    val what = when (a.kind) {
        "shopping" -> "Shopping"
        "task" -> "Task"
        "event" -> "Calendar"
        "reminder" -> "Reminder"
        "expense" -> "Expense"
        "income" -> "Income"
        "bill" -> "Bill"
        "period" -> "Period started"
        "period_end" -> "Period ended"
        "period_log" -> "Period symptoms"
        "vital" -> a.vitalKind
        "water" -> "Water"
        "workout" -> "Workout"
        "medicine_taken" -> "Medicine taken"
        "open" -> "Open " + SmartLinks.label(a.service)
        "delete_dups" -> "Duplicate"
        "merge_refund" -> "Merge refund"
        "not_expense" -> "Not an expense"
        "task_done" -> "Mark done"
        "remove_reminders" -> "Remove reminders"
        "archive_reminders" -> "Archive reminders"
        "done_reminders" -> "Mark reminders done"
        "emergency" -> "Emergency contact ${a.count ?: 1}"
        "category" -> if (a.value.isNotBlank()) "New subcategory in ${a.value}" else "New money category"
        "budget" -> "Family monthly budget"
        "theme" -> "Appearance"
        "palette" -> "Theme"
        FinanceActions.KIND -> "Change category"
        else -> "Note"
    }
    if (a.kind == FinanceActions.KIND) {
        // The real entry from Finance, and what will change.
        return listOf(
            "$what: ${a.title}",
            listOfNotNull(a.amount?.let { inr(it) }, a.dateText.takeIf { it.isNotBlank() }).joinToString(" • "),
            FinanceActions.changeLine(a)
        ).filter { it.isNotBlank() }.joinToString("\n")
    }
    val main = when (a.kind) {
        "period", "period_end", "period_log" -> ""
        "vital" -> a.value
        "water" -> "+${a.count ?: 1} glass(es)"
        "workout" -> "${a.title}, ${a.minutes ?: 0} min"
        "open" -> a.title.takeIf { !it.equals(SmartLinks.label(a.service), true) }.orEmpty()
        "emergency" -> listOf(a.title, a.value.takeIf { it.isNotBlank() && !it.equals(a.title, true) }?.let { "($it)" })
            .filterNotNull().joinToString(" ") + " • " + a.phone
        else -> a.title
    }
    if (a.kind in TIDY_KINDS || a.kind == "emergency") {
        return listOf(what + if (main.isNotBlank()) ": $main" else "",
            listOfNotNull(a.amount?.let { inr(it) }, a.dateText.takeIf { it.isNotBlank() }).joinToString(" • "))
            .filter { it.isNotBlank() }.joinToString("\n")
    }
    val details = listOfNotNull(
        a.amount?.let { inr(it) },
        a.category.takeIf { it.isNotBlank() && a.kind in setOf("expense", "income", "bill") }?.let { normalizeCategory(it, a.title) },
        normalizeMethod(a.method, a.account).takeIf { it.isNotBlank() && a.kind in setOf("expense", "income", "bill") },
        a.account.takeIf { it.isNotBlank() }?.let { "from $it" },
        a.origin.takeIf { it.isNotBlank() && a.kind == "open" && !a.title.contains(it, true) }?.let { "from $it" },
        a.place.takeIf { it.isNotBlank() && a.kind == "open" && !a.title.contains(it, true) }?.let { "to $it" },
        a.query.takeIf { it.isNotBlank() && a.kind == "open" }?.let { "\"$it\"" },
        a.upi.takeIf { it.isNotBlank() },
        a.payee.takeIf { it.isNotBlank() && !a.title.contains(it, true) }?.let { (if (a.kind == "income") "from " else "to ") + it },
        a.flow.takeIf { it.isNotBlank() }?.let { "$it flow" },
        a.symptoms.takeIf { it.isNotEmpty() }?.joinToString(", "),
        a.member.takeIf { it.isNotBlank() }?.let { "for $it" },
        a.dateMillis?.takeIf { a.kind != "open" }?.let { if (startOfDay(it) == startOfDay(System.currentTimeMillis())) "today" else formatDate(it) },
        a.time.takeIf { it.isNotBlank() },
        a.repeat.takeIf { it.isNotBlank() && !it.equals("none", true) },
        if (a.private) "Only me" else null
    )
    return listOf(what + if (main.isNotBlank()) ": $main" else "", details.joinToString(" • ")).filter { it.isNotBlank() }.joinToString("\n")
}

fun actionIcon(kind: String): ImageVector = when (kind) {
    "shopping" -> Icons.Outlined.ShoppingCart
    "task" -> Icons.Outlined.TaskAlt
    "event" -> Icons.Outlined.CalendarMonth
    "reminder" -> Icons.Outlined.Alarm
    "expense", "bill" -> Icons.Outlined.CurrencyRupee
    "income" -> Icons.Outlined.Savings
    "period", "period_end", "period_log" -> Icons.Outlined.WaterDrop
    "vital" -> Icons.Outlined.MonitorHeart
    "water" -> Icons.Outlined.LocalDrink
    "workout" -> Icons.Outlined.FitnessCenter
    "medicine_taken" -> Icons.Outlined.Medication
    "open" -> Icons.Outlined.OpenInNew
    "delete_dups" -> Icons.Outlined.ContentCopy
    "merge_refund" -> Icons.Outlined.CallMerge
    "not_expense" -> Icons.Outlined.RemoveCircleOutline
    "task_done" -> Icons.Outlined.TaskAlt
    "remove_reminders" -> Icons.Outlined.DeleteOutline
    "archive_reminders" -> Icons.Outlined.Archive
    "done_reminders" -> Icons.Outlined.TaskAlt
    "emergency" -> Icons.Outlined.Phone
    FinanceActions.KIND -> Icons.Outlined.Category
    else -> Icons.Outlined.StickyNote2
}

/** Actions that change records already saved, made on the phone. */
val TIDY_KINDS = setOf("delete_dups", "merge_refund", "not_expense", "task_done", "remove_reminders", "archive_reminders", "done_reminders")

/** The button on an action card. */
fun actionButton(kind: String): String = when (kind) {
    "open" -> "Open"
    "delete_dups" -> "Remove"
    "merge_refund" -> "Merge"
    "not_expense" -> "Mark"
    "task_done" -> "Mark done"
    "remove_reminders" -> "Remove"
    "archive_reminders" -> "Archive"
    "done_reminders" -> "Mark done"
    "emergency" -> "Save"
    "budget" -> "Set"
    "theme", "palette" -> "Apply"
    FinanceActions.KIND -> "Change"
    else -> "Add"
}

/** What the card says once the action is done. */
fun actionDone(kind: String): String = when (kind) {
    "open" -> "Opened ✓"
    "delete_dups" -> "Removed ✓"
    "merge_refund" -> "Merged ✓"
    "not_expense" -> "Marked ✓"
    "task_done" -> "Done ✓"
    "remove_reminders" -> "Removed ✓ (Undo below)"
    "archive_reminders" -> "Archived ✓"
    "done_reminders" -> "Marked done ✓"
    "emergency" -> "Saved to My Profile ✓"
    FinanceActions.KIND -> "Changed ✓"
    else -> "Added ✓"
}

/** The period in progress (started within the last 12 days and not ended before today), if any. */
fun currentPeriod(items: List<Rec>, now: Long = System.currentTimeMillis()): Rec? {
    val today = startOfDay(now)
    return items.filter { it.str("type") == "period" && it[PRIVATE_FLAG] == true }
        .sortedByDescending { it.lng("startMillis") ?: 0L }
        .firstOrNull { r ->
            val s = r.lng("startMillis") ?: return@firstOrNull false
            val e = r.lng("endMillis")
            startOfDay(s) <= today && today - startOfDay(s) < 12 * DAY_MS && (e == null || startOfDay(e) >= today)
        }
}

/** Saves one confirmed action. Throws with a short message if it cannot. */
suspend fun applyAction(env: AppEnv, context: Context, a: AiAction) {
    val now = System.currentTimeMillis()
    val day = a.dateMillis ?: localNoon(now)
    val items = env.data["items"].orEmpty()
    val repo = env.repo
    // Permission is checked again here, just before anything is written.
    checkActionAllowed(env, a)
    fun at(): Long = parseTimes(a.time).firstOrNull()?.let { (h, m) -> atTime(startOfDay(day), h, m) } ?: day
    when (a.kind) {
        "category" -> {
            val exists = items.any { it.str("type") == "category" && it.str("title").equals(a.title, true) && it.str("parent").let { p -> p == a.value || (p == "None" && a.value.isBlank()) } }
            if (exists) throw IllegalStateException("${a.title} is already a category.")
            repo.saveScoped(env.familyId, env.uid, "items", null,
                mapOf("type" to "category", "title" to a.title, "parent" to a.value.ifBlank { "None" }, "kind" to "Spending",
                    "isDeleted" to false, "createdByUid" to env.uid, "createdAt" to now), false, newId = a.recordId())
        }
        // Light, dark or the phone's setting (the user confirms with Apply). Page accents stay fixed.
        "theme" -> kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main) { com.familyhub.app.core.theme.ThemeChoice.set(context, a.value) }
        "palette" -> throw IllegalStateException("SARAH AI uses a fixed design for each page.")
        // Same path as Finance → Transactions; confirmed by a fresh read from the server before it counts as done.
        FinanceActions.KIND -> a.undoAt = FinanceActions.apply(env, context, a)
        "budget" -> {
            if (!env.isAdmin) throw IllegalStateException("Only family managers can change the budget.")
            val v = a.amount ?: throw IllegalStateException("No amount.")
            repo.updateBudget(env.familyId, v)
        }
        "shopping" -> repo.saveScoped(env.familyId, env.uid, "tasks", null,
            mapOf("type" to "SHOPPING", "title" to a.title, "isCompleted" to false, "status" to "Pending", "createdAt" to now,
                "listName" to a.value.ifBlank { com.familyhub.app.family.ShoppingLists.DEFAULT_LIST },
                "createdByUid" to env.uid, "createdByName" to env.profile.name), a.private, newId = a.recordId())
        "task" -> repo.saveScoped(env.familyId, env.uid, "tasks", null,
            mapOf("type" to "TASK", "title" to a.title, "isCompleted" to false, "assignedToName" to a.member,
                "dueDateMillis" to a.dateMillis, "createdAt" to now), a.private, newId = a.recordId())
        "event" -> {
            val start = at()
            repo.saveScoped(env.familyId, env.uid, "events", null,
                mapOf("title" to a.title, "category" to a.category.ifBlank { "Family" }, "startTimeMillis" to start,
                    "endTimeMillis" to start + 3_600_000L, "recurrence" to (a.repeat.uppercase().takeIf { it in setOf("DAILY", "WEEKLY", "MONTHLY", "YEARLY") } ?: "NONE"),
                    "isDeleted" to false, "reminderMinutesBefore" to 30L, "createdByUid" to env.uid, "notes" to ""), a.private, newId = a.recordId())
        }
        "reminder" -> repo.saveScoped(env.familyId, env.uid, "items", null,
            mapOf("type" to "reminder", "title" to a.title, "dateMillis" to day, "time" to a.time,
                "repeat" to (listOf("None", "Daily", "Weekly", "Monthly", "Yearly").firstOrNull { it.equals(a.repeat, true) } ?: "None"),
                "done" to false, "notes" to ""), true, newId = a.recordId())
        "expense", "income", "bill" -> {
            val cards = items.filter { it.str("type") == "card" }
            var method = normalizeMethod(a.method, a.account)
            val acct = a.account.lowercase(Locale.ROOT)
            val card = if (acct.isBlank()) null else cards.firstOrNull { c ->
                val t = c.str("title").lowercase(Locale.ROOT)
                val b = c.str("bank").lowercase(Locale.ROOT)
                (t.isNotBlank() && (t in acct || acct in t)) || (b.isNotBlank() && b in acct && method == "Credit card")
            }
            if (card != null && method.isBlank()) method = "Credit card"
            val notes = listOfNotNull(
                a.account.takeIf { it.isNotBlank() }?.let { "From $it" },
                a.payee.takeIf { it.isNotBlank() }?.let { (if (a.kind == "income") "From " else "To ") + it }
            ).joinToString(", ")
            val data = hashMapOf<String, Any?>(
                "type" to when (a.kind) { "income" -> "INCOME"; "bill" -> "BILL"; else -> "EXPENSE" },
                "title" to a.title,
                "amountInr" to (a.amount ?: 0.0),
                "category" to normalizeCategory(a.category, a.title + " " + a.payee,
                    com.familyhub.app.ui.money.customCategories(env.data["items"].orEmpty()).map { it.name }),
                "dateMillis" to day,
                "paymentMethod" to method,
                "card" to (if (method == "Credit card") card?.str("title") ?: "None" else "None"),
                "notes" to notes,
                "isPaid" to (a.kind != "bill"),
                "isDeleted" to false,
                "memberUid" to env.uid,
                "memberName" to env.profile.name,
                "createdAt" to now
            )
            if (a.kind == "bill") data["dueDateMillis"] = day
            val draft = a.expenseDraft ?: AiAction.ExpenseDraft(env.uid, env.familyId, a.private, data.toMap())
                .also { a.expenseDraft = it }
            check(draft.uid == env.uid && draft.personal == a.private &&
                (draft.personal || draft.familyId == env.familyId)) { "The account or family changed. Ask again." }
            a.created = repo.createAiExpense(draft.familyId, draft.uid, draft.personal, a.attemptId, a.recordId(), draft.data)
        }
        "note" -> repo.saveScoped(env.familyId, env.uid, "items", null,
            mapOf("type" to "note", "title" to a.title, "category" to a.category.ifBlank { "General" },
                "notes" to "", "createdAt" to now), true, newId = a.recordId())

        // Health: kept "Only me".
        "period" -> {
            val cur = currentPeriod(items, now)
            if (cur != null) {
                val upd = HashMap<String, Any?>()
                if (a.flow.isNotBlank()) upd["flow"] = a.flow
                if (a.symptoms.isNotEmpty()) upd["symptoms"] = (cur["symptoms"] as? List<*>).orEmpty().map { it.toString() }.plus(a.symptoms).distinct()
                if (upd.isNotEmpty()) repo.saveScoped(env.familyId, env.uid, "items", cur, upd, true)
            } else {
                repo.saveScoped(env.familyId, env.uid, "items", null,
                    mapOf("type" to "period", "title" to "Period", "startMillis" to day, "endMillis" to null,
                        "flow" to a.flow, "symptoms" to a.symptoms), true, newId = a.recordId())
            }
        }
        "period_end" -> {
            val cur = currentPeriod(items, now) ?: throw IllegalStateException("No period in progress to end.")
            repo.saveScoped(env.familyId, env.uid, "items", cur, mapOf("endMillis" to day), true)
        }
        "period_log" -> {
            val cur = currentPeriod(items, now) ?: throw IllegalStateException("No period in progress.")
            val upd = HashMap<String, Any?>()
            if (a.flow.isNotBlank()) upd["flow"] = a.flow
            upd["symptoms"] = (cur["symptoms"] as? List<*>).orEmpty().map { it.toString() }.plus(a.symptoms).distinct()
            repo.saveScoped(env.familyId, env.uid, "items", cur, upd, true)
        }
        "vital" -> repo.saveScoped(env.familyId, env.uid, "items", null,
            mapOf("type" to "vital", "kind" to a.vitalKind, "value" to a.value, "dateMillis" to day,
                "memberName" to env.profile.name, "notes" to ""), true, newId = a.recordId())
        "workout" -> repo.saveScoped(env.familyId, env.uid, "items", null,
            mapOf("type" to "workout", "activity" to a.title, "minutes" to (a.minutes ?: 0).toDouble(),
                "minutesText" to "${a.minutes ?: 0} min", "dateMillis" to day, "memberName" to env.profile.name, "notes" to ""), true, newId = a.recordId())
        "water" -> {
            StepTracker.addWater(context, a.count ?: 1)
        }
        "medicine_taken" -> {
            val meds = items.filter { it.str("type") == "medicine" }
            val med = com.familyhub.app.health.DoseRules.pickMedicine(meds, a.title, env.profile.name)
                ?: throw IllegalStateException(if (meds.count { it.str("title").trim().equals(a.title.trim(), true) } > 1)
                    "More than one medicine is called ${a.title}. Mark it in Health." else "Medicine not found.")
            val ref = repo.docRef(env.familyId, env.uid, "items", med) ?: throw IllegalStateException("Medicine not found.")
            if (com.familyhub.app.health.MedicineModel.isAsNeeded(med)) {
                // No fixed times: the dose belongs to this minute, never to a time left over from an earlier schedule.
                if (dayKey(day) != dayKey(now)) throw IllegalStateException("Mark an earlier dose of ${med.str("title")} in Health, with its time.")
                val done = com.familyhub.app.health.MedicineDoses.takeAsNeeded(ref, now, java.time.ZoneId.systemDefault())
                if (done == com.familyhub.app.health.MedicineDoses.Outcome.ALREADY)
                    throw IllegalStateException("A dose of ${med.str("title")} is already marked at this minute. Nothing was added.")
            } else {
                // The dose on the card, checked again with the medicine as it is now: its times or marks may have changed since.
                val zone = java.time.ZoneId.systemDefault()
                val said = com.familyhub.app.health.SaidTime.Said(java.time.Instant.ofEpochMilli(day).atZone(zone).toLocalDate(),
                    listOfNotNull(a.time.takeIf { it.isNotBlank() }?.let { java.time.LocalTime.parse(it) }))
                val slot = when (val dose = com.familyhub.app.health.SaidDose.find(med, said, now, zone, planned = true)) {
                    is com.familyhub.app.health.SaidDose.Answer.Ask -> throw IllegalStateException(dose.text)
                    is com.familyhub.app.health.SaidDose.Answer.Dose ->
                        if (a.time == dose.time.toString()) dose.slot else throw IllegalStateException("The times of ${med.str("title")} have changed. Nothing was added. Tell me again.")
                    com.familyhub.app.health.SaidDose.Answer.Now -> com.familyhub.app.health.AsNeeded.slotAt(now, zone)
                }
                if (com.familyhub.app.health.MedicineDoses.set(ref, slot, true) == com.familyhub.app.health.MedicineDoses.Outcome.ALREADY)
                    throw IllegalStateException("This dose of ${med.str("title")} is already marked taken. Nothing was added.")
            }
        }
        "delete_dups" -> {
            if (a.collection == "expenses") {
                // Same path as Finance → Duplicates: permission re-checked, to Recently deleted, logged for Undo.
                val personal = a.refs.firstOrNull()?.get(com.familyhub.app.data.remote.PRIVATE_FLAG) == true
                if (!personal && !com.familyhub.app.ui.money.canEditMoney(env)) {
                    throw IllegalStateException("Finance editing is turned off for you.")
                }
                val keep = env.data["expenses"].orEmpty().singleOrNull {
                    it.str("id") == a.value && (it[com.familyhub.app.data.remote.PRIVATE_FLAG] == true) == personal
                } ?: throw IllegalStateException("The entry to keep was not found.")
                repo.reviewDuplicates(env.familyId, env.uid, keep, a.refs)
                com.familyhub.app.ui.money.DuplicatePrefs.add(
                    context, com.familyhub.app.ui.money.DuplicatePrefs.scope(env, personal),
                    com.familyhub.app.ui.money.DuplicatePrefs.Removal(
                        now, "Removed duplicate expenses from the Assistant",
                        a.refs.map { it.str("id") to personal }, keep.str("id"), false
                    )
                )
                return
            }
            for (r in a.refs) {
                if (a.collection == "expenses" || a.collection == "events") {
                    repo.setFieldScoped(env.familyId, env.uid, a.collection, r, "isDeleted", true)
                } else {
                    repo.deleteScoped(env.familyId, env.uid, a.collection, r)
                }
            }
        }
        "merge_refund" -> {
            val target = a.refs.getOrNull(0) ?: throw IllegalStateException("Purchase not found.")
            val refund = a.refs.getOrNull(1) ?: throw IllegalStateException("Refund not found.")
            repo.applyRefund(env.familyId, env.uid, target, refund, unlink = false)
        }
        "not_expense" -> a.refs.forEach { r ->
            repo.setFieldsScoped(env.familyId, env.uid, "expenses", r, mapOf("notExpense" to true, "updatedAt" to now))
        }
        // From the action gateway: reminders only (never bills, payments or transactions), confirmed on the card.
        "remove_reminders", "archive_reminders", "done_reminders" -> {
            val fields: Map<String, Any?> = when (a.kind) {
                "remove_reminders" -> mapOf("isDeleted" to true, "deletedAt" to now, "updatedAt" to now)
                "archive_reminders" -> mapOf("archived" to true, "done" to true, "updatedAt" to now)
                else -> mapOf("done" to true, "updatedAt" to now)
            }
            a.refs.forEach { r -> repo.setFieldsScoped(env.familyId, env.uid, "items", r, fields) }
            a.undoAt = now
        }
        "task_done" -> a.refs.forEach { r ->
            val day = if (a.collection == "items" && com.familyhub.app.ui.modules.repeatingReminder(r)) com.familyhub.app.work.RecurrenceEdit.next(r, now) else null
            if (day != null) repo.setFieldScoped(env.familyId, env.uid, a.collection, r, "lastDoneSlot", com.familyhub.app.work.RecurrenceEdit.doneSlot(day))
            else repo.setFieldScoped(env.familyId, env.uid, a.collection, r, if (a.collection == "items") "done" else "isCompleted", true)
        }
        "emergency" -> {
            val offer = checkNotNull(a.contactOffer) { "Ask again to preview this contact." }
            val (data, card) = offer.changes(env.uid, a.title, a.value, a.phone)
            try {
                repo.saveProfile(env.uid, offer.opened, data, offer.recipients, card)
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                error("Save not confirmed. Check My Profile and your connection, then request a fresh preview.")
            }
        }
        else -> throw IllegalStateException("Not supported.")
    }
}

/**
 * Runs a confirmed action for either AI screen and records the real result. The card only shows done after
 * [applyAction] returned, that is after the save succeeded (for a category change, after the server confirmed it).
 */
suspend fun runAiAction(env: AppEnv, context: Context, a: AiAction): Boolean =
    if (a.isExpenseCreation()) a.expenseLock.withLock {
        when (a.state) {
            "added" -> true
            "undone", "expired", "dismissed" -> false
            else -> executeAiAction(env, context, a)
        }
    } else executeAiAction(env, context, a)

private suspend fun executeAiAction(env: AppEnv, context: Context, a: AiAction): Boolean = try {
    if (!a.isExpenseCreation()) env.repo.lastCreated = null
    a.error = ""
    applyAction(env, context, a)
    if (!a.isExpenseCreation()) a.created = if (a.kind == FinanceActions.KIND || a.kind == "emergency") null else env.repo.lastCreated
    a.state = "added"
    AiAudit.record(context, env.uid, a, true)
    true
} catch (e: Exception) {
    a.state = "failed"
    a.error = e.message ?: "Could not save"
    AiAudit.record(context, env.uid, a, false, a.error)
    false
}

/**
 * Action cards saved with an AI conversation, so after a restart they still show what was done and keep Undo.
 * Cards that were not done yet come back as "expired" (ask again): an old offer is never run after a restart.
 */
object AiActionStore {
    fun toJson(a: AiAction): org.json.JSONObject = org.json.JSONObject().apply {
        put("k", a.kind); put("t", a.title); a.dateMillis?.let { put("d", it) }; put("tm", a.time); a.amount?.let { put("am", it) }
        put("c", a.category); put("me", a.method); put("ac", a.account); put("p", a.payee); put("mb", a.member); put("r", a.repeat)
        put("pv", a.private); put("sv", a.service); put("q", a.query); put("pl", a.place); put("col", a.collection)
        put("s", if (a.state in setOf("added", "undone")) a.state else "expired"); put("e", a.error)
        if (a.isExpenseCreation() || (a.kind == FinanceActions.KIND && a.undoAt != null)) put("ea", a.attemptId)
        a.created?.let {
            put("cc", it.collection); put("ci", it.id); put("cp", it.private)
            it.expenseProof?.let { proof -> put("cep", proof) }
            it.expenseAttempt?.let { attempt -> put("cea", attempt) }
        }
        a.undoAt?.let { put("u", it) }
    }

    fun fromJson(o: org.json.JSONObject): AiAction = AiAction(
        kind = o.optString("k"), title = o.optString("t"),
        dateMillis = if (o.has("d")) o.optLong("d") else null, time = o.optString("tm"),
        amount = if (o.has("am")) o.optDouble("am") else null, category = o.optString("c"), method = o.optString("me"),
        account = o.optString("ac"), payee = o.optString("p"), member = o.optString("mb"), repeat = o.optString("r"),
        private = o.optBoolean("pv"), service = o.optString("sv"), query = o.optString("q"), place = o.optString("pl"),
        collection = o.optString("col"), state = o.optString("s", "expired"), error = o.optString("e"),
        created = if (o.has("ci")) com.familyhub.app.data.remote.RecordRepository.Created(
            o.optString("cc"), o.optString("ci"), o.optBoolean("cp"),
            o.optString("cep").takeIf { it.isNotBlank() }, o.optString("cea").takeIf { it.isNotBlank() }) else null,
        // Earlier category cards did not persist a matching audit identity.
        undoAt = if (o.has("u") && (o.optString("k") != FinanceActions.KIND ||
            o.optString("ea").matches(Regex("[a-f0-9]{32}")))) o.optLong("u") else null,
        attemptId = o.optString("ea").takeIf { it.matches(Regex("[a-f0-9]{32}")) }
            ?: java.util.UUID.randomUUID().toString().replace("-", "")
    )
}

/** True if a done action can be undone from its card. */
fun canUndo(a: AiAction) = a.created != null || a.undoAt != null

/** Undo from a card: a category change goes back through the change log; an added record is deleted the normal way. */
suspend fun undoAiAction(env: AppEnv, context: Context, a: AiAction): Boolean =
    if (a.isExpenseCreation() || a.created?.collection == "expenses") a.expenseLock.withLock {
        if (a.state == "undone") true else if (a.state != "added") false else executeAiUndo(env, context, a)
    } else executeAiUndo(env, context, a)

private suspend fun executeAiUndo(env: AppEnv, context: Context, a: AiAction): Boolean = try {
    if (a.kind == FinanceActions.KIND) {
        FinanceActions.undo(env, context, a)
    } else if (a.kind in ReminderGateway.KINDS) {
        ReminderGateway.undo(env, a)
    } else {
        val c = a.created ?: throw IllegalStateException("Nothing to undo.")
        if (c.collection == "expenses") env.repo.undoAiExpense(env.familyId, env.uid, c)
        else env.repo.deleteScoped(env.familyId, env.uid, c.collection, mapOf("id" to c.id, PRIVATE_FLAG to c.private))
    }
    a.state = "undone"
    a.error = ""
    AiAudit.record(context, env.uid, a.copy(title = "Undo: " + a.title), true)
    true
} catch (e: Exception) {
    a.error = "Undo failed: " + (e.message ?: "")
    AiAudit.record(context, env.uid, a.copy(title = "Undo: " + a.title), false, a.error)
    false
}
