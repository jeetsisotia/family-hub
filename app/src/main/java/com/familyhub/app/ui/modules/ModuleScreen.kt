package com.familyhub.app.ui.modules

import com.familyhub.app.ui.common.asciiDigits
import androidx.compose.foundation.horizontalScroll
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassFilterChip
import com.familyhub.app.core.theme.GlassFloatingActionButton
import com.familyhub.app.core.theme.GlassInputField
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.shape.CircleShape
import com.familyhub.app.core.theme.AccentCard
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.groupedRowBackground
import com.familyhub.app.core.theme.glass
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.data.remote.RecordRepository
import kotlinx.coroutines.launch
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private val inrFormat: NumberFormat by lazy { NumberFormat.getCurrencyInstance(Locale("en", "IN")) }

internal fun money(v: Double): String = inrFormat.format(v)

private fun initialDraft(def: ModuleDef, rec: Rec?, userName: String): Map<String, Any?> {
    val m = HashMap<String, Any?>()
    if (rec != null) {
        m.putAll(if (def.typeValue == "medicine") com.familyhub.app.health.MedicineLedger.forEdit(rec) else rec)
        m.remove("id")
        if (def.typeValue == "medicine") {
            // Older medicines have no unit, frequency or status: show what the app already treats them as.
            m["unit"] = com.familyhub.app.health.MedicineModel.unit(rec)
            m["frequency"] = com.familyhub.app.health.MedicineModel.frequency(rec)
            m["status"] = com.familyhub.app.health.MedicineModel.status(rec)
        }
        return m
    }
    for (f in def.fields) {
        when (f.type) {
            FieldType.CHOICE -> m[f.key] = f.options.firstOrNull() ?: ""
            FieldType.MEMBER -> m[f.key] = userName
            FieldType.DATE -> if (f.required) m[f.key] = noonToday()
            FieldType.BOOL -> m[f.key] = false
            else -> m[f.key] = ""
        }
    }
    return m
}

private fun buildRecord(
    def: ModuleDef,
    draft: Map<String, Any?>,
    nums: Map<String, String>
): Pair<MutableMap<String, Any?>?, String?> {
    val out = HashMap<String, Any?>(draft)
    for (f in def.fields) {
        // Hidden fields are not checked.
        if (f.showIf?.invoke(draft) == false) continue
        when (f.type) {
            FieldType.NUMBER -> {
                val t = nums[f.key].orEmpty().trim()
                if (t.isEmpty()) {
                    if (f.required) return Pair(null, "${f.label} is required")
                    out[f.key] = null
                } else {
                    val v = t.toDoubleOrNull() ?: return Pair(null, "${f.label} is not a valid number")
                    out[f.key] = v
                }
            }
            FieldType.DATE -> {
                if (f.required && out[f.key] == null) return Pair(null, "${f.label} is required")
            }
            FieldType.BOOL -> {
            }
            FieldType.TIME -> {
                // Saved as "HH:mm"; empty means all day.
                val raw = (out[f.key] as? String).orEmpty().trim()
                val t = com.familyhub.app.work.ReminderRules.normalizeTime(raw)
                if (raw.isNotEmpty() && t.isEmpty()) return Pair(null, "${f.label}: pick a time or leave it empty")
                if (f.required && t.isEmpty()) return Pair(null, "${f.label} is required")
                out[f.key] = t
            }
            FieldType.TIMES -> {
                // Every entry must be understood: a time is saved exactly as picked, never guessed or dropped (TIME-1..7).
                val parsed = com.familyhub.app.health.TimeText.parse((out[f.key] as? String).orEmpty())
                if (!parsed.clean) return Pair(null, "Times of day: could not read " + parsed.unread.joinToString(", ") { "\"$it\"" } + ". Remove it and add the time with the picker.")
                val asNeeded = def.typeValue == "medicine" && out["frequency"] == com.familyhub.app.health.MedicineModel.AS_NEEDED
                if (f.required && parsed.times.isEmpty() && !asNeeded) return Pair(null, "Times of day: add at least one time")
                out[f.key] = com.familyhub.app.health.TimeText.canonical(parsed.times)
                if (def.typeValue == "medicine") {
                    com.familyhub.app.health.MedicineModel.problem(
                        out[f.key] as String, (out["doseQty"] as? String).orEmpty(), (out["doseFood"] as? String).orEmpty(),
                        (out["frequency"] as? String).orEmpty(), (out["startMillis"] as? Number)?.toLong()
                    )?.let { return Pair(null, it) }
                }
            }
            else -> {
                val s = (out[f.key] as? String).orEmpty().trim()
                if (f.required && s.isEmpty()) return Pair(null, "${f.label} is required")
                out[f.key] = s
            }
        }
    }
    com.familyhub.app.ui.common.DateRules.orderProblem(out) { k -> def.fields.firstOrNull { it.key == k }?.label ?: k }
        ?.let { return Pair(null, it) }
    if (def.typeValue == "medicine") com.familyhub.app.health.inventory.MedicineExpiry.run { problem(out[FIELD] as? String) }?.let { return Pair(null, it) }
    if (def.typeValue == "health") com.familyhub.app.health.labs.LabRecords.problem(out)?.let { return Pair(null, it) }
    out.remove("unitConfirm")   // a form-only tick, never saved
    return Pair(out, null)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ModuleScreen(
    def: ModuleDef,
    familyId: String,
    uid: String,
    userName: String,
    memberNames: List<String>,
    monthlyBudget: Double,
    isOwner: Boolean,
    repo: RecordRepository,
    onBack: (() -> Unit)?,
    settleMembers: List<com.familyhub.app.money.Split.Party> = emptyList(),
    onSaveBudget: (Double) -> Unit = {},
    onExport: (() -> Unit)? = null,
    onOpen: ((String) -> Unit)? = null,
    extraOptions: Map<String, List<String>> = emptyMap(),
    /** Saved cards and accounts, to tag an entry with the one it was paid from. */
    sources: List<Rec> = emptyList(),
    families: List<com.familyhub.app.data.remote.FamilyInfo> = emptyList(),
    onAskAi: ((String) -> Unit)? = null,
    /** Shown above the module's own summary (the Finance dashboard). */
    overview: (@Composable () -> Unit)? = null,
    /** Test screens only: show these records instead of the saved ones, and start in a given state. */
    preview: List<Rec>? = null,
    previewState: String? = null,
    /**
     * Edit one record only: its exact scoped key ("private:<id>" or "family:<id>", as Ledger.instrumentRouteKey). Only
     * that record's editor opens; Cancel and a successful Save both return to the screen that opened it.
     */
    editOnly: String? = null,
    /** List-only destinations keep records and forms without a second dashboard. */
    showModuleSummary: Boolean = true
) {
    // Section access set by a Family Admin (the security rules enforce the same levels).
    val access by com.familyhub.app.family.AccessState.flow.collectAsState()
    val section = com.familyhub.app.family.Permissions.sectionOf(def.collection, def.typeValue)
    if (!access.canSee(section)) {
        NoAccessScreen(def.title, onBack)
        return
    }
    val viewOnly = !access.canEdit(section)
    val settlementRoster = if (def.kind == "settle") settleMembers + com.familyhub.app.money.Split.Party(uid, userName) else emptyList()
    val settlementParties = com.familyhub.app.money.Split.parties(settlementRoster)
    /** "Only me" records are always the person's own to change. */
    fun mayChange(rec: Rec?) = !viewOnly || rec?.get(com.familyhub.app.data.remote.PRIVATE_FLAG) == true
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    // Family records plus my own "Only me" records of this kind.
    val flow = remember(familyId, uid, def.collection) { repo.observeMerged(familyId, uid, def.collection) }
    val saved by flow.collectAsState(initial = emptyList<Rec>())
    val all = preview ?: saved
    val records = remember(all) { recordsFor(def, all) }
    val sorted = remember(records) { sortRecords(def, records) }
    var query by remember { mutableStateOf(com.familyhub.app.core.search.SearchSeed.take(uid, def.route)) }
    val shown = remember(sorted, query) {
        val q = query.trim()
        if (q.isEmpty()) sorted else sorted.filter { r -> r.values.any { v -> v is String && v.contains(q, ignoreCase = true) } }
    }

    // previewState "form": the emulator test opens the add form directly, to photograph it.
    var showForm by remember { mutableStateOf(previewState == "form") }
    var editing by remember { mutableStateOf<Rec?>(null) }
    var repeatKey by remember { mutableStateOf<String?>(null) }
    var toDelete by remember { mutableStateOf<Rec?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    // Finance: tap a transaction for actions, long-press to select several.
    var selected by remember {
        mutableStateOf(
            if (previewState == "select") sortRecords(def, recordsFor(def, all)).take(3).map { com.familyhub.app.ui.money.recKey(it) }.toSet()
            else emptySet<String>()
        )
    }
    // A detail screen's Edit button: open that record's form once it is in the list.
    val editId by EditRequest.id.collectAsState()
    LaunchedEffect(editId, records) {
        val id = editId ?: return@LaunchedEffect
        records.firstOrNull { it.str("id") == id }?.let { r -> EditRequest.id.value = null; if (mayChange(r)) { editing = r; showForm = true } }
    }
    var sheetKey by remember {
        mutableStateOf(
            if (previewState == "sheet") sortRecords(def, recordsFor(def, all)).firstOrNull()?.let { com.familyhub.app.ui.money.recKey(it) } else null
        )
    }
    val isFinance = def.kind == "finance"
    androidx.activity.compose.BackHandler(enabled = selected.isNotEmpty()) { selected = emptySet() }

    // Someone else saved this record while the form was open: ask before overwriting their change.
    data class Conflict(val mine: Map<String, Any?>, val opened: Rec, val live: Rec, val fields: List<String>)
    var conflict by remember { mutableStateOf<Conflict?>(null) }

    fun save(map: Map<String, Any?>, existing: Rec?, force: Boolean = false) {
        if (!force && existing != null) {
            val live = all.firstOrNull {
                it.str("id") == existing.str("id") && (it[com.familyhub.app.data.remote.PRIVATE_FLAG] == true) == (existing[com.familyhub.app.data.remote.PRIVATE_FLAG] == true)
            }
            val fields = com.familyhub.app.data.remote.SyncMath.conflict(existing, live, uid)
            if (live != null && fields.isNotEmpty()) { conflict = Conflict(map, existing, live, fields); return }
        }
        val data = HashMap<String, Any?>(map)
        for ((k, v) in def.constants) {
            if (!data.containsKey(k)) data[k] = v
        }
        val tv = def.typeValue
        if (tv != null) data["type"] = tv
        // A loan payment edited here (All Entries) keeps its split exact: it cannot change type, and a new amount re-fits its parts (EDIT-1b).
        if (existing != null && def.collection == "expenses" && existing.str("type") == "EMI" && (existing["principalPaise"] != null || existing.str("loanEvent").isNotBlank())) {
            if ((data["type"] as? String) != "EMI") { error = "A loan payment can't change type. Reverse it from the loan screen instead."; return }
            val amt = (data["amountInr"] as? Number)?.toDouble()
            if (amt != null && amt > 0.0) data.putAll(com.familyhub.app.money.LoanPayments.afterAmountEdit(existing, com.familyhub.app.money.Ledger.paise(amt)))
        }
        // A new family entry can go to any family the person belongs to.
        val chosen = (data.remove("targetFamilyId") as? String).orEmpty()
        val destFamily = if (existing == null && chosen.isNotBlank()) chosen else familyId
        data["familyId"] = destFamily
        data["updatedAt"] = System.currentTimeMillis()
        // Who changed it last, for the family activity timeline.
        data["updatedByUid"] = uid
        data["updatedByName"] = userName
        if (existing == null) {
            data["createdByUid"] = uid
            data["createdByName"] = userName
            // Even an ongoing medicine without a start date needs a known creation boundary for adherence.
            // Do not backfill legacy records; this branch runs only for new Android form records.
            if (def.autoCreatedAt || tv == "medicine") data["createdAtMillis"] = System.currentTimeMillis()
        }
        def.postProcess?.invoke(data, uid, userName)
        if (def.privateOnly) data["visibility"] = VIS_PRIVATE
        if (tv == "medicine" && existing != null) {
            data.keys.retainAll(com.familyhub.app.health.MedicinePacks.formFields(existing, data).keys)
            // A stock count typed in the form becomes an adjustment event; a changed unit starts a new count (history is kept).
            val mm = com.familyhub.app.health.MedicineModel
            if (mm.scheduleChanged(existing, data)) {
                // Past days keep the schedule they were taken under; a pause or a change only applies from today on (H11, H11b, H11c).
                data[mm.HISTORY] = mm.historyAfterChange(existing, data, java.time.LocalDate.now())
            }
            val extra = com.familyhub.app.health.MedicineLedger.onFormSave(existing, data, System.currentTimeMillis(), "adj-" + java.util.UUID.randomUUID().toString().take(12))
            val oldLedger = (existing["ledger"] as? Map<*, *>).orEmpty().entries.associate { it.key.toString() to it.value }
            for ((k, v) in extra) data[k] = if (k == "ledger" && v is Map<*, *>) oldLedger + v.entries.associate { it.key.toString() to it.value } else v
        }
        val private = data["visibility"] == VIS_PRIVATE
        scope.launch {
            try {
                repo.saveScoped(destFamily, uid, def.collection, existing, data, private)
                error = null
            } catch (e: Exception) {
                error = "Could not save: ${e.message}"
            }
        }
    }

    fun recordSettlement(transfer: com.familyhub.app.money.Split.Transfer, trip: String, personal: Boolean, visibleRows: List<Rec>) {
        if (!personal && viewOnly) return
        val split = com.familyhub.app.money.Split
        val from = split.partyName(transfer.from, settlementRoster, visibleRows)
        val to = split.partyName(transfer.to, settlementRoster, visibleRows)
        val fields = mutableMapOf<String, Any?>(
            "title" to "Payment from $from to $to", "amountInr" to transfer.amount, "paidBy" to from,
            "splitWith" to to, "splitMode" to split.EXACT, "splitDetail" to "$to ${transfer.amount}",
            "trip" to trip, "isPayment" to true, "visibility" to if (personal) VIS_PRIVATE else VIS_FAMILY
        )
        if (transfer.from.startsWith("member:")) {
            val payer = transfer.from.removePrefix("member:")
            val recipient = transfer.to.removePrefix("member:")
            fields.putAll(mapOf("paidByUid" to payer,
                "splitSharesPaise" to mapOf(recipient to com.familyhub.app.money.Ledger.paise(transfer.amount)),
                "splitPartyNames" to mapOf(payer to from, recipient to to)))
        }
        val paymentId = split.paymentIdentity(transfer, visibleRows)
        scope.launch {
            try {
                repo.recordSplitPayment(familyId, uid, personal, paymentId, fields +
                    mapOf("createdByName" to userName, "updatedByName" to userName, "updatedByUid" to uid), visibleRows)
                error = null
            } catch (e: Exception) {
                error = e.message ?: "Could not record the payment."
            }
        }
    }

    fun toggle(rec: Rec, checked: Boolean) {
        val key = def.doneKey ?: return
        scope.launch {
            try {
                val now = System.currentTimeMillis()
                // The box of a repeating reminder belongs to one day; the reminder itself goes on.
                if (repeatingReminder(rec) && !rec.bool(key)) {
                    val slot = if (checked) com.familyhub.app.work.RecurrenceEdit.next(rec, now)?.let { com.familyhub.app.work.RecurrenceEdit.doneSlot(it) } ?: return@launch else ""
                    repo.setFieldsScoped(familyId, uid, def.collection, rec, mapOf("lastDoneSlot" to slot, "updatedAt" to now))
                    return@launch
                }
                // Who ticked it and when, for the family activity timeline.
                repo.setFieldsScoped(familyId, uid, def.collection, rec,
                    if (checked) mapOf(key to true, "completedAt" to now, "completedByUid" to uid, "completedByName" to userName, "updatedAt" to now)
                    else mapOf(key to false, "completedAt" to null, "updatedAt" to now))
            } catch (e: Exception) {
                error = "Could not update: ${e.message}"
            }
        }
    }

    fun remove(rec: Rec) {
        if (!mayChange(rec)) { error = VIEW_ONLY_TEXT; return }
        scope.launch {
            try {
                val soft = def.softDeleteKey
                if (soft != null) repo.setFieldScoped(familyId, uid, def.collection, rec, soft, true)
                else repo.deleteScoped(familyId, uid, def.collection, rec)
            } catch (e: Exception) {
                error = "Could not delete: ${e.message}"
            }
        }
    }

    fun setFields(rec: Rec, fields: Map<String, Any?>) {
        if (!mayChange(rec)) { error = VIEW_ONLY_TEXT; return }
        scope.launch {
            try {
                repo.setFieldsScoped(familyId, uid, def.collection, rec, fields + ("updatedAt" to System.currentTimeMillis()))
            } catch (e: Exception) {
                error = "Could not update: ${e.message}"
            }
        }
    }

    fun setPrivate(rec: Rec, private: Boolean) {
        if ((rec[PRIVATE_FLAG] == true) == private) return
        scope.launch {
            try {
                repo.saveScoped(
                    familyId, uid, def.collection, rec,
                    mapOf("visibility" to (if (private) VIS_PRIVATE else VIS_FAMILY), "updatedAt" to System.currentTimeMillis()),
                    private
                )
            } catch (e: Exception) {
                error = "Could not move: ${e.message}"
            }
        }
    }

    fun toggleSelect(rec: Rec) {
        val k = com.familyhub.app.ui.money.recKey(rec)
        selected = if (k in selected) selected - k else selected + k
    }

    fun selectedRecs(): List<Rec> = records.filter { com.familyhub.app.ui.money.recKey(it) in selected }

    if (editOnly != null) {
        val target = records.firstOrNull { com.familyhub.app.money.Ledger.instrumentRouteKey(it) == editOnly }
            ?: if (':' in editOnly) null else records.filter { it.str("id") == editOnly }.singleOrNull()
        var waited by remember(editOnly) { mutableStateOf(false) }
        LaunchedEffect(editOnly) { kotlinx.coroutines.delay(4000); waited = true }
        val back = { onBack?.invoke(); Unit }
        when {
            target == null -> Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(if (waited) "This record is not available to edit (it may have been deleted or moved)." else "Opening…")
                if (waited) TextButton(onClick = back) { Text("Back") }
            }
            !mayChange(target) -> Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(VIEW_ONLY_TEXT); TextButton(onClick = back) { Text("Back") }
            }
            conflict == null -> key(editOnly) {
                RecordForm(
                    def = def, initial = target, memberNames = memberNames, userName = userName,
                    settleMembers = settlementRoster, extraOptions = extraOptions,
                    families = if (def.kind == "settle") emptyList() else families, currentFamilyId = familyId, uid = uid,
                    onDismiss = back,
                    onSave = { m -> save(m, target); if (conflict == null) back() }
                )
            }
        }
        conflict?.let { c ->
            val who = c.live.str("updatedByName").ifBlank { "Someone" }
            com.familyhub.app.core.theme.GlassDialog(
                onDismissRequest = { conflict = null },
                title = { Text("Changed while you were editing") },
                text = { Text("$who saved this entry after you opened it. Saving yours as it is would undo their change.") },
                confirmButton = {
                    TextButton(onClick = {
                        conflict = null
                        val merged = com.familyhub.app.data.remote.SyncMath.merge(c.opened, c.mine, c.live)
                            .filterKeys { it != "id" && it != com.familyhub.app.data.remote.PRIVATE_FLAG }
                        save(merged, c.live, force = true); back()
                    }) { Text("Keep both changes") }
                },
                dismissButton = {
                    Row {
                        TextButton(onClick = { conflict = null; save(c.mine, c.live, force = true); back() }) { Text("Use mine") }
                        TextButton(onClick = { conflict = null }) { Text("Cancel") }
                    }
                }
            )
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(24.dp)) }
        return
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            if (isFinance && selected.isNotEmpty()) {
                val fundingRecords = selectedRecs().filter(com.familyhub.app.money.Ledger::canPickPaymentSource)
                val fundingSpace = fundingRecords.map { it[PRIVATE_FLAG] == true }.distinct().singleOrNull()
                com.familyhub.app.ui.money.BulkActionBar(
                    count = selected.size,
                    total = shown.size,
                    onClose = { selected = emptySet() },
                    onSelectAll = { selected = shown.map { com.familyhub.app.ui.money.recKey(it) }.toSet() },
                    onCategory = { c -> selectedRecs().forEach { setFields(it, com.familyhub.app.money.Recategorize.chosen(c)) }; selected = emptySet() },
                    onNotExpense = { b -> selectedRecs().forEach { setFields(it, mapOf("notExpense" to b)) }; selected = emptySet() },
                    onPrivate = { b -> selectedRecs().forEach { setPrivate(it, b) }; selected = emptySet() },
                    onDelete = { selectedRecs().forEach { remove(it) }; selected = emptySet() },
                    sources = sources.filter { (it[PRIVATE_FLAG] == true) == fundingSpace },
                    categoryItems = sources,
                    onPaidFrom = { f ->
                        val stamp = f + mapOf("updatedAt" to System.currentTimeMillis())
                        // Own transfers keep their accounts; only spending and income get the new source.
                        selectedRecs().filter { it.str("type") != "TRANSFER" }.forEach { setFields(it, stamp) }
                        selected = emptySet()
                    }
                )
            } else Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (onBack != null) {
                    IconButton(
                        onClick = onBack,
                        modifier = Modifier.padding(start = 4.dp, end = 8.dp).glass(CircleShape, strong = true)
                    ) { Icon(Icons.Outlined.ArrowBack, contentDescription = "Back") }
                } else {
                    Spacer(modifier = Modifier.width(12.dp))
                }
                Text(
                    text = def.title,
                    style = MaterialTheme.typography.headlineLarge,
                    modifier = Modifier.weight(1f)
                )
                if (onAskAi != null) {
                    com.familyhub.app.ui.ai.PageAiButton("Ask AI about ${def.title}") { onAskAi("") }
                }
                if (onExport != null) {
                    IconButton(
                        onClick = onExport,
                        modifier = Modifier.padding(end = 4.dp).glass(CircleShape, strong = true)
                    ) { Icon(Icons.Outlined.FileDownload, contentDescription = "Export report") }
                }
            }
            val err = error
            if (err != null) {
                Text(
                    text = err,
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                )
            }
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 96.dp),
                // No gap between list rows (they form one grouped block); other items add their own space below.
                verticalArrangement = Arrangement.spacedBy(0.dp)
            ) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(bottom = 10.dp)) {
                        overview?.invoke()
                        if (def.typeValue == "memory") MemoriesHeader(records, onOpen)
                        if (def.route == "notes") JournalCard(repo, familyId, uid, all)
                        if (def.route == "vehicles") com.familyhub.app.ui.family.ParkingCard(uid)
                        if (showModuleSummary) ModuleHeader(def, records, monthlyBudget, isOwner, onSaveBudget, { rec, fields ->
                            repo.setFieldsScoped(familyId, uid, def.collection, rec, fields)
                        }, canAdd = !viewOnly, isOwn = { rec ->
                            com.familyhub.app.health.HealthMath.isOwnEntry(rec, uid, userName, settleMembers.filter { it.uid != uid }.map { it.name })
                        }) { fields -> save(fields + ("memberName" to userName), null) }
                        if (def.kind == "settle") {
                            key(uid, familyId) {
                                SettleHeader(records, settlementRoster, ::recordSettlement, canRecordFamily = !viewOnly)
                            }
                        }
                    }
                }
                if (records.size > 3 || query.isNotEmpty()) {
                    item {
                        GlassInputField(
                            value = query,
                            onValueChange = { query = it },
                            modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp),
                            singleLine = true,
                            shape = RoundedCornerShape(18.dp),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedContainerColor = MaterialTheme.colorScheme.surface,
                                unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                                unfocusedBorderColor = Color.White.copy(alpha = 0.6f)
                            ),
                            placeholder = { Text("Search") },
                            leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) }
                        )
                    }
                }
                if (shown.isEmpty()) {
                    item {
                        GlassCard(modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp), shape = RoundedCornerShape(20.dp)) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 22.dp),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Icon(
                                    def.icon, contentDescription = null, modifier = Modifier.size(30.dp),
                                    tint = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.35f)
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                                Text(
                                    text = def.emptyText,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f),
                                    textAlign = androidx.compose.ui.text.style.TextAlign.Center
                                )
                            }
                        }
                    }
                }
                itemsIndexed(shown, key = { _, it -> (it[PRIVATE_FLAG] == true).toString() + it.str("id") }) { index, rec ->
                    Box(modifier = Modifier.animateItem().then(if (isFinance) Modifier.padding(bottom = 10.dp) else Modifier)) {
                    if (isFinance) {
                        // Swipe right: actions (edit, category, split, delete…). Swipe left: select for bulk changes.
                        val hctx = androidx.compose.ui.platform.LocalContext.current
                        val sw = rememberSwipeToDismissBoxState(confirmValueChange = { v ->
                            when (v) {
                                SwipeToDismissBoxValue.StartToEnd -> { com.familyhub.app.core.theme.Haptics.tick(hctx); sheetKey = com.familyhub.app.ui.money.recKey(rec) }
                                SwipeToDismissBoxValue.EndToStart -> { com.familyhub.app.core.theme.Haptics.tick(hctx); toggleSelect(rec) }
                                else -> Unit
                            }
                            false
                        })
                        SwipeToDismissBox(state = sw, backgroundContent = {
                            // Nothing behind the row until it is swiped (rows are see-through glass).
                            if (sw.dismissDirection != SwipeToDismissBoxValue.Settled) {
                            val toEnd = sw.dismissDirection == SwipeToDismissBoxValue.StartToEnd
                            Row(Modifier.fillMaxSize().clip(RoundedCornerShape(20.dp)).background(MaterialTheme.colorScheme.primaryContainer).padding(horizontal = 18.dp),
                                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = if (toEnd) Arrangement.Start else Arrangement.End) {
                                Text(if (toEnd) "Actions" else "Select", color = MaterialTheme.colorScheme.onPrimaryContainer, fontWeight = FontWeight.SemiBold)
                            }
                            }
                        }) {
                        com.familyhub.app.ui.money.TransactionRow(
                            rec = rec,
                            selected = com.familyhub.app.ui.money.recKey(rec) in selected,
                            selecting = selected.isNotEmpty(),
                            onClick = {
                                if (selected.isNotEmpty()) toggleSelect(rec)
                                else sheetKey = com.familyhub.app.ui.money.recKey(rec)
                            },
                            onLongClick = { toggleSelect(rec) }
                        )
                        }
                    } else RecordCard(
                        def = def,
                        rec = rec,
                        first = index == 0,
                        last = index == shown.lastIndex,
                        onClick = {
                            if (def.typeValue == "memory" && onOpen != null) onOpen("memory:" + com.familyhub.app.money.Ledger.instrumentRouteKey(rec))
                            else if (!mayChange(rec)) error = VIEW_ONLY_TEXT
                            else if (repeatingReminder(rec) && !rec.bool("done")) repeatKey = com.familyhub.app.ui.money.recKey(rec)
                            else { editing = rec; showForm = true }
                        },
                        onToggle = { checked -> if (mayChange(rec)) toggle(rec, checked) else error = VIEW_ONLY_TEXT },
                        onDelete = { toDelete = rec },
                        onTickList = if (!mayChange(rec)) null else ({ key, change -> repo.changeTickList(familyId, uid, userName, def.collection, rec, key, change) }),
                        onCall = { phone ->
                            try {
                                context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone")))
                            } catch (e: Exception) {
                                error = "Could not open the phone app."
                            }
                        }
                    )
                    }
                }
            }
        }

        val repeatRec = repeatKey?.let { k -> records.firstOrNull { com.familyhub.app.ui.money.recKey(it) == k } }
        if (repeatRec != null) RepeatEditSheet(
            rec = repeatRec,
            onDismiss = { repeatKey = null },
            onEditAll = { repeatKey = null; editing = repeatRec; showForm = true },
            onSave = { writes ->
                check(mayChange(repeatRec)) { VIEW_ONLY_TEXT }
                repo.saveRepeatEdit(familyId, uid, repeatRec, writes)
            }
        )

        val sheetRec = sheetKey?.let { k -> records.firstOrNull { com.familyhub.app.ui.money.recKey(it) == k } }
        if (sheetRec != null) {
            com.familyhub.app.ui.money.TransactionSheet(
                rec = sheetRec,
                originalOwnerUid = uid,
                originalFamilyId = familyId,
                all = records,
                sources = sources,
                onDismiss = { sheetKey = null },
                onEdit = { sheetKey = null; if (mayChange(sheetRec)) { editing = sheetRec; showForm = true } else error = VIEW_ONLY_TEXT },
                onSet = { r, f -> setFields(r, f) },
                onSetMany = if (!isFinance) null else { changes -> changes.forEach { (r, f) -> setFields(r, f) } },
                writeMany = if (!isFinance || def.collection != "expenses") null else { changes ->
                    check(mayChange(sheetRec) && changes.all { mayChange(it.first) }) { VIEW_ONLY_TEXT }
                    repo.commitReviewedCategories(familyId, uid, changes)
                },
                onLinkRenewal = if (!isFinance || !mayChange(sheetRec)) null else { payment, selection ->
                    scope.launch {
                        try {
                            repo.linkRenewal(familyId, uid, payment, selection, records)
                            sheetKey = null
                        } catch (e: Exception) {
                            error = e.message ?: "Could not link this renewal. Try again online."
                        }
                    }
                },
                onUnlinkRenewal = if (!isFinance || !mayChange(sheetRec)) null else { payment ->
                    scope.launch {
                        try {
                            repo.unlinkImportedRenewal(familyId, uid, payment)
                            sheetKey = null
                        } catch (e: Exception) {
                            error = e.message ?: "Could not unlink this renewal."
                        }
                    }
                },
                onReleaseCredit = if (!isFinance) null else {
                    {
                        if (!mayChange(sheetRec)) error = VIEW_ONLY_TEXT
                        else scope.launch {
                            try {
                                repo.releaseLoanCredit(familyId, uid, sheetRec)
                                sheetKey = null
                            } catch (e: Exception) {
                                error = e.message ?: "Could not change this credit. Try again online."
                            }
                        }
                    }
                },
                onRefund = if (!isFinance) null else { purchase, credit, unlink ->
                    if (!mayChange(purchase) || !mayChange(credit)) error = VIEW_ONLY_TEXT
                    else scope.launch {
                        try {
                            repo.applyRefund(familyId, uid, purchase, credit, unlink)
                            sheetKey = null
                        } catch (e: Exception) {
                            error = e.message ?: "Refund change failed. Try again online."
                        }
                    }
                },
                onDelete = { sheetKey = null; remove(sheetRec) },
                // Remembered merchant categories are the person's own private records (in their backup too).
                onRemember = if (!isFinance) null else { merchant, category ->
                    scope.launch {
                        try {
                            repo.saveScoped(
                                familyId, uid, "items",
                                mapOf("id" to com.familyhub.app.money.MerchantRules.ruleId(merchant), com.familyhub.app.data.remote.PRIVATE_FLAG to true),
                                com.familyhub.app.money.MerchantRules.ruleData(merchant, category, System.currentTimeMillis()),
                                true
                            )
                        } catch (e: Exception) {
                            error = "Could not remember this merchant's category: ${e.message}"
                        }
                    }
                },
                onAskAi = onAskAi?.let { ask ->
                    {
                        sheetKey = null
                        ask("About \"${sheetRec.str("title")}\" (${money(sheetRec.num("amountInr") ?: 0.0)}): ")
                    }
                }
            )
        }

        conflict?.let { c ->
            val labels = c.fields.map { k -> def.fields.firstOrNull { it.key == k }?.label ?: k }
            val who = c.live.str("updatedByName").ifBlank { "Someone" }
            com.familyhub.app.core.theme.GlassDialog(
                onDismissRequest = { conflict = null },
                title = { Text("Changed while you were editing") },
                text = { Text("$who saved this entry after you opened it (${labels.joinToString(", ")}). Saving yours as it is would undo their change.") },
                confirmButton = {
                    TextButton(onClick = {
                        conflict = null
                        val merged = com.familyhub.app.data.remote.SyncMath.merge(c.opened, c.mine, c.live)
                            .filterKeys { it != "id" && it != com.familyhub.app.data.remote.PRIVATE_FLAG }
                        save(merged, c.live, force = true)
                    }) { Text("Keep both changes") }
                },
                dismissButton = {
                    Row {
                        TextButton(onClick = { conflict = null; save(c.mine, c.live, force = true) }) { Text("Use mine") }
                        TextButton(onClick = { conflict = null }) { Text("Cancel") }
                    }
                }
            )
        }
        if (viewOnly) com.familyhub.app.core.theme.GlassNotificationCard(
            title = "View only",
            subtitle = "A family manager gave you view-only access to ${com.familyhub.app.family.Permissions.label(section ?: "")}.",
            modifier = Modifier.align(Alignment.BottomCenter).padding(16.dp)
        )
        if (selected.isEmpty() && !viewOnly) GlassFloatingActionButton(
            onClick = { editing = null; showForm = true },
            modifier = Modifier.align(Alignment.BottomEnd).padding(20.dp),
            shape = RoundedCornerShape(22.dp),
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary
        ) { Icon(Icons.Outlined.Add, contentDescription = "Add") }

        if (showForm) {
            val current = editing
            key(current?.str("id") ?: "new") {
                RecordForm(
                    def = def,
                    initial = current,
                    memberNames = if (def.kind == "settle") settlementParties.map { it.name } else memberNames,
                    userName = settlementParties.firstOrNull { it.uid == uid }?.name ?: userName,
                    settleMembers = settlementRoster,
                    extraOptions = extraOptions,
                    families = if (def.kind == "settle") emptyList() else families,
                    currentFamilyId = familyId,
                    uid = uid,
                    onDismiss = { showForm = false },
                    onSave = { m ->
                        save(m, current)
                        showForm = false
                    }
                )
            }
        }

        val del = toDelete
        if (del != null) {
            GlassDialog(
                onDismissRequest = { toDelete = null },
                title = { Text("Delete this entry?") },
                text = {
                    Text(listOfNotNull(del.str(def.titleKey).takeIf { it.isNotBlank() }, when {
                        def.softDeleteKey != null -> "It moves to Recently deleted (Settings → Data & backup)."
                        del[PRIVATE_FLAG] == true && !com.familyhub.app.data.remote.PrivateBin.keeps(del) -> "It cannot be brought back."
                        del[PRIVATE_FLAG] == true -> "You can bring it back for ${com.familyhub.app.data.remote.PrivateBin.DAYS} days in Settings → Data & backup → Recently deleted."
                        else -> "It moves to Recently deleted (Settings → Data & backup)."
                    }).joinToString("\n"))
                },
                confirmButton = {
                    TextButton(onClick = { remove(del); toDelete = null }) { Text("Delete") }
                },
                dismissButton = { TextButton(onClick = { toDelete = null }) { Text("Cancel") } }
            )
        }
    }
}

// ---------- list card ----------

private fun amountText(def: ModuleDef, rec: Rec): String? {
    val key = def.amountKey ?: return null
    val v = rec.num(key) ?: return null
    if (def.kind == "finance") {
        val sign = when (rec.str("type")) {
            "INCOME" -> "+"
            "EXPENSE", "BILL", "EMI" -> "-"
            else -> ""
        }
        return sign + money(v)
    }
    return money(v)
}

@Composable
private fun RecordCard(
    def: ModuleDef,
    rec: Rec,
    first: Boolean = true,
    last: Boolean = true,
    onClick: () -> Unit,
    onToggle: (Boolean) -> Unit,
    onDelete: () -> Unit,
    /** Changes one line of the list kept in that field; null when the person may only look. */
    onTickList: (suspend (String, com.familyhub.app.family.TickList.Change) -> Unit)? = null,
    onCall: (String) -> Unit
) {
    val doneKey = def.doneKey
    val done = doneKey != null && rec.bool(doneKey)
    // "timeText" is worked out from the saved time ("All day" when there is none), also for older records.
    val sub = def.subtitleKeys.map { k ->
        if (k == "timeText") com.familyhub.app.work.ReminderRules.timeText(rec.str("time")) else rec.str(k)
    }.filter { it.isNotBlank() }.joinToString(" • ")
    val amount = amountText(def, rec)
    val phone = def.phoneKey?.let { rec.str(it) }.orEmpty()

    val corner = 14.dp
    val shape = RoundedCornerShape(
        topStart = if (first) corner else 0.dp, topEnd = if (first) corner else 0.dp,
        bottomStart = if (last) corner else 0.dp, bottomEnd = if (last) corner else 0.dp
    )
    Column(
        modifier = Modifier.fillMaxWidth()
            .padding(bottom = if (last) 10.dp else 0.dp)
            .groupedRowBackground(shape)
            .clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (doneKey != null) {
                val now = System.currentTimeMillis()
                val dayDone = repeatingReminder(rec) && com.familyhub.app.work.RecurrenceEdit.doneFor(rec, now).isNotEmpty()
                Checkbox(checked = done || dayDone, onCheckedChange = onToggle, enabled = done || dayDone || !reminderEnded(rec, now))
            }
            Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (rec[PRIVATE_FLAG] == true) {
                        Icon(
                            Icons.Outlined.Lock,
                            contentDescription = "Only me",
                            modifier = Modifier.size(14.dp).padding(end = 2.dp),
                            tint = MaterialTheme.colorScheme.primary
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                    }
                    Text(
                        text = rec.str(def.titleKey).ifBlank { "(untitled)" },
                        fontWeight = FontWeight.SemiBold,
                        textDecoration = if (done) TextDecoration.LineThrough else null,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                if (sub.isNotBlank()) {
                    Text(
                        text = sub,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f),
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                DateLines(def, rec, done)
                val title = rec.str(def.titleKey)
                if (def.route == "travel") TickListLine("packing list", "Packing for $title", rec.str("packingNotes"), "packingNotes", onTickList)
                if (def.route == "household") TickListLine("steps", "Steps of $title", rec.str("steps"), "steps", onTickList)
            }
            Column(horizontalAlignment = Alignment.End) {
                if (amount != null) {
                    Text(
                        text = amount,
                        fontWeight = FontWeight.Bold,
                        color = if (def.kind == "finance" && rec.str("type") == "INCOME") Color(0xFF1B8A3A)
                        else MaterialTheme.colorScheme.onSurface
                    )
                }
                Row {
                    if (phone.isNotBlank()) {
                        IconButton(onClick = { onCall(phone) }, modifier = Modifier.size(36.dp)) {
                            Icon(Icons.Outlined.Call, contentDescription = "Call", tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                    IconButton(onClick = onDelete, modifier = Modifier.size(36.dp)) {
                        Icon(
                            Icons.Outlined.Delete,
                            contentDescription = "Delete",
                            tint = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.45f)
                        )
                    }
                }
            }
        }
        if (!last) {
            HorizontalDivider(
                modifier = Modifier.padding(start = 16.dp),
                thickness = 0.5.dp,
                color = MaterialTheme.colorScheme.outlineVariant
            )
        }
    }
}

@Composable
private fun DateLines(def: ModuleDef, rec: Rec, done: Boolean) {
    val fmt = remember { SimpleDateFormat("dd MMM yyyy", Locale.getDefault()) }
    val rep = def.repeatKey?.let { rec.str(it) }.orEmpty()
    val ended = reminderEnded(rec)
    for (dk in def.dateKeys) {
        val raw = rec.lng(dk.key) ?: continue
        val d = nextOccurrenceOf(rec, raw, rep)
        val days = daysUntil(d)
        val note = when {
            done -> ""
            ended -> "ended"
            days < 0 && def.alertOverdue -> "overdue by ${-days}d"
            days < 0 -> ""
            days == 0 -> "today"
            days <= 30 -> "in ${days}d"
            else -> ""
        }
        val color = when {
            done || ended -> MaterialTheme.colorScheme.onSurface.copy(alpha = 0.5f)
            days < 0 && def.alertOverdue -> MaterialTheme.colorScheme.error
            days in 0..7 -> Color(0xFFD97706)
            else -> MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
        }
        Text(
            text = "${dk.label}: ${fmt.format(Date(d))}" +
                (if (def.fields.any { it.type == FieldType.TIME }) ", " + com.familyhub.app.work.ReminderRules.timeText(reminderNow(rec).str("time")) else "") +
                if (note.isNotEmpty()) " • $note" else "",
            style = MaterialTheme.typography.labelMedium,
            color = color
        )
    }
}

// ---------- headers (summaries) ----------

@Composable
private fun ModuleHeader(
    def: ModuleDef,
    records: List<Rec>,
    monthlyBudget: Double,
    isOwner: Boolean,
    onSaveBudget: (Double) -> Unit,
    /** Writes single fields of one record, for steps that are added outside the form. */
    onFields: suspend (Rec, Map<String, Any?>) -> Unit = { _, _ -> },
    /** False when the person may only view this section: header steps that add a record are hidden, like the + button. */
    canAdd: Boolean = true,
    /** Whether a meal is the signed-in person's own: only those are added up. */
    isOwn: (Rec) -> Boolean = { true },
    /** Adds a new record from the fields of a header step, the same way the form does. */
    onAdd: (Map<String, Any?>) -> Unit = {}
) {
    when (def.kind) {
        "finance" -> FinanceHeader(records, monthlyBudget, isOwner, onSaveBudget)
        "loan" -> {
            val outstanding = com.familyhub.app.money.Ledger.sumRupees(records) { it.num("amountInr") }
            val emi = records.sumOf { it.num("emiAmount") ?: 0.0 }
            if (records.isNotEmpty()) {
                SummaryCard(listOf("Total outstanding" to money(outstanding), "EMIs per month" to money(emi)))
            }
        }
        "subscription" -> {
            // Same rule as the subscription manager: only active subscriptions count.
            val monthly = com.familyhub.app.family.Subscriptions.totals(records).monthly
            if (records.isNotEmpty()) {
                SummaryCard(listOf("Per month" to money(monthly), "Per year" to money(monthly * 12)))
            }
        }
        "travel" -> TripHeader(records)
        "tax" -> com.familyhub.app.ui.money.TaxYearCard(records)
        "claim" -> com.familyhub.app.ui.money.ClaimCards(records, onFields)
        "food" -> {
          if (canAdd) com.familyhub.app.ui.health.FoodBarcodeButton { title, meal, kcal, notes, macros ->
              onAdd(mapOf("title" to title, "meal" to meal, "kcal" to kcal?.toDouble(), "notes" to notes) + macros.fields().filterValues { it != null } + mapOf(
                  "dateMillis" to java.time.LocalDate.now().atTime(12, 0).atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli(),
                  // Only the person's own, like the form's starting choice.
                  "visibility" to VIS_PRIVATE))
          }
          val eaten = records.filter(isOwn)
          if (canAdd && eaten.isNotEmpty()) com.familyhub.app.ui.health.MealsAgainButton(eaten) { m ->
              onAdd(m.fields() + mapOf("dateMillis" to java.time.LocalDate.now().atTime(12, 0).atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli(), "visibility" to VIS_PRIVATE))
          }
          if (records.isNotEmpty()) {
            val s = com.familyhub.app.health.HealthMath.foodSummary(
                records.filter(isOwn).mapNotNull { r -> r.lng("dateMillis")?.let { com.familyhub.app.health.HealthMath.FoodEntry(it, r.num("kcal")) } },
                System.currentTimeMillis()
            )
            SummaryCard(
                listOf("Today" to "${s.todayKcal} kcal", "7-day average" to (s.weekAverageKcal?.let { "$it kcal a day" } ?: "—")),
                footer = "Only your own meals, with the calories entered" +
                    (if (s.todayWithoutKcal > 0) " (${s.todayWithoutKcal} item" + (if (s.todayWithoutKcal == 1) "" else "s") + " today without calories)" else "") +
                    ". Not medical or diet advice."
            )
            val zone = java.time.ZoneId.systemDefault(); val today = java.time.LocalDate.now(zone)
            com.familyhub.app.ui.health.MacrosCard(records.filter { r -> isOwn(r) && r.lng("dateMillis")?.let { java.time.Instant.ofEpochMilli(it).atZone(zone).toLocalDate() } == today }, canAdd, onFields)
          }
        }
        "medicine" -> if (records.isNotEmpty()) {
            val now = System.currentTimeMillis()
            val zone = java.time.ZoneId.systemDefault()
            val plans = records.filter { it["isDeleted"] != true }.map { r ->
                // Each past day is judged by the schedule in force on it (kept in the history), so a change or a pause never re-judges it.
                com.familyhub.app.health.HealthMath.MedPlan(
                    times = emptyList(),
                    // The historical schedule supplies each day's own course bounds and creation fallback.
                    start = null,
                    end = null,
                    taken = (r["taken"] as? Map<*, *>).orEmpty().filter { it.value == true }.keys.mapNotNull { it as? String }.toSet(),
                    skipped = (r["skipped"] as? Map<*, *>).orEmpty().filter { it.value == true }.keys.mapNotNull { it as? String }.toSet(),
                    timesOn = { y, mo, d -> com.familyhub.app.health.MedicineModel.adherenceTimesOn(r, zone, java.time.LocalDate.of(y, mo, d), now) }
                )
            }
            val a = com.familyhub.app.health.HealthMath.adherence(plans, now)
            if (a.scheduled > 0) SummaryCard(
                listOf("Taken, last 7 days" to "${a.percent}%", "Doses not marked" to "${a.missed}"),
                footer = "Counts doses marked Taken here or on the notification. A dose counts after an hour."
            )
        }
        else -> {
        }
    }
}

@Composable
private fun SummaryCard(stats: List<Pair<String, String>>, footer: String? = null) {
    AccentCard(
        shape = RoundedCornerShape(24.dp)
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                stats.forEach { (label, value) ->
                    Column {
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f)
                        )
                        Text(
                            text = value,
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                            color = MaterialTheme.colorScheme.onPrimary
                        )
                    }
                }
            }
            if (footer != null) {
                Text(
                    text = footer,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.9f)
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FinanceHeader(
    records: List<Rec>,
    budget: Double,
    isOwner: Boolean,
    onSaveBudget: (Double) -> Unit
) {
    val now = Calendar.getInstance()
    val year = now.get(Calendar.YEAR)
    val month = now.get(Calendar.MONTH)

    fun inYear(r: Rec): Boolean {
        val t = r.lng("dateMillis") ?: return false
        val c = Calendar.getInstance()
        c.timeInMillis = t
        return c.get(Calendar.YEAR) == year
    }

    fun inMonth(r: Rec): Boolean {
        val t = r.lng("dateMillis") ?: return false
        val c = Calendar.getInstance()
        c.timeInMillis = t
        return c.get(Calendar.YEAR) == year && c.get(Calendar.MONTH) == month
    }

    // The same rules as the Finance dashboard: totals in paise, refunds lower spending and are never income.
    val L = com.familyhub.app.money.Ledger
    fun isSpend(r: Rec): Boolean = L.isSpend(r)
    fun amt(r: Rec): Double = L.spendAmount(r)
    fun sum(list: List<Rec>, pick: (Rec) -> Boolean, value: (Rec) -> Double = { amt(it) }): Double =
        L.rupees(list.filter(pick).sumOf { L.paise(value(it)) })

    val monthRecs = records.filter { inMonth(it) }
    val monthRefunds = sum(monthRecs, { L.isRefund(it) }, { L.amount(it) })
    val spent = (sum(monthRecs, { isSpend(it) }) - monthRefunds).coerceAtLeast(0.0)
    val income = sum(monthRecs, { L.isIncome(it) }, { L.amount(it) })
    val saved = sum(monthRecs, { L.live(it) && L.type(it) == "SAVING" }, { L.amount(it) })
    val dueBills = records.filter { L.live(it) && (L.type(it) == "BILL" || L.type(it) == "EMI") && !L.isPaidDue(it) }
    val yearRecs = records.filter { inYear(it) }
    val yearSpent = (sum(yearRecs, { isSpend(it) }) - sum(yearRecs, { L.isRefund(it) }, { L.amount(it) })).coerceAtLeast(0.0)
    val yearIncome = sum(yearRecs, { L.isIncome(it) }, { L.amount(it) })
    val topCategories = monthRecs.filter { isSpend(it) }
        .groupBy { it.str("category").ifBlank { "Other" } }
        .mapValues { e -> L.rupees(e.value.sumOf { L.paise(amt(it)) }) }
        .entries.sortedByDescending { it.value }.take(4)

    var showBudget by remember { mutableStateOf(false) }
    val fraction = if (budget > 0) (spent / budget).toFloat().coerceIn(0f, 1f) else 0f

    AccentCard(
        shape = RoundedCornerShape(26.dp)
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                text = "This month",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.85f)
            )
            Text(
                text = "${money(spent)} spent of ${money(budget)}",
                style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                color = MaterialTheme.colorScheme.onPrimary
            )
            LinearProgressIndicator(
                progress = { fraction },
                modifier = Modifier.fillMaxWidth(),
                color = Color.White,
                trackColor = Color.White.copy(alpha = 0.3f)
            )
            FlowRow(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("Income ${money(income)}", color = MaterialTheme.colorScheme.onPrimary, style = MaterialTheme.typography.bodySmall)
                Text("Saved ${money(saved)}", color = MaterialTheme.colorScheme.onPrimary, style = MaterialTheme.typography.bodySmall)
                Text(
                    "Left ${money((budget - spent).coerceAtLeast(0.0))}",
                    color = MaterialTheme.colorScheme.onPrimary,
                    style = MaterialTheme.typography.bodySmall
                )
            }
            if (dueBills.isNotEmpty()) {
                Text(
                    text = "${dueBills.size} unpaid bills/EMIs: ${money(dueBills.sumOf { amt(it) })}",
                    color = MaterialTheme.colorScheme.onPrimary,
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold)
                )
            }
            if (topCategories.isNotEmpty()) {
                Text(
                    text = "Top: " + topCategories.joinToString("  ") { "${it.key} ${money(it.value)}" },
                    color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.9f),
                    style = MaterialTheme.typography.bodySmall
                )
            }
            Text(
                text = "This year: ${money(yearSpent)} spent, ${money(yearIncome)} income",
                color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.9f),
                style = MaterialTheme.typography.bodySmall
            )
            if (isOwner) {
                TextButton(onClick = { showBudget = true }) {
                    Text("Edit monthly budget", color = MaterialTheme.colorScheme.onPrimary)
                }
            }
        }
    }

    if (showBudget) {
        var text by remember { mutableStateOf(if (budget % 1.0 == 0.0) budget.toLong().toString() else budget.toString()) }
        GlassDialog(
            onDismissRequest = { showBudget = false },
            title = { Text("Monthly budget (₹)") },
            text = {
                GlassInputField(
                    value = text,
                    onValueChange = { s -> text = s.asciiDigits().filter { c -> c.isDigit() || c == '.' } },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    val v = text.toDoubleOrNull()
                    if (v != null && v > 0) onSaveBudget(v)
                    showBudget = false
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { showBudget = false }) { Text("Cancel") } }
        )
    }
}

/** Keep open expenses and payments in their original visibility when settling. */
@Composable
private fun SettleHeader(
    records: List<Rec>,
    members: List<com.familyhub.app.money.Split.Party>,
    onRecord: (com.familyhub.app.money.Split.Transfer, String, Boolean, List<Rec>) -> Unit,
    canRecordFamily: Boolean
) {
    val split = com.familyhub.app.money.Split
    var trip by remember { mutableStateOf("") }
    var pendingPayment by remember { mutableStateOf<Pair<String, () -> Unit>?>(null) }
    val open = records.filterNot { it.bool("settled") }
    val trips = open.map { it.str("trip").trim() }.filter { it.isNotBlank() }.distinct().sorted()
    val groups = open.filter { trip.isBlank() || it.str("trip").trim().equals(trip, ignoreCase = true) }
        .groupBy { it[PRIVATE_FLAG] == true }
    if (records.isEmpty()) return
    pendingPayment?.let { (description, record) ->
        AlertDialog(
            onDismissRequest = { pendingPayment = null },
            title = { Text("Record this payment?") },
            text = { Text(description) },
            confirmButton = { TextButton(onClick = { pendingPayment = null; record() }) { Text("Record payment") } },
            dismissButton = { TextButton(onClick = { pendingPayment = null }) { Text("Cancel") } }
        )
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (trips.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
            com.familyhub.app.core.theme.GlassFilterChip(selected = trip.isBlank(), onClick = { trip = "" }, label = { Text("All trips") })
            trips.forEach { t ->
                com.familyhub.app.core.theme.GlassFilterChip(selected = trip == t, onClick = { trip = t }, label = { Text(t) })
            }
        }
        groups.forEach { (personal, rows) ->
            val expenses = rows.mapNotNull { split.fromRecord(it, members) }
            val balances = split.balances(expenses, emptyList())
            val skipped = rows.size - expenses.size + balances.skipped.size
            val transfers = if (skipped == 0) split.settlements(balances.net) else emptyList()
            fun who(key: String) = split.partyName(key, members, rows)
            Text(if (personal) "Personal" else "Family", style = MaterialTheme.typography.titleSmall)
            SummaryCard(
                stats = listOf("Shared spending" to money(balances.total), "Payments to settle" to if (skipped > 0) "Review" else "${transfers.size}"),
                footer = buildString {
                    if (skipped > 0) append("Review $skipped split(s) that need confirmed participants or valid amounts.")
                    else if (transfers.isEmpty()) append("Everyone is settled up.")
                    balances.net.entries.sortedByDescending { it.value }.forEach { (key, value) ->
                        if (isNotEmpty()) append("\n")
                        append(if (value > 0) "${who(key)} gets back ${money(value)}" else "${who(key)} owes ${money(-value)}")
                    }
                }
            )
            transfers.forEach { transfer ->
                GlassCard(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        val description = "${who(transfer.from)} pays ${who(transfer.to)} ${money(transfer.amount)}"
                        Text(description,
                            modifier = Modifier.weight(1f), fontWeight = FontWeight.Medium)
                        if (personal || canRecordFamily) TextButton(onClick = {
                            pendingPayment = description to { onRecord(transfer, trip, personal, rows) }
                        }) { Text("Record payment") }
                    }
                }
            }
        }
    }
}

/** Travel: the next trip with a countdown, and how its shared spending compares with its budget. */
@Composable
private fun TripHeader(records: List<Rec>) {
    val now = System.currentTimeMillis()
    val day = 86_400_000L
    val next = records.filter { (it.lng("endDateMillis") ?: 0L) >= now - day }.minByOrNull { it.lng("startDateMillis") ?: Long.MAX_VALUE } ?: return
    val start = next.lng("startDateMillis") ?: return
    val end = next.lng("endDateMillis") ?: start
    val days = ((start - startOfDay(now)) / day).toInt()
    val status = when {
        now in start..(end + day) -> "Happening now · day ${((startOfDay(now) - startOfDay(start)) / day + 1)} of ${((startOfDay(end) - startOfDay(start)) / day + 1)}"
        days == 0 -> "Starts today"
        days == 1 -> "Starts tomorrow"
        else -> "Starts in $days days"
    }
    val budget = next.num("estimatedBudgetInr")
    val packing = next.str("packingNotes").lines().map { it.trim() }.filter { it.isNotBlank() }
    val packed = packing.count { it.startsWith("[x]", ignoreCase = true) || it.startsWith("✓") }
    // At most two numbers side by side (long values would push the rest off a narrow screen); the rest as lines.
    SummaryCard(
        stats = listOfNotNull("Next trip" to next.str("destination"), budget?.let { "Budget" to money(it) }),
        footer = listOfNotNull(
            status,
            next.str("travellers").takeIf { it.isNotBlank() }?.let { "Going: $it" },
            if (packing.isNotEmpty()) "Packed $packed of ${packing.size}" else null,
            "Split shared trip costs in Finance → Settle up using this trip's name."
        ).joinToString("\n")
    )
}

// ---------- add / edit form ----------

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun RecordForm(
    def: ModuleDef,
    initial: Rec?,
    memberNames: List<String>,
    userName: String,
    extraOptions: Map<String, List<String>>,
    settleMembers: List<com.familyhub.app.money.Split.Party> = emptyList(),
    families: List<com.familyhub.app.data.remote.FamilyInfo> = emptyList(),
    currentFamilyId: String = "",
    uid: String,
    onDismiss: () -> Unit,
    onSave: (Map<String, Any?>) -> Unit
) {
    val draft = remember {
        mutableStateMapOf<String, Any?>().also {
            it.putAll(initialDraft(def, initial, userName))
            // Where the record lives decides who can see it.
            it["visibility"] = when {
                def.privateOnly -> VIS_PRIVATE
                initial != null -> if (initial[PRIVATE_FLAG] == true) VIS_PRIVATE else VIS_FAMILY
                def.privateByDefault -> VIS_PRIVATE
                else -> VIS_FAMILY
            }
        }
    }
    val nums = remember {
        mutableStateMapOf<String, String>().also { m ->
            for (f in def.fields) {
                if (f.type == FieldType.NUMBER) {
                    val v = (draft[f.key] as? Number)?.toDouble()
                    if (v != null) m[f.key] = if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()
                }
            }
        }
    }
    var formError by remember { mutableStateOf<String?>(null) }
    // The message stands below the last field: after each Save that did not go through, the form scrolls to it.
    val formScroll = rememberScrollState()
    var saveTaps by remember { mutableStateOf(0) }
    LaunchedEffect(saveTaps) {
        if (saveTaps > 0 && formError != null) {
            repeat(2) { androidx.compose.runtime.withFrameNanos { } }      // the message must be laid out first
            formScroll.animateScrollTo(formScroll.maxValue)
        }
    }

    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) "Add to ${def.title}" else "Edit ${def.title}") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(formScroll),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (initial == null) TemplatePicker(def, uid, draft, nums)
                if (def.privateOnly) Text("Only you can see this.", style = MaterialTheme.typography.bodySmall)
                else VisibilityPicker(
                    value = (draft["visibility"] as? String) ?: VIS_FAMILY,
                    onChange = { draft["visibility"] = it }
                )
                // In more than one family: choose which family a new entry is shared with.
                val joined = families.filter { it.ownerUid.isNotBlank() }
                if (initial == null && draft["visibility"] != VIS_PRIVATE && joined.size > 1) {
                    val chosen = (draft["targetFamilyId"] as? String)?.takeIf { it.isNotBlank() } ?: currentFamilyId
                    Text("Share with", style = MaterialTheme.typography.labelLarge)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        joined.forEach { f ->
                            GlassFilterChip(
                                selected = chosen == f.id,
                                onClick = { draft["targetFamilyId"] = f.id },
                                label = { Text(f.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                leadingIcon = { Icon(Icons.Outlined.FamilyRestroom, contentDescription = null, modifier = Modifier.size(16.dp)) }
                            )
                        }
                    }
                }
                if (def.kind == "settle" && settleMembers.isNotEmpty()) {
                    Text("Use these member labels for the split. " + memberNames.joinToString(", "), style = MaterialTheme.typography.bodySmall)
                    if (initial != null && initial["splitSharesPaise"] == null) {
                        Text("Review the participants before saving this older split.", style = MaterialTheme.typography.bodySmall)
                    }
                }
                def.fields.forEach { f ->
                    if (f.showIf?.invoke(draft) == false) return@forEach
                    val shown = if (def.typeValue == "medicine" && f.key == "stock") "Left in stock (counted in the unit above; leave empty if not tracked)"
                        // For a report, the title is the test's name and the general date is when to go back.
                        else if (def.typeValue == "health" && draft["category"] == com.familyhub.app.health.labs.LabRecords.CATEGORY && f.key == "title") "Test or report name (for example HbA1c)"
                        else if (def.typeValue == "health" && draft["category"] == com.familyhub.app.health.labs.LabRecords.CATEGORY && f.key == "dateMillis") "Follow-up date (optional, reminds you a week before)"
                        else f.label
                    val label = if (f.required) "$shown *" else shown
                    when (f.type) {
                        FieldType.TEXT -> GlassInputField(
                            value = (draft[f.key] as? String).orEmpty(),
                            onValueChange = { draft[f.key] = it },
                            label = { Text(label) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        FieldType.MULTILINE -> GlassInputField(
                            value = (draft[f.key] as? String).orEmpty(),
                            onValueChange = { draft[f.key] = it },
                            label = { Text(label) },
                            minLines = 2,
                            maxLines = 6,
                            modifier = Modifier.fillMaxWidth()
                        )
                        FieldType.NUMBER -> GlassInputField(
                            value = nums[f.key].orEmpty(),
                            onValueChange = { s -> nums[f.key] = s.asciiDigits().filter { c -> c.isDigit() || c == '.' } },
                            label = { Text(label) },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        FieldType.DATE -> DateField(
                            label = label,
                            value = (draft[f.key] as? Number)?.toLong(),
                            required = f.required,
                            onChange = { draft[f.key] = it }
                        )
                        FieldType.TIME -> TimeField(
                            label = label,
                            value = (draft[f.key] as? String).orEmpty(),
                            onChange = { draft[f.key] = it }
                        )
                        FieldType.TIMES -> if (def.typeValue == "medicine") DoseRowsField(
                            times = (draft[f.key] as? String).orEmpty(),
                            qty = (draft["doseQty"] as? String).orEmpty(),
                            food = (draft["doseFood"] as? String).orEmpty(),
                            unit = (draft["unit"] as? String).orEmpty().ifBlank { com.familyhub.app.health.MedicineModel.unit(draft) },
                            asNeeded = draft["frequency"] == com.familyhub.app.health.MedicineModel.AS_NEEDED,
                            onTimes = { t -> val r = com.familyhub.app.health.MedicineModel.withTimes((draft[f.key] as? String).orEmpty(), (draft["doseQty"] as? String).orEmpty(), (draft["doseFood"] as? String).orEmpty(), t)
                                draft[f.key] = r.first; draft["doseQty"] = r.second; draft["doseFood"] = r.third },
                            onRow = { i, q, fd -> val r = com.familyhub.app.health.MedicineModel.withRow((draft[f.key] as? String).orEmpty(), (draft["doseQty"] as? String).orEmpty(), (draft["doseFood"] as? String).orEmpty(), i, q, fd)
                                draft["doseQty"] = r.first; draft["doseFood"] = r.second }
                        ) else TimesField(
                            label = "Times of day",
                            value = (draft[f.key] as? String).orEmpty(),
                            onChange = { draft[f.key] = it }
                        )
                        FieldType.CHOICE -> {
                            val cur = (draft[f.key] as? String).orEmpty()
                            val dyn = f.dynamic?.replace(Regex("\\{(\\w+)\\}")) { mr -> (draft[mr.groupValues[1]] as? String).orEmpty() }
                            val opts = if (dyn != null) {
                                (f.options + extraOptions[dyn].orEmpty() + cur).filter { it.isNotBlank() }.distinct()
                            } else f.options
                            ChoiceField(
                                label = label,
                                value = cur,
                                options = opts,
                                onChange = { new ->
                                    if (def.typeValue == "medicine" && f.key == "unit" && new != cur) {
                                        // Same quantity, different unit (L and mL, g and mg): the typed amounts and the count are converted exactly.
                                        // An unrelated unit is never converted; saving then needs an explicit "start a new count".
                                        val mm = com.familyhub.app.health.MedicineModel
                                        if (mm.convertible(cur, new)) {
                                            mm.convertAmounts((draft["doseQty"] as? String).orEmpty(), cur, new)?.let { draft["doseQty"] = it }
                                            nums["stock"]?.let { t -> mm.convertAmount(t, cur, new)?.let { nums["stock"] = it } }
                                            draft["unitConfirm"] = false
                                        }
                                    }
                                    draft[f.key] = new
                                }
                            )
                            if (def.typeValue == "medicine" && f.key == "unit" && initial != null &&
                                !com.familyhub.app.health.MedicineModel.convertible(com.familyhub.app.health.MedicineLedger.ledgerUnit(initial), cur)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    androidx.compose.material3.Checkbox(checked = draft["unitConfirm"] == true, onCheckedChange = { draft["unitConfirm"] = it })
                                    Text("Start a new count in $cur. The old count and history are kept, nothing is converted.", style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                        FieldType.MEMBER -> {
                            val current = (draft[f.key] as? String).orEmpty()
                            val opts = (memberNames + current).filter { it.isNotBlank() }.distinct()
                            ChoiceField(
                                label = label,
                                value = current,
                                options = opts,
                                onChange = { draft[f.key] = it }
                            )
                        }
                        FieldType.BOOL -> Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(label)
                            Switch(
                                checked = (draft[f.key] as? Boolean) ?: false,
                                onCheckedChange = { draft[f.key] = it }
                            )
                        }
                        FieldType.PHOTO -> PhotoField(
                            label = label,
                            value = (draft[f.key] as? String)?.takeIf { it.isNotBlank() },
                            onChange = { draft[f.key] = it }
                        )
                    }
                }
                TemplateKeeper(def, uid, draft, nums)
                val fe = formError
                if (fe != null) {
                    Text(fe, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                saveTaps++
                val (built, err) = buildRecord(def, draft, nums)
                // Asked once for each value: a second tap on Save keeps it as typed.
                val reading = if (built != null && def.typeValue == "vital") "${built["kind"]}|${built["value"]}" else null
                val question = if (reading != null && draft["readingAsked"] != reading)
                    com.familyhub.app.health.VitalsTrend.formQuestion(built?.get("kind")?.toString().orEmpty(), built?.get("value")?.toString().orEmpty()) else null
                if (built == null) {
                    formError = err
                } else if (question != null) {
                    formError = question
                    draft["readingAsked"] = reading
                } else if (def.typeValue == "medicine" && initial != null && com.familyhub.app.health.MedicineLedger.hasLedger(initial) &&
                    !com.familyhub.app.health.MedicineModel.convertible(com.familyhub.app.health.MedicineLedger.ledgerUnit(initial), com.familyhub.app.health.MedicineModel.unit(built)) &&
                    draft["unitConfirm"] != true) {
                    formError = "${com.familyhub.app.health.MedicineLedger.ledgerUnit(initial)} cannot be converted to ${com.familyhub.app.health.MedicineModel.unit(built)}. Enter the new count and tick \"Start a new count\"."
                } else if (def.kind == "settle" && settleMembers.isNotEmpty() &&
                    (initial == null || initial["splitSharesPaise"] == null ||
                        listOf("paidBy", "splitWith", "splitMode", "splitDetail").any { initial[it] != built[it] } ||
                        initial.num("amountInr") != built.num("amountInr"))) {
                    val stable = com.familyhub.app.money.Split.memberFields(built, settleMembers)
                    if (stable == null) formError = "Choose the payer and enter valid shares. Use the full label for members with the same name."
                    else onSave(built + stable)
                } else onSave(built)
            }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

/** A time picked on a clock, saved as "HH:mm". Clearing it makes the item all day. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun TimeField(label: String, value: String, onChange: (String) -> Unit) {
    var show by remember { mutableStateOf(false) }
    val parsed = com.familyhub.app.work.ReminderRules.parseTime(value)
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        OutlinedButton(onClick = { show = true }, modifier = Modifier.weight(1f)) {
            Text(
                text = label.substringBefore(" (") + ": " + com.familyhub.app.work.ReminderRules.timeText(value),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        if (parsed != null) {
            IconButton(onClick = { onChange("") }) {
                Icon(Icons.Outlined.Close, contentDescription = "All day (no time)")
            }
        }
    }
    if (show) {
        val state = rememberTimePickerState(
            initialHour = parsed?.first ?: 9,
            initialMinute = parsed?.second ?: 0,
            is24Hour = android.text.format.DateFormat.is24HourFormat(androidx.compose.ui.platform.LocalContext.current)
        )
        GlassDialog(
            onDismissRequest = { show = false },
            title = { Text(label.substringBefore(" (")) },
            text = { TimePicker(state = state) },
            confirmButton = {
                TextButton(onClick = {
                    onChange(String.format(Locale.US, "%02d:%02d", state.hour, state.minute))
                    show = false
                }) { Text("OK") }
            },
            dismissButton = {
                Row {
                    TextButton(onClick = { onChange(""); show = false }) { Text("All day") }
                    TextButton(onClick = { show = false }) { Text("Cancel") }
                }
            }
        )
    }
}

/** Several times of day, each picked with its own time picker and removable. Text that cannot be read is shown, never guessed. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun TimesField(label: String, value: String, onChange: (String) -> Unit) {
    var show by remember { mutableStateOf(false) }
    val parsed = com.familyhub.app.health.TimeText.parse(value)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
        Text(label, style = MaterialTheme.typography.bodySmall)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            parsed.times.forEach { (h, m) ->
                val text = com.familyhub.app.health.TimeText.format(h, m)
                AssistChip(
                    onClick = { onChange(com.familyhub.app.health.TimeText.canonical(parsed.times - (h to m))) },
                    label = { Text(text) },
                    trailingIcon = { Icon(Icons.Outlined.Close, contentDescription = "Remove $text", modifier = Modifier.size(16.dp)) }
                )
            }
            OutlinedButton(onClick = { show = true }) { Text(if (parsed.times.isEmpty()) "Add a time" else "Add another time") }
        }
        if (!parsed.clean) {
            Text(
                "Not understood and not scheduled: " + parsed.unread.joinToString(", ") + ". Check the times above and add the right one with the picker, then save.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error
            )
            TextButton(onClick = { onChange(com.familyhub.app.health.TimeText.canonical(parsed.times)) }) { Text("Remove the unreadable text") }
        }
    }
    if (show) {
        val state = rememberTimePickerState(initialHour = 8, initialMinute = 0,
            is24Hour = android.text.format.DateFormat.is24HourFormat(androidx.compose.ui.platform.LocalContext.current))
        GlassDialog(
            onDismissRequest = { show = false },
            title = { Text("Add a time") },
            text = { TimePicker(state = state) },
            confirmButton = {
                TextButton(onClick = {
                    // Kept text that was not understood stays visible until the person removes it.
                    onChange(com.familyhub.app.health.TimeText.canonical(parsed.times + (state.hour to state.minute)) + if (parsed.clean) "" else ", " + parsed.unread.joinToString(", "))
                    show = false
                }) { Text("Add") }
            },
            dismissButton = { TextButton(onClick = { show = false }) { Text("Cancel") } }
        )
    }
}

/** Medicine times: each time has its own quantity (in the medicine's unit) and before/after-food instruction. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun DoseRowsField(
    times: String, qty: String, food: String, unit: String, asNeeded: Boolean,
    onTimes: (String) -> Unit, onRow: (Int, String?, String?) -> Unit
) {
    var show by remember { mutableStateOf(false) }
    val parsed = com.familyhub.app.health.TimeText.parse(times)
    val sorted = parsed.times.distinct().sortedWith(compareBy({ it.first }, { it.second }))
    val rows = com.familyhub.app.health.MedicineModel.lineUp(times, qty, food)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
        Text(if (asNeeded) "Times of day (not needed for an as-needed medicine)" else "Times of day, each with its own amount", style = MaterialTheme.typography.bodySmall)
        sorted.forEachIndexed { i, (h, m) ->
            val text = com.familyhub.app.health.TimeText.format(h, m)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                Text(text, modifier = Modifier.width(56.dp), fontWeight = FontWeight.SemiBold)
                GlassInputField(
                    value = rows.getOrNull(i)?.first.orEmpty(),
                    onValueChange = { s -> onRow(i, s.asciiDigits().filter { c -> c.isDigit() || c == '.' }, null) },
                    label = { Text("Amount ($unit)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                IconButton(onClick = { onTimes(com.familyhub.app.health.TimeText.canonical(sorted - (h to m))) }) {
                    Icon(Icons.Outlined.Close, contentDescription = "Remove $text")
                }
            }
            val cur = rows.getOrNull(i)?.second.orEmpty()
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                listOf("" to "Any time", "Before food" to "Before food", "After food" to "After food", "With food" to "With food").forEach { (v, l) ->
                    GlassFilterChip(selected = cur == v, onClick = { onRow(i, null, v) }, label = { Text(l) })
                }
            }
        }
        OutlinedButton(onClick = { show = true }) { Text(if (sorted.isEmpty()) "Add a time" else "Add another time") }
        if (!parsed.clean) {
            Text(
                "Not understood and not scheduled: " + parsed.unread.joinToString(", ") + ". Remove it and add the right time with the picker, then save.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error
            )
            TextButton(onClick = { onTimes(com.familyhub.app.health.TimeText.canonical(parsed.times)) }) { Text("Remove the unreadable text") }
        }
        if (rows.any { it.first.isBlank() } && rows.any { it.first.isNotBlank() }) {
            Text("Enter an amount for every time, or clear them all.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
        } else if (rows.isNotEmpty() && rows.all { it.first.isBlank() }) {
            Text("No amounts entered: the app counts one $unit per dose.", style = MaterialTheme.typography.bodySmall)
        }
    }
    if (show) {
        val state = rememberTimePickerState(initialHour = 8, initialMinute = 0,
            is24Hour = android.text.format.DateFormat.is24HourFormat(androidx.compose.ui.platform.LocalContext.current))
        GlassDialog(
            onDismissRequest = { show = false },
            title = { Text("Add a time") },
            text = { TimePicker(state = state) },
            confirmButton = {
                TextButton(onClick = {
                    onTimes(com.familyhub.app.health.TimeText.canonical(sorted + (state.hour to state.minute)) + if (parsed.clean) "" else ", " + parsed.unread.joinToString(", "))
                    show = false
                }) { Text("Add") }
            },
            dismissButton = { TextButton(onClick = { show = false }) { Text("Cancel") } }
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DateField(label: String, value: Long?, required: Boolean, onChange: (Long?) -> Unit) {
    var show by remember { mutableStateOf(false) }
    val fmt = remember { SimpleDateFormat("dd MMM yyyy", Locale.getDefault()) }
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        OutlinedButton(onClick = { show = true }, modifier = Modifier.weight(1f)) {
            Text(
                text = if (value != null) "$label: ${fmt.format(Date(value))}" else "$label: not set",
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        if (!required && value != null) {
            IconButton(onClick = { onChange(null) }) {
                Icon(Icons.Outlined.Close, contentDescription = "Clear date")
            }
        }
    }
    if (show) {
        val state = rememberDatePickerState(initialSelectedDateMillis = value)
        DatePickerDialog(
            onDismissRequest = { show = false },
            confirmButton = {
                TextButton(onClick = {
                    val picked = state.selectedDateMillis
                    if (picked != null) onChange(localNoon(picked))
                    show = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { show = false }) { Text("Cancel") } }
        ) {
            DatePicker(state = state)
        }
    }
}

/** A picture kept with the record (a receipt or payment proof), saved on this phone. */
@Composable
internal fun PhotoField(label: String, value: String?, onChange: (String?) -> Unit) {
    val context = LocalContext.current
    val pick = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri != null) {
            // Saved as a file on this phone; the record keeps only its reference.
            val ref = com.familyhub.app.ui.common.LocalPhotos.save(context, uri)
            if (ref != null) onChange(ref) else Toast.makeText(context, "Could not read that picture", Toast.LENGTH_SHORT).show()
        }
    }
    val img = com.familyhub.app.ui.common.rememberPhoto(value)
    val elsewhere = img == null && com.familyhub.app.ui.common.LocalPhotos.isLocal(value)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = MaterialTheme.typography.labelLarge)
        if (elsewhere) Text(com.familyhub.app.ui.common.photoElsewhereText(), style = MaterialTheme.typography.bodySmall)
        Text("Pictures stay on this phone and are not uploaded. They are included in backup files.", style = MaterialTheme.typography.labelSmall)
        if (img != null) {
            androidx.compose.foundation.Image(
                bitmap = img, contentDescription = label,
                modifier = Modifier.fillMaxWidth().heightIn(max = 180.dp).clip(RoundedCornerShape(12.dp))
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { pick.launch("image/*") }) { Text(if (img == null && !elsewhere) "Add picture" else "Replace") }
            if (img != null || elsewhere) TextButton(onClick = { onChange(null) }) { Text("Remove") }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChoiceField(label: String, value: String, options: List<String>, onChange: (String) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { expanded = it }) {
        GlassInputField(
            value = value,
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
            modifier = Modifier.menuAnchor().fillMaxWidth()
        )
        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            options.forEach { o ->
                DropdownMenuItem(
                    text = { Text(o) },
                    onClick = {
                        onChange(o)
                        expanded = false
                    }
                )
            }
        }
    }
}

// ---------- who can see a record ----------

const val VIS_FAMILY = "Family"
const val VIS_PRIVATE = "Only me"

@Composable
private fun VisibilityPicker(value: String, onChange: (String) -> Unit) {
    Column {
        Text("Who can see this", style = MaterialTheme.typography.labelLarge)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GlassFilterChip(
                selected = value == VIS_FAMILY,
                onClick = { onChange(VIS_FAMILY) },
                label = { Text("Family") },
                leadingIcon = { Icon(Icons.Outlined.Groups, contentDescription = null, modifier = Modifier.size(16.dp)) }
            )
            GlassFilterChip(
                selected = value == VIS_PRIVATE,
                onClick = { onChange(VIS_PRIVATE) },
                label = { Text("Only me") },
                leadingIcon = { Icon(Icons.Outlined.Lock, contentDescription = null, modifier = Modifier.size(16.dp)) }
            )
        }
    }
}

/** Quick links under the Finance summary. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FinanceShortcuts(onOpen: (String) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        FinanceShortcutRegistry.items.forEach { (route, label) ->
            AssistChip(
                onClick = { onOpen(route) },
                label = { Text(label) },
                leadingIcon = {
                    Icon(
                        FinanceShortcutRegistry.icon(route),
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                }
            )
        }
    }
}


private const val VIEW_ONLY_TEXT = "You have view-only access here. Ask a family manager if you need to make changes."

/** Shown when a Family Admin set this section to None for the person. */
@Composable
fun NoAccessScreen(title: String, onBack: (() -> Unit)?) {
    Column(modifier = Modifier.fillMaxSize()) {
        com.familyhub.app.ui.common.ScreenTopBar(title = title, onBack = onBack)
        Column(
            modifier = Modifier.fillMaxSize().padding(32.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(Icons.Outlined.Lock, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(44.dp))
            Spacer(modifier = Modifier.height(12.dp))
            Text("No access", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
            Text(
                "A family manager has not given you access to $title. Ask them if you need it.",
                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
            )
        }
    }
}
