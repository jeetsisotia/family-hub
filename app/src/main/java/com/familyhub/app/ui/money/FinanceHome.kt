@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.familyhub.app.ui.money

import com.familyhub.app.ui.common.asciiDigits
import com.familyhub.app.core.theme.GlassBottomSheet
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassFilterChip
import com.familyhub.app.core.theme.GlassInputField
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.SegmentedControl
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.FinanceMonth
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.MerchantRules
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import com.familyhub.app.ui.home.Space
import com.familyhub.app.ui.hub.homeSpaceFilter
import com.familyhub.app.ui.hub.spaceFilter
import com.familyhub.app.ui.modules.FinanceModule
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.financeCategories
import com.familyhub.app.ui.modules.localNoon
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.noonToday
import com.familyhub.app.ui.modules.num
import com.familyhub.app.ui.modules.str
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.UUID

// ---------- categories ----------

/** Built-in income categories (spending ones are [financeCategories] without Salary). */
val incomeCategories = listOf("Salary", "Business", "Interest", "Rent received", "Gift", "Other")
val spendingCategories: List<String> get() = financeCategories.filter { it != "Salary" }

/** A custom category: its name, emoji and whether it is for spending, income or both. */
data class CustomCategory(val rec: Rec, val name: String, val emoji: String, val kind: String)

fun customCategories(items: List<Rec>): List<CustomCategory> =
    items.filter { it.str("type") == "category" && !it.bool("isDeleted") && it.str("parent").let { p -> p.isBlank() || p == "None" } }
        .map { CustomCategory(it, it.str("title").trim(), it.str("emoji").trim(), it.str("kind").ifBlank { "Spending" }) }
        .filter { it.name.isNotBlank() }
        // The family's own order (set with the arrows in Categories); categories never moved keep their old order.
        .withIndex().sortedWith(compareBy({ (it.value.rec["order"] as? Number)?.toInt() ?: Int.MAX_VALUE }, { it.index })).map { it.value }

/** Categories offered for a kind: built-in first, then the family's own. */
fun categoriesFor(items: List<Rec>, kind: FinanceMonth.Kind): List<String> {
    val builtIn = if (kind == FinanceMonth.Kind.INCOME) incomeCategories else spendingCategories
    val own = customCategories(items).filter {
        val k = it.kind.lowercase()
        k == "both" || (kind == FinanceMonth.Kind.INCOME && k == "income") || (kind == FinanceMonth.Kind.EXPENSE && k != "income")
    }.map { it.name }
    return (builtIn + own).distinctBy { FinanceMonth.normName(it) }
}

/** A round badge: the custom emoji if the category has one, otherwise the built-in icon. */
@Composable
fun CategoryBadge(name: String, items: List<Rec>, size: Int = 34) {
    val emoji = remember(name, items) {
        customCategories(items).firstOrNull { FinanceMonth.normName(it.name) == FinanceMonth.normName(name) }?.emoji.orEmpty()
    }
    Box(
        modifier = Modifier.size(size.dp).clip(CircleShape).background(categoryColor(name).copy(alpha = 0.18f)),
        contentAlignment = Alignment.Center
    ) {
        if (emoji.isNotBlank()) Text(emoji, fontSize = (size * 0.5f).sp)
        else Icon(categoryIcon(name), contentDescription = null, tint = categoryColor(name), modifier = Modifier.size((size * 0.55f).dp))
    }
}

// ---------- shared pieces ----------

private val Green = Color(0xFF34C759)
private val Red = Color(0xFFFF453A)

/** Source filter value for entries with no card or account (cash is not counted as untagged). */
private const val UNTAGGED = "\u0000untagged"

private fun rupees(p: Long) = inr(Ledger.rupees(p))

private fun monthTitle(r: FinanceMonth.Range) = SimpleDateFormat("MMMM yyyy", Locale.getDefault()).format(Date(r.from))

@Composable
private fun MonthBar(offset: Int, onChange: (Int) -> Unit, label: String) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        IconButton(onClick = { onChange(offset - 1) }) { Icon(Icons.Outlined.ChevronLeft, contentDescription = "Previous month") }
        Text(label, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        IconButton(onClick = { onChange(offset + 1) }, enabled = offset < 0) { Icon(Icons.Outlined.ChevronRight, contentDescription = "Next month") }
    }
}

@Composable
private fun SectionHeader(title: String, action: String? = null, onAction: (() -> Unit)? = null) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(start = 4.dp)) {
        Text(title.uppercase(), style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f), modifier = Modifier.weight(1f))
        if (action != null && onAction != null) TextButton(onClick = onAction, contentPadding = PaddingValues(horizontal = 8.dp)) { Text(action) }
    }
}

/** One compact transaction line: badge, title, category and date, amount (green for income). */
@Composable
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
private fun TxLine(r: Rec, items: List<Rec>, selected: Boolean? = null, onLongClick: (() -> Unit)? = null, onClick: () -> Unit) {
    val type = Ledger.type(r)
    val income = type == "INCOME"
    val date = r.lng("dateMillis")?.let { SimpleDateFormat("d MMM", Locale.getDefault()).format(Date(it)) }.orEmpty()
    val cat = FinanceMonth.categoryOf(r)
    Row(
        modifier = Modifier.fillMaxWidth()
            .combinedClickable(onClick = onClick, onLongClick = onLongClick)
            .background(if (selected == true) MaterialTheme.colorScheme.primary.copy(alpha = 0.10f) else Color.Transparent)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (selected != null) {
            Icon(
                if (selected) Icons.Outlined.CheckCircle else Icons.Outlined.RadioButtonUnchecked,
                contentDescription = if (selected) "Selected" else "Not selected",
                tint = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.4f),
                modifier = Modifier.padding(end = 8.dp)
            )
        }
        CategoryBadge(if (type in setOf("TRANSFER", "CARD_PAYMENT")) "Transfer" else cat, items)
        Spacer(modifier = Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(r.str("title").ifBlank { cat }, maxLines = 1, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.Medium)
            Text(
                listOf(if (type in setOf("EXPENSE", "INCOME")) cat else type.lowercase().replace('_', ' ').replaceFirstChar { it.uppercase() },
                    r.str("card").takeIf { it.isNotBlank() && it != "None" } ?: r.str("account").takeIf { it.isNotBlank() && it != "None" }, date)
                    .filterNotNull().filter { it.isNotBlank() }.joinToString(" · "),
                style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
            )
        }
        val amt = Ledger.transactionDisplayAmount(r)
        Text((if (income) "+" else "") + inr(amt), fontWeight = FontWeight.SemiBold, color = if (income) Green else Color.Unspecified,
            style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"))
    }
}

/** Opens the existing detail sheet (refunds, merchant rules, mark paid) and the shared form for editing. */
@Composable
internal fun TransactionDetails(env: AppEnv, opened: Rec, all: List<Rec>, onDismiss: () -> Unit, onEdit: (Rec) -> Unit) {
    // The sheet stays open after a change, so it follows the stored entry: the next change starts from what is saved now.
    val rec = Ledger.scopedRecord(all, Ledger.id(opened), Ledger.isPersonal(opened)) ?: opened
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var confirmDelete by remember { mutableStateOf(false) }
    // Three outcomes are never confused (W2): ACCEPTED (the server confirmed: the sheet closes), PENDING (the change is
    // saved on this phone but the server has not answered yet: said so, no success claimed, no second delete offered),
    // and REFUSED (the server said no: reason shown with Retry, or a notice if the sheet was already closed).
    var deleting by remember { mutableStateOf(false) }
    var deletePending by remember { mutableStateOf(false) }
    var deleteError by remember { mutableStateOf<String?>(null) }
    var changedMeanwhile by remember { mutableStateOf(false) }   // this sheet shows an old copy: Retry could never work
    var sheetGone by remember { mutableStateOf(false) }
    androidx.compose.runtime.DisposableEffect(Unit) { onDispose { sheetGone = true } }
    fun refused(e: Exception) {
        val msg = "Could not delete: " + (e.message?.takeIf { it.isNotBlank() } ?: "the server refused the change.") + " Nothing was removed."
        deleting = false; deletePending = false; changedMeanwhile = e is com.familyhub.app.money.LoanPayments.ChangedMeanwhile
        deleteError = msg
    }
    fun runDelete() {
        if (deleting || deletePending) return   // one delete at a time: no duplicate retry while one is in flight
        deleting = true; deleteError = null
        // Remembered on the phone until the server answers, so a refusal that arrives after the app was killed is still reported.
        val marker = PendingDeletes.Item(env.familyId, env.uid, rec["id"] as? String ?: "", rec[com.familyhub.app.data.remote.PRIVATE_FLAG] == true, rec.str("title"))
        if (marker.docId.isEmpty() || !PendingDeletes.add(ctx, marker)) {
            deleting = false
            deleteError = "This delete is already being checked. Close the sheet and wait for its result."
            changedMeanwhile = true
            return
        }
        // runCatching keeps a refusal inside the result: a failed async would otherwise cancel the whole screen scope.
        val write = env.scope.async { runCatching { env.repo.setFieldScoped(env.familyId, env.uid, "expenses", rec, "isDeleted", true) } }
        env.scope.launch {
            try {
                // The write reaches the local cache at once; only the server's answer counts as "deleted".
                val answered = kotlinx.coroutines.withTimeoutOrNull(8_000) { write.await().getOrThrow(); true }
                if (answered == true) { PendingDeletes.remove(ctx, marker); deleting = false; confirmDelete = false; onDismiss(); return@launch }
                // No answer yet (offline or slow): keep waiting in the background, tell the user the truth meanwhile.
                deleting = false; deletePending = true
                write.await().getOrThrow()
                PendingDeletes.remove(ctx, marker)
                deletePending = false
                if (!sheetGone) { confirmDelete = false; onDismiss() }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                if (sheetGone || !confirmDelete) {
                    deleting = false; deletePending = false
                    PendingDeletes.markRefused(ctx, marker)
                } else { PendingDeletes.remove(ctx, marker); refused(e) }
            }
        }.invokeOnCompletion { PendingDeletes.release(marker) }
    }
    if (confirmDelete) {
        GlassDialog(
            onDismissRequest = { if (!deleting) { confirmDelete = false; deleteError = null } },
            title = { Text(when { deleteError != null -> "Delete failed"; deleting -> "Deleting…"; deletePending -> "Waiting to sync"; else -> "Delete this entry?" }) },
            text = {
                Text(
                    when {
                        deleteError != null -> deleteError!!
                        deleting -> "Deleting…"
                        deletePending -> "The delete is saved on this phone but the server has not confirmed it yet (you may be offline). " +
                            "It finishes when you are back online. If the server refuses it, the entry comes back and you are told."
                        else -> "It moves to Recently deleted (Settings → Data & backup), where it can be restored."
                    },
                    color = if (deleteError != null) Red else Color.Unspecified
                )
            },
            confirmButton = {
                if (deletePending || changedMeanwhile) TextButton(onClick = { confirmDelete = false; onDismiss() }) { Text("Close") }
                else TextButton(enabled = !deleting, onClick = { runDelete() }) { Text(if (deleteError != null) "Retry" else "Delete", color = Red) }
            },
            dismissButton = {
                if (!deletePending && !changedMeanwhile) TextButton(enabled = !deleting, onClick = { confirmDelete = false; deleteError = null }) { Text("Cancel") }
            }
        )
    }
    val statusScope = rememberCoroutineScope()
    var selectedPostingStatus by remember(env.uid, env.familyId, Ledger.scopedKey(rec)) {
        mutableStateOf<Ledger.PostingStatus?>(null)
    }
    var statusBusy by remember { mutableStateOf(false) }
    var statusError by remember { mutableStateOf("") }
    selectedPostingStatus?.let { status ->
        AlertDialog(
            onDismissRequest = { if (!statusBusy) selectedPostingStatus = null },
            title = { Text("Mark transaction " + status.title.lowercase(Locale.ROOT) + "?") },
            text = {
                Text(statusError.ifBlank {
                    if (status == Ledger.PostingStatus.POSTED) "A posted transaction can affect balances and spending."
                    else "This transaction stays in your history and stops affecting balances and spending."
                })
            },
            confirmButton = { TextButton(enabled = !statusBusy, onClick = {
                statusBusy = true
                statusError = ""
                statusScope.launch {
                    try {
                        env.repo.setPostingStatus(env.familyId, env.uid, rec, status)
                        selectedPostingStatus = null
                        onDismiss()
                    } catch (cancelled: kotlinx.coroutines.CancellationException) {
                        throw cancelled
                    } catch (failure: Exception) {
                        statusError = failure.message ?: "Could not change posting status."
                    } finally { statusBusy = false }
                }
            }) { Text("Save status") } },
            dismissButton = { TextButton(onClick = { selectedPostingStatus = null }, enabled = !statusBusy) { Text("Cancel") } }
        )
    }
    val statementSource by key(env.uid, env.familyId, Ledger.scopedKey(rec)) {
        produceState<com.familyhub.app.data.remote.RecordRepository.OriginalStatement?>(null, rec["hasStatementSource"]) {
            if (rec["hasStatementSource"] == true) {
                value = runCatching { env.repo.statementSource(env.uid, env.familyId, rec) }.getOrNull()
            }
        }
    }
    val undoSettlement = rec["statementSettlementCorrected"] == true
    val settlementLabel = if (undoSettlement) "Restore as expense" else "Correct to card payment"
    val settlementEligible = (Ledger.isPersonal(rec) || canEditMoney(env)) && statementSource?.let {
        com.familyhub.app.money.StatementImport.legacySettlementChange(rec, it.narration, undoSettlement) != null
    } == true
    var confirmSettlement by remember(env.uid, env.familyId, Ledger.scopedKey(rec)) { mutableStateOf(false) }
    if (confirmSettlement) {
        AlertDialog(
            onDismissRequest = { if (!statusBusy) confirmSettlement = false },
            title = { Text(settlementLabel) },
            text = { Text(statusError.ifBlank {
                if (undoSettlement) "This payment will count as an expense again. Its original amount and bank account are retained."
                else "This payment will be removed from spending. Its original amount and bank account are retained."
            }) },
            confirmButton = { TextButton(enabled = !statusBusy && settlementEligible, onClick = {
                statusBusy = true
                statusScope.launch {
                    try {
                        env.repo.correctStatementSettlement(env.familyId, env.uid, rec, undoSettlement)
                        confirmSettlement = false
                        onDismiss()
                    } catch (cancelled: kotlinx.coroutines.CancellationException) {
                        throw cancelled
                    } catch (failure: Exception) {
                        statusError = failure.message ?: "Could not correct this payment."
                    } finally {
                        statusBusy = false
                    }
                }
            }) { Text("Confirm") } },
            dismissButton = { TextButton(enabled = !statusBusy, onClick = { confirmSettlement = false }) { Text("Cancel") } }
        )
    }
    var showNotes by remember(env.uid, env.familyId, Ledger.scopedKey(rec)) { mutableStateOf(false) }
    if (showNotes) {
        TransactionNotesDialog(env, rec) { showNotes = false }
    }
    TransactionSheet(
        rec = rec,
        statementSource = statementSource?.display,
        statementCorrectionLabel = settlementLabel.takeIf { settlementEligible },
        onStatementCorrection = {
            statusError = ""
            confirmSettlement = true
        },
        onPostingStatus = if (Ledger.isPersonal(rec) || canEditMoney(env)) { status ->
            statusError = ""
            selectedPostingStatus = status
        } else null,
        onPrivateNotes = { showNotes = true },
        originalOwnerUid = env.uid,
        originalFamilyId = env.familyId,
        all = all,
        onDismiss = onDismiss,
        onEdit = { onDismiss(); onEdit(rec) },
        onSet = { r, f -> env.scope.launch { try { env.repo.setFieldsScoped(env.familyId, env.uid, "expenses", r, f) } catch (e: Exception) { android.widget.Toast.makeText(ctx, "Not saved: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() } } },
        // D08: the EMI link changes the bank payment and the entry it replaces together, in one batch.
        writeMany = { changes -> env.repo.commitReviewedCategories(env.familyId, env.uid, changes) },
        onSetMany = { changes ->
            env.scope.launch {
                try { env.repo.setFieldsMany(env.familyId, env.uid, "expenses", changes) }
                catch (e: Exception) { android.widget.Toast.makeText(ctx, "Not linked: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() }
            }
        },
        onLinkRenewal = { payment, selection ->
            env.scope.launch {
                try {
                    env.repo.linkRenewal(env.familyId, env.uid, payment, selection, all)
                    onDismiss()
                } catch (e: Exception) {
                    android.widget.Toast.makeText(ctx, e.message ?: "Could not link this renewal. Try again online.", android.widget.Toast.LENGTH_LONG).show()
                }
            }
        },
        onUnlinkRenewal = { payment ->
            env.scope.launch {
                try {
                    env.repo.unlinkImportedRenewal(env.familyId, env.uid, payment)
                    onDismiss()
                } catch (e: Exception) {
                    android.widget.Toast.makeText(ctx, e.message ?: "Could not unlink this renewal.", android.widget.Toast.LENGTH_LONG).show()
                }
            }
        },
        onReleaseCredit = {
            env.scope.launch {
                try {
                    env.repo.releaseLoanCredit(env.familyId, env.uid, rec)
                    onDismiss()
                } catch (e: Exception) {
                    android.widget.Toast.makeText(ctx, e.message ?: "Could not change this credit. Try again online.", android.widget.Toast.LENGTH_LONG).show()
                }
            }
        },
        onRefund = { purchase, credit, unlink ->
            env.scope.launch {
                try {
                    env.repo.applyRefund(env.familyId, env.uid, purchase, credit, unlink)
                    onDismiss()
                } catch (e: Exception) {
                    android.widget.Toast.makeText(ctx, e.message ?: "Refund change failed. Try again online.", android.widget.Toast.LENGTH_LONG).show()
                }
            }
        },
        categoryItems = env.data["items"].orEmpty(),
        byName = env.profile.name,
        // The sheet already asked "Delete this entry?" (TransactionSheet's own dialog). Asking again with a second, nearly
        // identical dialog made the first confirmation look ignored (QA W1, e2e run 48786198940: 5/5 taps). Start the delete
        // at once; the dialog below now only reports its outcome (Deleting…, Waiting to sync, Delete failed + Retry).
        onDelete = { confirmDelete = true; runDelete() },
        onRemember = { merchant, category ->
            env.scope.launch {
                try {
                    env.repo.saveScoped(
                        env.familyId, env.uid, "items",
                        mapOf("id" to MerchantRules.ruleId(merchant), PRIVATE_FLAG to true),
                        MerchantRules.ruleData(merchant, category, System.currentTimeMillis()), true
                    )
                } catch (e: Exception) { android.widget.Toast.makeText(ctx, "Rule not saved: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() }
            }
        }
    )
}

// ---------- dashboard ----------

/**
 * The Finance tab: month, balance, income and spending against last month, budget, top 5 categories and the
 * latest 5 entries. Accounts, cards, loans, dues, imports and categories open from the tiles.
 */
@Composable
fun FinanceDashboard(env: AppEnv) {
    val context = LocalContext.current
    val familyView by Space.family
    var offset by rememberSaveable { mutableIntStateOf(0) }
    var adding by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<Rec?>(null) }
    var open by remember { mutableStateOf<Rec?>(null) }
    val range = FinanceMonth.month(System.currentTimeMillis(), offset)
    val inSpace = remember(familyView, env.uid, env.profile.name, env.members) { env.spaceFilter(familyView) }
    val expenseRecords = env.data["expenses"].orEmpty()
    val itemRecords = env.data["items"].orEmpty()
    val expenses = remember(expenseRecords, inSpace) { expenseRecords.filter(inSpace) }
    val items = remember(itemRecords, inSpace) { itemRecords.filter(inSpace) }
    val v = remember(expenses, range.from) { FinanceMonth.view(expenses, range.from) }
    val budget = env.family.monthlyBudget

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            ScreenTopBar(title = "Finance", onBack = null, compact = true)
            val accIssues by key(items, expenses) {
                produceState(0) {
                    value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
                        runCatching {
                            com.familyhub.app.money.Accuracy.check(items, expenses).count { it.severity == 1 }
                        }.getOrDefault(0)
                    }
                }
            }
            LazyColumn(
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 96.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        SegmentedControl(listOf("Personal", "Family (shared)"), if (familyView) "Family (shared)" else "Personal", {
                            Space.set(context, it == "Family (shared)")
                        })
                        Text(
                            if (familyView) "Showing transactions shared with your family."
                            else "Showing your personal transactions.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 4.dp)
                        )
                    }
                }
                item { MonthBar(offset, { offset = it }, monthTitle(range)) }
                // Reconciliation and accounting checks for the selected space.
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth(), onClick = { env.navigate("accuracy") }) {
                        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.FactCheck, null, tint = Color(0xFFFF9F0A))
                            Spacer(Modifier.width(10.dp))
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text("Check for mistakes", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                                Text("Find payments that may need fixing.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (accIssues > 0) Text(accIssues.toString(), color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth(), strong = true) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Income minus expenses", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f))
                            Text("Difference between this month's income and spending.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(rupees(v.balance), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold,
                                color = if (v.balance < 0) Red else Color.Unspecified)
                            Row {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Income", style = MaterialTheme.typography.labelSmall)
                                    Text(rupees(v.income), fontWeight = FontWeight.SemiBold, color = Green)
                                    v.incomeChangePct?.let { Text(changeText(it, "last month"), style = MaterialTheme.typography.bodySmall) }
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Expenses", style = MaterialTheme.typography.labelSmall)
                                    Text(rupees(v.spent), fontWeight = FontWeight.SemiBold)
                                    v.spentChangePct?.let { Text(changeText(it, "last month"), style = MaterialTheme.typography.bodySmall,
                                        color = if (it > 0) Red else Green) }
                                }
                            }
                            if (v.refunds > 0) Text("Refunds of ${rupees(v.refunds)} lowered spending.", style = MaterialTheme.typography.bodySmall)
                            if (budget > 0) {
                                val spentR = Ledger.rupees(v.spent)
                                val frac = (spentR / budget).toFloat().coerceIn(0f, 1f)
                                HorizontalDivider(color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f))
                                Row(modifier = Modifier.fillMaxWidth().clickable { env.navigate("budget_planner") }) {
                                    Text("Budget ${inr(budget)}", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                                    Text(if (spentR <= budget) "${inr(budget - spentR)} left" else "${inr(spentR - budget)} over",
                                        style = MaterialTheme.typography.bodySmall, color = if (spentR > budget) Red else Color.Unspecified)
                                }
                                LinearProgressIndicator(progress = { frac }, modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)),
                                    color = if (spentR > budget) Red else if (frac > 0.8f) Color(0xFFFF9F0A) else Green)
                            }
                        }
                    }
                }
                item {
                    Button(onClick = { adding = true }, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Outlined.Add, contentDescription = null)
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Add transaction")
                    }
                }
                item { SectionHeader("Where your money goes", "See details") { env.navigate("insights") } }
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(vertical = 6.dp)) {
                            if (v.top.isEmpty()) Text("No spending this month.", modifier = Modifier.padding(12.dp))
                            val max = v.top.maxOfOrNull { it.second } ?: 1L
                            v.top.forEach { (cat, p) ->
                                Row(modifier = Modifier.fillMaxWidth().clickable {
                                    env.navigate("transactions_category:${if (familyView) "family" else "personal"}:$offset:${android.net.Uri.encode(cat)}")
                                }.padding(horizontal = 12.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically) {
                                    CategoryBadge(cat, items, 30)
                                    Spacer(modifier = Modifier.width(10.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Row {
                                            Text(cat, modifier = Modifier.weight(1f), maxLines = 1)
                                            Text(rupees(p), fontWeight = FontWeight.SemiBold)
                                        }
                                        LinearProgressIndicator(progress = { (p.toFloat() / max).coerceIn(0f, 1f) },
                                            modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)), color = categoryColor(cat))
                                    }
                                }
                            }
                        }
                    }
                }
                // Open the list in the space and month shown here (the same route the category rows use), so it holds exactly these entries.
                item { SectionHeader("Recent transactions", "View all") { env.navigate("transactions_category:${if (familyView) "family" else "personal"}:$offset:") } }
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(vertical = 4.dp)) {
                            if (v.latest.isEmpty()) Text("No transactions this month yet.", modifier = Modifier.padding(12.dp))
                            v.latest.forEach { r -> TxLine(r, items) { open = r } }
                        }
                    }
                }
                // The complete Money catalogue lives in Explore. This page stays a monthly overview.
            }
        }
    }
    open?.let { r -> TransactionDetails(env, r, expenses, { open = null }) { editing = it } }
    if (adding) TransactionForm(env, null, FinanceMonth.Kind.EXPENSE, privateByDefault = !familyView) { adding = false }
    editing?.let { r -> TransactionForm(env, r, if (Ledger.type(r) == "INCOME") FinanceMonth.Kind.INCOME else FinanceMonth.Kind.EXPENSE) { editing = null } }
}

private fun changeText(pct: Int, than: String): String = when {
    pct > 0 -> "▲ $pct% vs $than"
    pct < 0 -> "▼ ${-pct}% vs $than"
    else -> "Same as $than"
}

// ---------- transactions ----------

/**
 * One place for spending and income: Expenses | Income, This month / Last month / a custom range (or any month with
 * the arrows), search, a category filter, the category breakdown, and history grouped by day.
 */
@Composable
fun TransactionsScreen(
    envFromRoute: AppEnv,
    preset: String = "",
    initialCategory: String = "",
    initialOffset: Int = 0,
    dashboardFamily: Boolean? = null,
    openId: String = ""
) {
    // Opened from a notification on a cold start, this screen is composed while the records are still loading, and the
    // route above it was seen (on emulator evidence, e2e runs 48845872803 to 48857394840) not to be recomposed when they
    // arrive, so env.data stayed empty. The screen therefore follows the records itself. It is the same Firestore
    // listener the app already holds (shared by the SDK, no extra reads), and only this account's own records.
    val liveExpenses by key(openId, envFromRoute.uid, envFromRoute.familyId) {
        remember { if (openId.isBlank() || envFromRoute.uid.isBlank()) kotlinx.coroutines.flow.flowOf<List<Rec>?>(null)
                   else envFromRoute.repo.observeMerged(envFromRoute.familyId, envFromRoute.uid, "expenses") }
            .collectAsState(initial = null)
    }
    val env = remember(envFromRoute, liveExpenses) {
        val live = liveExpenses
        if (live == null) envFromRoute
        else envFromRoute.copy(data = envFromRoute.data + ("expenses" to LiveRecords.effective(envFromRoute.data["expenses"].orEmpty(), live)))
    }
    var kind by rememberSaveable { mutableStateOf(FinanceMonth.Kind.EXPENSE) }
    // Opened without a space (Latest > View all, search, shortcuts): follow the space chosen on Home / Finance, never the other one.
    val spaceNow = Space.family.value && env.familyId.isNotBlank()
    var familyView by rememberSaveable(env.uid, env.familyId) { mutableStateOf(dashboardFamily ?: spaceNow) }
    var offset by rememberSaveable { mutableIntStateOf(initialOffset) }
    var custom by remember { mutableStateOf<FinanceMonth.Range?>(null) }
    var pickRange by remember { mutableStateOf(false) }
    var query by rememberSaveable { mutableStateOf(if (dashboardFamily == null) com.familyhub.app.core.search.SearchSeed.take(env.uid, "transactions") else "") }
    var category by rememberSaveable { mutableStateOf(if (preset == "other") "Other" else initialCategory) }
    // D02: entries with no resolved category (Recategorize.uncategorised): blank, a deleted category, or Other filled
    // in by an import and never chosen. Other that a person chose is not one of them.
    var onlyUncat by rememberSaveable { mutableStateOf(preset == "uncategorised") }
    // D08: from the Accuracy check, only bank debits that may repeat an EMI saved here.
    var onlyEmiDoubles by rememberSaveable { mutableStateOf(preset == "emi_doubles") }
    // 2.2 drill-down: only the money back not yet linked to a purchase (it lowers "Total spent"), to open and link.
    var onlyBack by rememberSaveable { mutableStateOf(false) }
    var showBreakdown by rememberSaveable { mutableStateOf(true) }
    var open by remember { mutableStateOf<Rec?>(null) }
    var editing by remember { mutableStateOf<Rec?>(null) }
    // Opened from a notification: show that exact record once it has synced, only if this account can see it.
    var opened by rememberSaveable(openId) { mutableStateOf(false) }
    val target = if (openId.isBlank() || opened) null else env.data["expenses"].orEmpty().firstOrNull { it["id"] == openId && it["isDeleted"] != true }
    // The list behind follows the opened record's space, so it still shows the record once the sheet is closed
    // (an "Only me" SMS import opens Personal even when Family was the last space used).
    LaunchedEffect(target) { if (target != null) { open = target; opened = true; familyView = LiveRecords.familyViewFor(target) } }
    // If the record has not reached the on-screen list yet, read just that record (this account's own "Only me"
    // first, then the family's) so the notification still opens it. Nothing outside this account's access is read.
    LaunchedEffect(openId) {
        if (openId.isBlank()) return@LaunchedEffect
        kotlinx.coroutines.delay(4_000)
        if (opened) return@LaunchedEffect
        val rec = listOf(true, false).firstNotNullOfOrNull { private ->
            runCatching { env.repo.fetchOneFromServer(env.familyId, env.uid, "expenses", mapOf("id" to openId, com.familyhub.app.data.remote.PRIVATE_FLAG to private)) }.getOrNull()
        }
        if (!opened && rec != null && rec["isDeleted"] != true) { open = rec; opened = true; familyView = LiveRecords.familyViewFor(rec) }
    }
    if (openId.isNotBlank() && com.familyhub.app.BuildConfig.DEBUG) androidx.compose.runtime.SideEffect {
        android.util.Log.d("TxnOpen", "screen: expenses=${env.data["expenses"]?.size} opened=$opened open=${open != null}")
    }
    if (openId.isNotBlank() && com.familyhub.app.BuildConfig.DEBUG) LaunchedEffect(env.data["expenses"]?.size, env.uid, env.familyId) {
        android.util.Log.d("TxnOpen", "records=${env.data["expenses"]?.size} uidSet=${env.uid.isNotBlank()} family=${env.familyId.isNotBlank()} found=${target != null}")
    }
    var adding by remember { mutableStateOf(false) }
    var source by rememberSaveable { mutableStateOf(if (preset == "untagged") UNTAGGED else "") }
    var selected by remember(env.uid, env.familyId, familyView) { mutableStateOf(setOf<String>()) }
    var pickFor by remember(env.uid, env.familyId, familyView) { mutableStateOf(false) }
    var pickPaid by remember(env.uid, env.familyId, familyView) { mutableStateOf(false) }
    var plan by remember(env.uid, env.familyId, familyView) { mutableStateOf<Pair<com.familyhub.app.money.Recategorize.Plan, String>?>(null) }
    var lastChange by remember(env.uid, env.familyId) { mutableStateOf<Long?>(null) }
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val selecting = selected.isNotEmpty()
    androidx.activity.compose.BackHandler(enabled = selecting) { selected = emptySet() }
    val now = remember { System.currentTimeMillis() }
    var tagsOpen by remember(env.uid, env.familyId, familyView) { mutableStateOf(false) }
    var tag by remember(env.uid, env.familyId, familyView) { mutableStateOf("") }
    var tagAction by remember(env.uid, env.familyId, familyView) { mutableStateOf<Pair<List<Rec>, String?>?>(null) }
    var tagsRevision by remember { mutableIntStateOf(0) }
    val tagResult by key(env.uid, env.familyId, familyView) {
        produceState<Result<Map<Pair<Boolean, String>, List<String>>>?>(null, tagsOpen || tag.isNotBlank(), tagsRevision) {
            if (!tagsOpen && tag.isBlank()) return@produceState
            value = try {
                val private = if (!familyView) env.repo.transactionTags(env.familyId, env.uid, true) else emptyMap()
                val family = if (env.familyId.isNotBlank() && (familyView || dashboardFamily == null))
                    env.repo.transactionTags(env.familyId, env.uid, false) else emptyMap()
                Result.success(private + family)
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                Result.failure(error)
            }
        }
    }
    val tagged = tagResult?.getOrNull().orEmpty()
    val expenses = remember(env.data, familyView, env.uid, env.profile.name, env.members, dashboardFamily) {
        if (dashboardFamily == null) viewData(env, familyView)["expenses"].orEmpty()
        else env.data["expenses"].orEmpty().filter(env.spaceFilter(familyView))
    }
    val items = env.data["items"].orEmpty()
    // From an Accuracy check card (D02/D04): open over all time, so the list is exactly what the card counted.
    LaunchedEffect(preset) {
        if (preset.isNotBlank() && custom == null) {
            val first = env.data["expenses"].orEmpty().mapNotNull { (it["dateMillis"] as? Number)?.toLong() }.minOrNull() ?: now
            custom = FinanceMonth.Range(Ledger.startOfDay(first), Ledger.endOfDay(now))
        }
    }
    val range = custom ?: FinanceMonth.month(now, offset)
    val deletedCats = remember(items) { com.familyhub.app.money.Recategorize.deletedCategoryNames(items) }
    val isUntagged: (Rec) -> Boolean = { com.familyhub.app.money.Recategorize.untagged(it, items) }
    val all = remember(expenses, kind, range) { FinanceMonth.list(expenses, kind, range.from, range.to) }
    val sources = remember(all) { com.familyhub.app.money.Recategorize.sources(all).take(8) }
    // D04: the same rule as the Accuracy check (no saved account or card matches it, not cash).
    val untagged = remember(all, items) { all.count(isUntagged) }
    val uncatCount = remember(all, deletedCats) { all.count { com.familyhub.app.money.Recategorize.uncategorised(it, deletedCats) } }
    val doubleIds = remember(expenses, onlyEmiDoubles) {
        if (!onlyEmiDoubles) emptySet() else com.familyhub.app.money.EmiLink.possibleDoubles(expenses).flatMap { listOf(it.first.str("id"), it.second.str("id")) }.toSet()
    }
    // UAT build 244 (D02): one filtered set feeds the total, the entry count, the breakdown and the list, so the
    // breakdown never shows categories the filter has left out. The category tap narrows the list only.
    val scoped = remember(expenses, kind, range, query, source, onlyUncat, items, doubleIds, tag, tagged, onlyBack) {
        if (onlyBack) FinanceMonth.moneyBack(expenses, range.from, range.to) else
        FinanceMonth.list(expenses, kind, range.from, range.to, query)
            .filter { source.isBlank() || (if (source == UNTAGGED) isUntagged(it)
                else com.familyhub.app.money.Recategorize.sourceOf(it).equals(source, true)) }
            .filter { !onlyUncat || com.familyhub.app.money.Recategorize.uncategorised(it, deletedCats) }
            .filter { !onlyEmiDoubles || it.str("id") in doubleIds }
            .filter { entry -> tag.isBlank() || tagged[Ledger.scopedKey(entry)].orEmpty().any { it.equals(tag, true) } }
    }
    val list = remember(scoped, category, dashboardFamily) {
        if (category.isBlank()) scoped else scoped.filter {
            val label = it.str("category").trim().ifBlank { "Other" }
            if (dashboardFamily != null) label == category.trim()
            else FinanceMonth.normName(label) == FinanceMonth.normName(category)
        }
    }
    // Money back is counted as the amount received; everything else as the tab (spending after own refunds, or income).
    val shownKind = if (onlyBack) FinanceMonth.Kind.INCOME else kind
    val breakdown = remember(scoped, shownKind) { FinanceMonth.breakdown(scoped, shownKind) }
    val days = remember(list) { FinanceMonth.byDay(list) }
    val fmtDay = remember { SimpleDateFormat("EEE, d MMM", Locale.getDefault()) }
    val fmtShort = remember { SimpleDateFormat("d MMM", Locale.getDefault()) }
    val label = custom?.let { fmtShort.format(Date(it.from)) + " – " + fmtShort.format(Date(it.to)) } ?: monthTitle(range)

    val tagStatus = remember(env.uid, env.familyId, familyView) { mutableStateOf("") }
    tagAction?.let { (entries, previous) ->
        ManageTransactionTagDialog(env, entries, previous, onDismiss = { tagAction = null }) { changed ->
            tagsRevision++
            if (previous != null) tag = ""
            tagStatus.value = "Updated tags on " + changed + if (changed == 1) " transaction." else " transactions."
            selected = emptySet()
        }
    }
    Column(modifier = Modifier.fillMaxSize()) {
        if (selecting) {
            ScreenTopBar(title = "${selected.size} selected", onBack = { selected = emptySet() }, compact = true) {
                TextButton(onClick = { selected = selected + list.map { Ledger.instrumentRouteKey(it) } }) { Text("All") }
                TextButton(onClick = { pickPaid = true }) { Text("Paid from") }
                TextButton(onClick = { tagAction = (expenses.filter { Ledger.instrumentRouteKey(it) in selected } to null) }) { Text("Tag") }
                TextButton(onClick = { pickFor = true }) { Text("Category", fontWeight = FontWeight.SemiBold) }
            }
        } else ScreenTopBar(title = "Transactions", onBack = env.onBack, compact = true) {
            IconButton(onClick = { adding = true }) { Icon(Icons.Outlined.Add, contentDescription = "Add transaction") }
        }
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 48.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            item {
                SegmentedControl(listOf("Expenses", "Income"), if (kind == FinanceMonth.Kind.EXPENSE) "Expenses" else "Income", {
                    kind = if (it == "Income") FinanceMonth.Kind.INCOME else FinanceMonth.Kind.EXPENSE; onlyBack = false
                    category = ""
                })
            }
            item {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.horizontalScroll(rememberScrollState())
                ) {
                    GlassFilterChip(selected = custom == null && offset == 0, onClick = { custom = null; offset = 0 }, label = { Text("This month", maxLines = 1) })
                    GlassFilterChip(selected = custom == null && offset == -1, onClick = { custom = null; offset = -1 }, label = { Text("Last month", maxLines = 1) })
                    GlassFilterChip(selected = custom != null, onClick = { pickRange = true }, label = { Text("Dates…", maxLines = 1) })
                    GlassFilterChip(selected = familyView, onClick = { familyView = !familyView }, label = { Text("Family", maxLines = 1) })
                }
            }
            if (custom == null) item { MonthBar(offset, { offset = it }, label) }
            else item { Text(label, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 4.dp)) }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth(), strong = true) {
                    Row(modifier = Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(if (onlyBack) "Money back not yet linked" else if (kind == FinanceMonth.Kind.EXPENSE) "Total spent" else "Total income", style = MaterialTheme.typography.labelMedium)
                            // Unfiltered spending matches Finance home: money back not yet linked to its purchase lowers it.
                            val whole = !onlyBack && kind == FinanceMonth.Kind.EXPENSE && category.isBlank() && query.isBlank() && source.isBlank() &&
                                !onlyUncat && !onlyEmiDoubles && tag.isBlank()
                            val spent = if (whole) FinanceMonth.spent(list, expenses, range.from, range.to) else null
                            Text(rupees(spent?.net ?: FinanceMonth.total(list, shownKind)), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold,
                                color = if (shownKind == FinanceMonth.Kind.INCOME) Green else Color.Unspecified)
                            Text("${list.size} " + if (list.size == 1) "entry" else "entries", style = MaterialTheme.typography.bodySmall)
                            if (spent != null && spent.unlinkedRefunds > 0) Text(
                                "${rupees(spent.gross)} spent − ${rupees(spent.unlinkedRefunds)} money back not yet linked to a purchase. Show it",
                                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.clickable(onClickLabel = "Show money back not yet linked") { onlyBack = true; category = "" }
                            )
                        }
                        TextButton(onClick = { showBreakdown = !showBreakdown }) { Text(if (showBreakdown) "Hide breakdown" else "Breakdown") }
                    }
                }
            }
            item {
                GlassInputField(
                    value = query, onValueChange = { query = it }, singleLine = true,
                    placeholder = { Text("Search name, shop, amount") },
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
                    trailingIcon = { if (query.isNotEmpty()) IconButton(onClick = { query = "" }) { Icon(Icons.Outlined.Close, contentDescription = "Clear") } },
                    shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()
                )
            }
            item {
                TextButton(onClick = { tagsOpen = true; tagsRevision++ }) {
                    Text(if (tag.isBlank()) "Filter by private tag" else "Private tag: " + tag)
                }
                if (tag.isNotBlank()) {
                    TextButton(onClick = {
                        val records = expenses.filter { tagged[Ledger.scopedKey(it)].orEmpty().any { label -> label.equals(tag, true) } }
                        tagAction = records to tag
                    }) { Text("Rename or merge tag") }
                }
                if (tagStatus.value.isNotBlank()) Text(tagStatus.value, style = MaterialTheme.typography.bodySmall)
            }
            if (onlyBack) item {
                Column {
                    GlassFilterChip(selected = true, onClick = { onlyBack = false }, label = { Text("Money back not yet linked  ✕") })
                    Text("Open an entry and link it to its purchase: the purchase then shows its refund and this list gets shorter. Total spent already counts it.",
                        style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(horizontal = 4.dp))
                }
            }
            if (onlyUncat || uncatCount > 0 || onlyEmiDoubles) item {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                    if (onlyUncat || uncatCount > 0) GlassFilterChip(selected = onlyUncat, onClick = { onlyUncat = !onlyUncat },
                        label = { Text("Needs a category ($uncatCount)") })
                    if (onlyEmiDoubles) GlassFilterChip(selected = true, onClick = { onlyEmiDoubles = false },
                        label = { Text("EMI counted twice  ✕") })
                }
            }
            if (onlyUncat && list.isNotEmpty()) item {
                Text("Tap an entry and choose its category, or touch and hold to select several. Each one leaves this list as soon as it has a category.",
                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(horizontal = 4.dp))
            }
            if (onlyEmiDoubles && list.isNotEmpty()) item {
                Text("Open the bank debit and choose Link to loan EMI. It becomes the EMI payment and the entry saved in SARAH AI stops counting.",
                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(horizontal = 4.dp))
            }
            if (sources.size > 1 || source.isNotBlank() || untagged > 0) item {
                androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    item { GlassFilterChip(selected = source.isBlank(), onClick = { source = "" }, label = { Text("All accounts") }) }
                    if (untagged > 0) item { GlassFilterChip(selected = source == UNTAGGED, onClick = { source = if (source == UNTAGGED) "" else UNTAGGED }, label = { Text("Not tagged ($untagged)") }) }
                    items(sources) { a -> GlassFilterChip(selected = source.equals(a, true), onClick = { source = if (source.equals(a, true)) "" else a }, label = { Text(a, maxLines = 1) }) }
                }
            }
            lastChange?.let { at ->
                item {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp)) {
                        Text("Category changed.", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                        TextButton(onClick = {
                            CategoryAudit.list(ctx, CategoryAudit.key(env.uid, env.familyId)).firstOrNull { it.at == at }?.let { undoCategoryChange(env, ctx, it) }
                            lastChange = null
                        }) { Text("Undo") }
                    }
                }
            }
            if (!selecting && list.isNotEmpty()) item {
                Text("Tip: touch and hold an entry to select several and change their category.",
                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(horizontal = 4.dp),
                    color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.55f))
            }
            if (showBreakdown && breakdown.isNotEmpty()) {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(vertical = 4.dp)) {
                            breakdown.forEach { (cat, p, pct) ->
                                val sel = category.equals(cat, true)
                                Row(
                                    modifier = Modifier.fillMaxWidth().clickable { category = if (sel) "" else cat }
                                        .background(if (sel) MaterialTheme.colorScheme.primary.copy(alpha = 0.10f) else Color.Transparent)
                                        .padding(horizontal = 12.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    CategoryBadge(cat, items, 28)
                                    Spacer(modifier = Modifier.width(10.dp))
                                    Text(cat, modifier = Modifier.weight(1f), maxLines = 1)
                                    Text("$pct%", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(end = 10.dp))
                                    Text(rupees(p), fontWeight = FontWeight.SemiBold)
                                }
                            }
                            Text(if (category.isBlank()) "Tap a category to show only it." else "Showing $category. Tap it again to show all.",
                                style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
                        }
                    }
                }
            } else if (category.isNotBlank()) {
                item {
                    AssistChip(onClick = { category = "" }, label = { Text("$category  ✕") })
                }
            }
            if (days.isEmpty()) {
                item {
                    Text(
                        if (query.isNotBlank() || category.isNotBlank()) "Nothing matches." else "No entries for this period.",
                        modifier = Modifier.fillMaxWidth().padding(24.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center
                    )
                }
            }
            days.forEach { (day, rows) ->
                item(key = "d$day") {
                    Row(modifier = Modifier.fillMaxWidth().padding(start = 4.dp, top = 6.dp)) {
                        Text(fmtDay.format(Date(day)), style = MaterialTheme.typography.labelMedium, modifier = Modifier.weight(1f),
                            color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f))
                        Text(rupees(FinanceMonth.total(rows, shownKind)), style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f))
                    }
                }
                item(key = "g$day") {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(vertical = 2.dp)) {
                            rows.forEach { r ->
                                val id = Ledger.instrumentRouteKey(r)
                                TxLine(
                                    r, items,
                                    selected = if (selecting) id in selected else null,
                                    onLongClick = { selected = if (id in selected) selected - id else selected + id }
                                ) {
                                    if (selecting) selected = if (id in selected) selected - id else selected + id else open = r
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    if (pickRange) {
        val state = rememberDateRangePickerState(
            initialSelectedStartDateMillis = custom?.from, initialSelectedEndDateMillis = custom?.to
        )
        DatePickerDialog(
            onDismissRequest = { pickRange = false },
            confirmButton = {
                TextButton(enabled = state.selectedStartDateMillis != null, onClick = {
                    val s = state.selectedStartDateMillis
                    if (s != null) {
                        val e = state.selectedEndDateMillis ?: s
                        custom = FinanceMonth.Range(Ledger.startOfDay(localNoon(s)), Ledger.startOfDay(localNoon(e)) + Ledger.DAY - 1)
                    }
                    pickRange = false
                }) { Text("Show") }
            },
            dismissButton = { TextButton(onClick = { pickRange = false }) { Text("Cancel") } }
        ) {
            DateRangePicker(state = state, modifier = Modifier.weight(1f))
        }
    }
    if (pickPaid) {
        val scopeP = rememberCoroutineScope()
        val recs = expenses.filter { Ledger.instrumentRouteKey(it) in selected && it.str("type") != "TRANSFER" }
        val spaces = recs.map { it[PRIVATE_FLAG] == true }.distinct()
        val funding = env.data["items"].orEmpty().filter { (it[PRIVATE_FLAG] == true) == spaces.singleOrNull() }
        GlassDialog(
            onDismissRequest = { pickPaid = false },
            title = { Text("Paid from, for ${selected.size} entries") },
            text = { Column(Modifier.verticalScroll(rememberScrollState())) { PaidFromPicker(emptyMap(), funding, indent = 0) { f ->
                pickPaid = false
                val stamp = f + mapOf("updatedAt" to System.currentTimeMillis())
                scopeP.launch {
                    try { env.repo.setFieldsMany(env.familyId, env.uid, "expenses", recs.map { it to stamp }); com.familyhub.app.core.theme.Haptics.success(ctx); selected = emptySet() }
                    catch (e: Exception) { android.widget.Toast.makeText(ctx, "Couldn't change: ${e.message}", android.widget.Toast.LENGTH_LONG).show() }
                }
            } } },
            confirmButton = { TextButton(onClick = { pickPaid = false }) { Text("Cancel") } }
        )
    }
    if (pickFor) CategoryPickerDialog(env, kind, "Move ${selected.size} to…", { pickFor = false }) { cat ->
        pickFor = false
        plan = com.familyhub.app.money.Recategorize.forRoutes(expenses, selected, cat) to cat
    }
    plan?.let { (p, cat) ->
        ConfirmCategoryPlan(env, p, cat, { plan = null }) { at, saved ->
            lastChange = at
            selected = selected - saved
        }
    }
    if (tagsOpen) {
        val available = expenses.mapNotNull { tagged[Ledger.scopedKey(it)] }.flatten()
            .distinctBy { it.lowercase(java.util.Locale.ROOT) }.sortedWith(String.CASE_INSENSITIVE_ORDER)
        AlertDialog(
            onDismissRequest = { tagsOpen = false },
            title = { Text("Filter by private tag") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    when {
                        tagResult == null -> Text("Loading private tags…")
                        tagResult?.isFailure == true -> Text("Could not load private tags. Reopen to retry.")
                        available.isEmpty() -> Text("Add private tags from a transaction to filter by them.")
                    }
                    available.forEach { label ->
                        TextButton(onClick = { tag = label; tagsOpen = false }) { Text(label) }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { tag = ""; tagsOpen = false }) { Text("Show all") } },
            dismissButton = { TextButton(onClick = { tagsOpen = false }) { Text("Cancel") } }
        )
    }
    open?.let { r -> TransactionDetails(env, r, expenses, { open = null }) { editing = it } }
    if (adding) TransactionForm(env, null, kind) { adding = false }
    editing?.let { r -> TransactionForm(env, r, kind) { editing = null } }
}

// ---------- the shared add / edit form ----------

/**
 * Add or edit a transaction: type, amount, category (with icon), account or card, date, description, and an
 * optional receipt (collapsed). Entries of other types (bills, EMIs, transfers) keep their type when edited.
 * Saves the same fields as the full form, through the same rules, so balances and reports are unchanged.
 */
@Composable
fun TransactionForm(
    env: AppEnv,
    existing: Rec?,
    initialKind: FinanceMonth.Kind,
    privateByDefault: Boolean = false,
    onDismiss: () -> Unit
) {
    val items = env.data["items"].orEmpty()
    val oldType = existing?.let { Ledger.type(it) }
    val simple = oldType == null || oldType == "EXPENSE" || oldType == "INCOME"
    val settlement = oldType == "CARD_PAYMENT"
    var kind by remember { mutableStateOf(if (oldType == "INCOME") FinanceMonth.Kind.INCOME else if (oldType == null) initialKind else FinanceMonth.Kind.EXPENSE) }
    var amount by remember { mutableStateOf(existing?.num("amountInr")?.let { if (it % 1.0 == 0.0) it.toLong().toString() else it.toString() }.orEmpty()) }
    var category by remember { mutableStateOf(existing?.str("category").orEmpty()) }
    var pickCategory by remember { mutableStateOf(false) }
    var merchantReview by remember { mutableStateOf<Pair<Rec, String>?>(null) }
    var title by remember { mutableStateOf(existing?.str("title").orEmpty()) }
    // Spending in another currency: kept beside the rupee amount, never converted by guess.
    val fxDateFmt = remember { SimpleDateFormat("yyyy-MM-dd", Locale.US) }
    var fxOpen by remember { mutableStateOf(existing?.str("foreignCurrency").orEmpty().isNotBlank()) }
    var fxCurrency by remember { mutableStateOf(existing?.str("foreignCurrency").orEmpty()) }
    var fxAmount by remember { mutableStateOf(existing?.num("foreignAmount")?.toString().orEmpty()) }
    var fxRate by remember { mutableStateOf(existing?.num("fxRate")?.toString().orEmpty()) }
    var fxRateDate by remember { mutableStateOf(existing?.num("fxRateDateMillis")?.let { fxDateFmt.format(Date(it.toLong())) }.orEmpty()) }
    var fxSource by remember { mutableStateOf(existing?.str("fxRateSource").orEmpty()) }
    var fxFee by remember { mutableStateOf(existing?.num("fxFeeInr")?.toString().orEmpty()) }
    var dateMillis by remember { mutableLongStateOf(existing?.lng("dateMillis") ?: noonToday()) }
    // A member a Family Admin set to view-only Finance may still keep their own (Personal) entries, but must not be
    // offered a Family save the security rules will refuse (QA e2e finance_view_only, run 48793117234).
    val familyViewOnly = env.familyId.isNotBlank() && !com.familyhub.app.family.AccessState.now.canEdit("finance")
    var onlyMe by remember { mutableStateOf(existing?.let(Ledger::isPersonal) ?: (privateByDefault || env.familyId.isBlank() || familyViewOnly)) }
    val personal = onlyMe || env.familyId.isBlank()
    val sameSpace = existing != null && personal == Ledger.isPersonal(existing)
    val sources = remember(items, personal, settlement) {
        Ledger.fundingSources(items, personal).filter { !settlement || it.str("type") == "card" }
    }
    var fundingEdited by remember(env.uid, env.familyId, personal) { mutableStateOf(false) }
    var fundingKey by remember(env.uid, env.familyId, personal) { mutableStateOf<Pair<String, String>?>(null) }
    val source = if (fundingEdited) sources.singleOrNull { (it.str("type") to it.str("id")) == fundingKey }
        else existing?.takeIf { sameSpace }?.let { Ledger.savedFundingSource(it, sources) }
    val sourceLabel = source?.str("title") ?: existing?.takeIf { !fundingEdited && sameSpace }?.let {
        it.str("card").takeUnless { label -> label.isBlank() || label == "None" }
            ?: it.str("account").takeUnless { label -> label.isBlank() || label == "None" }
    }
    var photo by remember { mutableStateOf(existing?.str("proofPhoto")?.takeIf { it.isNotBlank() }) }
    var showReceipt by remember { mutableStateOf(photo != null) }
    var pickDate by remember { mutableStateOf(false) }
    var pickSource by remember { mutableStateOf(false) }
    var newCategory by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val fmt = remember { SimpleDateFormat("EEE, d MMM yyyy", Locale.getDefault()) }
    // A new entry gets its id now, so saving twice (or again while offline) updates the same record, never a copy.
    val newId = remember { UUID.randomUUID().toString().replace("-", "").take(20) }
    val appContext = androidx.compose.ui.platform.LocalContext.current.applicationContext

    fun save() {
        val amt = amount.replace(",", "").trim().toDoubleOrNull()
        if (amt == null || amt <= 0.0) { error = "Enter an amount above zero."; return }
        val cat = category.ifBlank { "Other" }
        val data = HashMap<String, Any?>()
        if (existing != null) data.putAll(existing.filterKeys { it != "id" && it != PRIVATE_FLAG })
        data["type"] = if (simple) (if (kind == FinanceMonth.Kind.INCOME) "INCOME" else "EXPENSE") else oldType
        data["amountInr"] = amt
        // A loan payment edited to another amount keeps its parts adding up to the cash that moved; what no longer fits becomes unclassified, never interest.
        if (existing != null) data.putAll(com.familyhub.app.money.LoanPayments.afterAmountEdit(existing, Ledger.paise(amt)))
        run {
            val rd = fxRateDate.trim().takeIf { it.isNotEmpty() }?.let { runCatching { fxDateFmt.parse(it)?.time }.getOrNull() ?: run { error = "Write the rate date as yyyy-mm-dd."; return } }
            val fx = com.familyhub.app.money.ForeignMoney.fields(if (fxOpen) fxCurrency else "", if (fxOpen) fxAmount else "", if (fxOpen) fxRate else "", rd, fxSource, if (fxOpen) fxFee else "")
            if (fx.error != null) { error = fx.error; return }
            // Cleared foreign fields are removed from the stored record explicitly: a merge save keeps any key that is merely absent.
            com.familyhub.app.money.ForeignMoney.KEYS.forEach { data.remove(it) }
            data.putAll(com.familyhub.app.money.ForeignMoney.removals(existing))
            data.putAll(fx.fields)
        }
        com.familyhub.app.money.ForeignMoney.settle(existing, data)
        data["category"] = cat
        data["title"] = title.trim().ifBlank { cat }
        data["dateMillis"] = dateMillis
        data["isDeleted"] = false
        if (simple && (fundingEdited || !sameSpace)) {
            if (fundingKey != null && source == null) { error = "Choose an available funding source."; return }
            data.putAll(Ledger.fundingFields(source, sources, existing?.str("paymentMethod").orEmpty()))
        }
        if (settlement && (fundingEdited || !sameSpace)) {
            if (fundingKey != null && source == null) { error = "Choose an available credit card."; return }
            data["cardId"] = source?.str("id").orEmpty()
            data["card"] = source?.str("title").orEmpty()
            if (!sameSpace) {
                data["accountId"] = ""
                data["account"] = ""
            }
        }
        if (photo != null) data["proofPhoto"] = photo else if (existing?.containsKey("proofPhoto") == true) data["proofPhoto"] = com.familyhub.app.money.Removed else data.remove("proofPhoto")
        data["familyId"] = env.familyId
        data["updatedAt"] = System.currentTimeMillis()
        if (existing == null) {
            data["createdByUid"] = env.uid
            data["createdByName"] = env.profile.name
            data["createdAt"] = System.currentTimeMillis()
        }
        // Changed elsewhere while this form was open: say so here and keep what was typed, instead of closing and losing it.
        val live = existing?.let { Ledger.scopedRecord(env.data["expenses"].orEmpty(), Ledger.id(it), Ledger.isPersonal(it)) }
        if (existing != null && live != null && !com.familyhub.app.money.LoanPayments.isFresh(existing, live)) {
            android.widget.Toast.makeText(appContext, "Not saved: this transaction changed while you were editing. Cancel, then open it again to see the current details.", android.widget.Toast.LENGTH_LONG).show()
            return
        }
        // A category the person changed here is their choice: merchant-wide changes leave it alone unless picked.
        val catChanged = existing != null && (!existing.str("category").equals(cat, true) || com.familyhub.app.money.Recategorize.autoOther(existing))
        if (catChanged) data["categoryConfirmed"] = true
        FinanceModule.postProcess?.invoke(data, env.uid, env.profile.name)
        val target = existing ?: mapOf("id" to newId, PRIVATE_FLAG to personal)
        // Same merchant, same change? Offer the shared review (the saved entry itself is left out of its writes).
        val savedRec = HashMap<String, Any?>(target).apply { putAll(data) }
        val offer = catChanged && com.familyhub.app.money.MerchantRecategorize.eligible(savedRec) &&
            com.familyhub.app.money.MerchantRecategorize.rows(savedRec, env.data["expenses"].orEmpty(), cat).any { !it.alreadyCorrect }
        // The sheet closes now. Offline the change is queued on the phone at once; online it is checked and saved in one step.
        if (offer) merchantReview = savedRec to cat else onDismiss()
        env.scope.launch {
            try {
                env.repo.saveScoped(env.familyId, env.uid, "expenses", target, data, personal, announce = existing == null)
            } catch (e: Exception) {
                android.widget.Toast.makeText(appContext, "Could not save the transaction: ${e.message?.take(80)}", android.widget.Toast.LENGTH_LONG).show()
            }
        }
    }

    merchantReview?.let { (r, c) ->
        MerchantCategoryReview(
            auditKey = CategoryAudit.key(env.uid, env.familyId),
            original = r, originalSaved = true, category = c, all = env.data["expenses"].orEmpty(), categoryItems = items,
            canRemember = true,
            onRemember = { m, cat ->
                env.scope.launch {
                    try { env.repo.saveScoped(env.familyId, env.uid, "items", mapOf("id" to MerchantRules.ruleId(m), PRIVATE_FLAG to true), MerchantRules.ruleData(m, cat, System.currentTimeMillis()), true) }
                    catch (e: Exception) { android.widget.Toast.makeText(appContext, "Rule not saved: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() }
                }
            },
            write = { changes -> env.repo.commitReviewedCategories(env.familyId, env.uid, changes) },
            onDone = { merchantReview = null; onDismiss() }
        )
        return
    }
    GlassBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
      // Save and Cancel stay pinned under the scrolling fields, so a long form (category list, foreign currency, receipt) never hides them.
      Column(Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(if (existing == null) "Add transaction" else "Edit transaction", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            if (simple) {
                SegmentedControl(listOf("Expense", "Income"), if (kind == FinanceMonth.Kind.INCOME) "Income" else "Expense", {
                    kind = if (it == "Income") FinanceMonth.Kind.INCOME else FinanceMonth.Kind.EXPENSE
                })
            } else {
                Text("Type: " + (oldType ?: "").lowercase().replace('_', ' ') + " (kept)", style = MaterialTheme.typography.bodySmall)
            }
            GlassInputField(
                value = amount, onValueChange = { s -> amount = s.asciiDigits().filter { it.isDigit() || it == '.' || it == ',' } },
                label = { Text("Amount (₹)") }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                textStyle = MaterialTheme.typography.headlineSmall,
                shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()
            )
            if (existing?.get("rupeeAmountMissing") == true) {
                Text("The rupee amount was not in the bank message. Enter what your statement shows in the box above, then save.", style = MaterialTheme.typography.bodySmall)
            }
            Text("Category", style = MaterialTheme.typography.labelMedium)
            // One searchable chooser instead of a wall of chips: the same sheet used everywhere else (recent, your own, built in, search, New).
            OutlinedButton(onClick = { pickCategory = true }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                if (category.isNotBlank()) { CategoryBadge(category, items, 22); Spacer(Modifier.width(10.dp)) }
                Text(category.ifBlank { "Choose category (default: Other)" }, modifier = Modifier.weight(1f), maxLines = 1)
                Icon(Icons.Outlined.Search, contentDescription = "Search categories")
            }
            if (pickCategory) CategoryPickerSheet(
                items, kind, "Category", current = category,
                // Recent choices come only from this space, so they never hint at entries in the other one.
                recentFrom = env.data["expenses"].orEmpty().filter { Ledger.isPersonal(it) == personal },
                onDismiss = { pickCategory = false },
                onNew = { pickCategory = false; newCategory = true }
            ) { category = it; pickCategory = false }
            GlassInputField(
                value = title, onValueChange = { title = it.take(120) }, label = { Text("Description (optional)") },
                singleLine = true, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { pickDate = true }, modifier = Modifier.weight(1f)) {
                    Icon(Icons.Outlined.CalendarMonth, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(fmt.format(Date(dateMillis)), maxLines = 1)
                }
            }
            if (simple || settlement) Box {
                OutlinedButton(onClick = { pickSource = true }, modifier = Modifier.fillMaxWidth()) {
                    val icon = if (settlement || source?.str("type") in setOf("card", "debit_card")) Icons.Outlined.CreditCard else Icons.Outlined.AccountBalance
                    Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    val label = when {
                        settlement -> "Card paid: ${source?.str("title") ?: "not linked"}"
                        kind == FinanceMonth.Kind.INCOME -> sourceLabel ?: "Received in: not set"
                        else -> sourceLabel ?: "Paid from: not set"
                    }
                    Text(label, maxLines = 1)
                }
                com.familyhub.app.core.theme.GlassDropdownMenu(expanded = pickSource, onDismissRequest = { pickSource = false }) {
                    DropdownMenuItem(text = { Text("Not set") }, onClick = {
                        fundingKey = null; fundingEdited = true; pickSource = false
                    })
                    sources.forEach { row ->
                        val type = row.str("type")
                        val icon = if (type == "account") Icons.Outlined.AccountBalance else Icons.Outlined.CreditCard
                        val label = when (type) {
                            "card" -> "Credit card"
                            "debit_card" -> "Debit card"
                            else -> row.str("category").ifBlank { "Account" }
                        }
                        val suffix = row.str("last4").takeIf { it.isNotBlank() }?.let { " ••$it" }.orEmpty()
                        DropdownMenuItem(text = {
                            Column {
                                Text(row.str("title") + suffix)
                                Text(label, style = MaterialTheme.typography.labelSmall)
                            }
                        }, leadingIcon = { Icon(icon, contentDescription = null) }, onClick = {
                            fundingKey = type to row.str("id")
                            fundingEdited = true
                            pickSource = false
                        })
                    }
                }
            }
            if (familyViewOnly && existing == null) Text(
                "Saved for you only: you can view Family Finance but not add to it.",
                style = MaterialTheme.typography.bodySmall
            )
            else if (env.familyId.isNotBlank()) Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().clickable { onlyMe = !onlyMe }) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Only me")
                    Text("Off: the family can see it.", style = MaterialTheme.typography.bodySmall)
                }
                Switch(checked = onlyMe, onCheckedChange = { onlyMe = it })
            }
            // The foreign-currency link sits on the same line as the receipt link while both are closed, so the form is no taller than before
            // and Save stays where it was on small screens.
            FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                TextButton(onClick = { fxOpen = !fxOpen }) { Text(if (fxOpen) "Remove foreign currency" else "Paid in another currency?") }
                if (!showReceipt) {
                    TextButton(onClick = { showReceipt = true }) {
                        Icon(Icons.Outlined.AttachFile, contentDescription = null)
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Add a receipt (optional)")
                    }
                }
            }
            if (fxOpen) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GlassInputField(value = fxCurrency, onValueChange = { fxCurrency = it.uppercase().filter { ch -> ch.isLetter() }.take(3) },
                        label = { Text("Currency") }, singleLine = true, modifier = Modifier.weight(1f))
                    GlassInputField(value = fxAmount, onValueChange = { v -> fxAmount = v.asciiDigits().filter { it.isDigit() || it == '.' || it == ',' } },
                        label = { Text("Amount charged") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.weight(2f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GlassInputField(value = fxRate, onValueChange = { v -> fxRate = v.asciiDigits().filter { it.isDigit() || it == '.' || it == ',' } },
                        label = { Text("Rate (₹ per 1)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.weight(1f))
                    GlassInputField(value = fxRateDate, onValueChange = { fxRateDate = it.take(10) },
                        label = { Text("Rate date (yyyy-mm-dd)") }, singleLine = true, modifier = Modifier.weight(1f))
                }
                GlassInputField(value = fxSource, onValueChange = { fxSource = it.take(60) },
                    label = { Text("Rate from (statement, bank, app)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                GlassInputField(value = fxFee, onValueChange = { v -> fxFee = v.asciiDigits().filter { it.isDigit() || it == '.' } },
                    label = { Text("Bank fee or markup charged (₹, optional)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth())
                val hint = fxAmount.replace(",", "").toDoubleOrNull()?.let { fa -> fxRate.replace(",", "").toDoubleOrNull()?.let { r -> com.familyhub.app.money.ForeignMoney.impliedInr(fa, r) } }
                Text(if (hint != null) "At this rate the charge is about ${inr(hint)}. The rupee amount above is what is saved; enter what your statement shows." else
                    "The rupee amount above stays what your statement shows. No rate is added unless you enter one.", style = MaterialTheme.typography.bodySmall)
            }
            if (showReceipt) {
                com.familyhub.app.ui.modules.PhotoField("Receipt or payment proof", photo) { photo = it }
            }
        }
        error?.let { Text(it, color = Red, modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) }
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(top = 8.dp, bottom = 24.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = onDismiss, modifier = Modifier.weight(1f)) { Text("Cancel") }
            Button(onClick = { save() }, modifier = Modifier.weight(1f)) { Text("Save") }
        }
      }
    }
    if (pickDate) {
        val state = rememberDatePickerState(initialSelectedDateMillis = dateMillis)
        DatePickerDialog(
            onDismissRequest = { pickDate = false },
            confirmButton = {
                TextButton(onClick = { state.selectedDateMillis?.let { dateMillis = localNoon(it) }; pickDate = false }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { pickDate = false }) { Text("Cancel") } }
        ) { DatePicker(state = state) }
    }
    if (newCategory) {
        CategoryDialog(env, null, if (kind == FinanceMonth.Kind.INCOME) "Income" else "Spending", onDismiss = { newCategory = false }) { name ->
            category = name
            newCategory = false
        }
    }
}

// ---------- categories ----------

private val EMOJI_CHOICES = listOf(
    "🛒", "🍽️", "☕", "🍕", "🚗", "⛽", "🚌", "✈️", "🏠", "💡", "📱", "💻", "🎓", "📚", "💊", "🏥",
    "🎬", "🎮", "🎁", "👕", "💄", "🐶", "🧸", "👶", "🏋️", "⚽", "🎵", "💼", "💰", "🏦", "📈", "🧾",
    "🛠️", "🧹", "🌱", "🙏", "❤️", "🎉", "📦", "🔁"
)

/**
 * Add or edit a custom category: name, emoji (with a preview), and spending, income or both. Duplicates of a
 * built-in or existing category for the same type are refused. Saved as a family record, so every member sees it.
 */
@Composable
fun CategoryDialog(env: AppEnv, existing: CustomCategory?, defaultKind: String, onDismiss: () -> Unit, onSaved: (String) -> Unit) {
    val items = env.data["items"].orEmpty()
    var name by remember { mutableStateOf(existing?.name.orEmpty()) }
    var emoji by remember { mutableStateOf(existing?.emoji.orEmpty()) }
    var kind by remember { mutableStateOf(existing?.kind ?: defaultKind) }
    var error by remember { mutableStateOf<String?>(null) }
    val others = remember(items) { customCategories(items).filter { it.rec.str("id") != existing?.rec?.str("id") }.map { it.name to it.kind } }
    val dup = FinanceMonth.isDuplicateCategory(name, kind, others, spendingCategories, incomeCategories, ignoreName = existing?.name.orEmpty())
    val newId = remember { UUID.randomUUID().toString().replace("-", "").take(20) }
    val appContext = androidx.compose.ui.platform.LocalContext.current.applicationContext
    GlassDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (existing == null) "New category" else "Edit category") },
        text = {
            Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                // Preview, as it will look in lists.
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(modifier = Modifier.size(40.dp).clip(CircleShape).background(categoryColor(name.ifBlank { "Other" }).copy(alpha = 0.18f)),
                        contentAlignment = Alignment.Center) {
                        if (emoji.isNotBlank()) Text(emoji, fontSize = 20.sp)
                        else Icon(categoryIcon(name), contentDescription = null, tint = categoryColor(name.ifBlank { "Other" }))
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Text(name.ifBlank { "Category name" }, fontWeight = FontWeight.SemiBold)
                }
                GlassInputField(value = name, onValueChange = { name = it.take(30) }, label = { Text("Name") }, singleLine = true,
                    isError = dup, supportingText = if (dup) ({ Text("Already exists for this type") }) else null,
                    shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth())
                SegmentedControl(listOf("Spending", "Income", "Both"), kind, { kind = it })
                Text("Icon", style = MaterialTheme.typography.labelMedium)
                // D01: search by word, quick picks, the full Unicode library (categories, recents, skin tones), or
                // paste one. Only a real emoji can become the icon.
                var emojiQuery by remember { mutableStateOf("") }
                var typed by remember { mutableStateOf("") }
                var showAll by remember { mutableStateOf(false) }
                GlassInputField(value = emojiQuery, onValueChange = { emojiQuery = it.take(30) }, label = { Text("Search icons (e.g. fuel, salon, EMI)") },
                    singleLine = true, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth())
                val shown = remember(emojiQuery) {
                    if (emojiQuery.isBlank()) EMOJI_CHOICES
                    else (com.familyhub.app.core.emoji.CategoryEmoji.search(emojiQuery) + com.familyhub.app.ui.chat.ChatEmojiLookup.search(emojiQuery)).distinct().take(60)
                }
                if (shown.isEmpty()) Text("No icon matches \"${emojiQuery.trim()}\". Try another word or open all emoji.", style = MaterialTheme.typography.bodySmall)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    shown.forEach { e ->
                        Box(
                            modifier = Modifier.size(36.dp).clip(CircleShape)
                                .background(if (e == emoji) MaterialTheme.colorScheme.primary.copy(alpha = 0.2f) else Color.Transparent)
                                .clickable { emoji = if (emoji == e) "" else e },
                            contentAlignment = Alignment.Center
                        ) { Text(e, fontSize = 18.sp) }
                    }
                }
                TextButton(onClick = { showAll = !showAll }) { Text(if (showAll) "Hide all emoji" else "All emoji (categories, skin tones)") }
                if (showAll) {
                    androidx.compose.ui.viewinterop.AndroidView(
                        factory = { ctx -> androidx.emoji2.emojipicker.EmojiPickerView(ctx).apply { setOnEmojiPickedListener { item -> emoji = item.emoji } } },
                        modifier = Modifier.fillMaxWidth().height(300.dp)
                    )
                }
                val typedEmoji = com.familyhub.app.core.emoji.CategoryEmoji.firstEmoji(typed)
                GlassInputField(value = typed, onValueChange = { v ->
                        typed = v.take(16)
                        com.familyhub.app.core.emoji.CategoryEmoji.firstEmoji(typed)?.let { emoji = it }
                    }, label = { Text("Or type or paste an emoji") }, singleLine = true,
                    isError = typed.isNotBlank() && typedEmoji == null,
                    supportingText = if (typed.isNotBlank() && typedEmoji == null) ({ Text("That isn't an emoji. Use the emoji keyboard or pick one above.") }) else null,
                    shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth())
                if (emoji.isNotBlank()) Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Selected: $emoji", style = MaterialTheme.typography.bodySmall)
                    TextButton(onClick = { emoji = "" }) { Text("Clear") }
                }
                error?.let { Text(it, color = Red) }
            }
        },
        confirmButton = {
            TextButton(enabled = name.isNotBlank() && !dup, onClick = {
                val clean = name.trim().replace(Regex("\\s+"), " ")
                val data = HashMap<String, Any?>()
                if (existing != null) data.putAll(existing.rec.filterKeys { it != "id" && it != PRIVATE_FLAG })
                data["type"] = "category"
                data["title"] = clean
                data["emoji"] = com.familyhub.app.core.emoji.CategoryEmoji.firstEmoji(emoji).orEmpty()
                data["kind"] = kind
                data["parent"] = "None"
                data["isDeleted"] = false
                data["familyId"] = env.familyId
                data["updatedAt"] = System.currentTimeMillis()
                if (existing == null) data["createdByUid"] = env.uid
                val private = existing?.rec?.get(PRIVATE_FLAG) == true
                onSaved(clean)
                env.scope.launch {
                    try {
                        // Shared with the family (not "Only me"), so every member gets the same categories. A fixed id
                        // means a repeated save never creates a second copy.
                        env.repo.saveScoped(env.familyId, env.uid, "items", existing?.rec ?: mapOf("id" to newId), data, private)
                    } catch (e: Exception) {
                        android.widget.Toast.makeText(appContext, "Could not save the category: ${e.message?.take(80)}", android.widget.Toast.LENGTH_LONG).show()
                    }
                }
            }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

/** Saves a new order for the family's categories after an up/down tap; only moved categories are written. */
private fun reorderOwn(env: AppEnv, ctx: android.content.Context, own: List<CustomCategory>, index: Int, delta: Int) {
    val changes = com.familyhub.app.money.Recategorize.reorder(own.map { it.name }, index, delta)
    if (changes.isEmpty()) return
    env.scope.launch {
        changes.forEach { (name, order) ->
            own.firstOrNull { it.name == name }?.let { c ->
                try { env.repo.setFieldsScoped(env.familyId, env.uid, "items", c.rec, mapOf("order" to order, "updatedAt" to System.currentTimeMillis())) } catch (e: Exception) { android.widget.Toast.makeText(ctx, "Order not saved: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show(); return@launch }
            }
        }
    }
}

/**
 * Categories: built-in ones (always there) and the family's own, for spending or income. "Apply to existing"
 * moves chosen past transactions into a category. Renaming offers to rename it on past transactions too, and
 * deleting moves its transactions to another category (or leaves them). Every bulk change is confirmed with a
 * count and can be undone from Recent changes.
 */
@Composable
fun CategoriesScreen(env: AppEnv) {
    val items = env.data["items"].orEmpty()
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var tab by rememberSaveable { mutableStateOf("Spending") }
    var editing by remember { mutableStateOf<CustomCategory?>(null) }
    var adding by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf<CustomCategory?>(null) }
    var applyTo by remember { mutableStateOf<String?>(null) }
    var renamed by remember { mutableStateOf<Pair<String, String>?>(null) }
    var moveTo by remember { mutableStateOf("Other") }
    var pickMove by remember { mutableStateOf(false) }
    var changesTick by remember { mutableIntStateOf(0) }
    var merging by remember { mutableStateOf<CustomCategory?>(null) }
    var pickMerge by remember { mutableStateOf(false) }
    var mergeInto by remember { mutableStateOf<String?>(null) }
    val expenses = env.data["expenses"].orEmpty()
    val tabKind = if (tab == "Income") FinanceMonth.Kind.INCOME else FinanceMonth.Kind.EXPENSE
    val own = remember(items, tab) {
        customCategories(items).filter { val k = it.kind.lowercase(); k == "both" || k == tab.lowercase() }
    }
    val builtIn = if (tab == "Income") incomeCategories else spendingCategories
    val used = remember(env.data) {
        env.data["expenses"].orEmpty().filter { Ledger.live(it) }.groupingBy { FinanceMonth.normName(FinanceMonth.categoryOf(it)) }.eachCount()
    }
    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = "Categories", onBack = env.onBack, compact = true) {
            IconButton(onClick = { adding = true }) { Icon(Icons.Outlined.Add, contentDescription = "New category") }
        }
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 48.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            item { SegmentedControl(listOf("Spending", "Income"), tab, { tab = it }) }
            item { SectionHeader("Your family's categories") }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(vertical = 4.dp)) {
                        if (own.isEmpty()) Text("None yet. Tap + to add one with its own icon.", modifier = Modifier.padding(12.dp))
                        own.forEach { c ->
                            Row(modifier = Modifier.fillMaxWidth().clickable { editing = c }.padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                                verticalAlignment = Alignment.CenterVertically) {
                                CategoryBadge(c.name, items, 32)
                                Spacer(modifier = Modifier.width(10.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(c.name, fontWeight = FontWeight.Medium)
                                    Text(c.kind + " · used ${used[FinanceMonth.normName(c.name)] ?: 0} times", style = MaterialTheme.typography.bodySmall)
                                }
                                val pos = own.indexOf(c)
                                IconButton(onClick = { applyTo = c.name }) { Icon(Icons.Outlined.PlaylistAddCheck, contentDescription = "Apply ${c.name} to existing transactions") }
                                IconButton(onClick = { editing = c }) { Icon(Icons.Outlined.Edit, contentDescription = "Edit ${c.name}") }
                                Box {
                                    var menu by remember { mutableStateOf(false) }
                                    IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreVert, contentDescription = "More for ${c.name}: move up, move down, merge") }
                                    com.familyhub.app.core.theme.GlassDropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                                        DropdownMenuItem(text = { Text("Move up") }, enabled = pos > 0, leadingIcon = { Icon(Icons.Outlined.KeyboardArrowUp, null) },
                                            onClick = { menu = false; reorderOwn(env, ctx, own, pos, -1) })
                                        DropdownMenuItem(text = { Text("Move down") }, enabled = pos < own.size - 1, leadingIcon = { Icon(Icons.Outlined.KeyboardArrowDown, null) },
                                            onClick = { menu = false; reorderOwn(env, ctx, own, pos, 1) })
                                        DropdownMenuItem(text = { Text("Merge into…") }, leadingIcon = { Icon(Icons.Outlined.CallMerge, null) },
                                            onClick = { menu = false; merging = c; pickMerge = true })
                                    }
                                }
                                IconButton(onClick = { deleting = c; moveTo = "Other" }) { Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete ${c.name}") }
                            }
                        }
                    }
                }
            }
            item { SectionHeader("Built in") }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(vertical = 4.dp)) {
                        builtIn.forEach { c ->
                            Row(modifier = Modifier.fillMaxWidth().clickable { applyTo = c }.padding(start = 12.dp, end = 4.dp, top = 2.dp, bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                                CategoryBadge(c, items, 32)
                                Spacer(modifier = Modifier.width(10.dp))
                                Text(c, modifier = Modifier.weight(1f))
                                Text("used ${used[FinanceMonth.normName(c)] ?: 0}", style = MaterialTheme.typography.bodySmall)
                                IconButton(onClick = { applyTo = c }) { Icon(Icons.Outlined.PlaylistAddCheck, contentDescription = "Apply $c to existing transactions") }
                            }
                        }
                    }
                }
            }
            item { SectionHeader("Recent changes") }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) { key(changesTick) { RecentCategoryChanges(env) } }
            }
            item {
                Text(
                    "Tap ✓ (Apply to existing) on a category to move past transactions into it. In Transactions you can also " +
                        "touch and hold entries to select several. Subcategories and category budgets are in the full list " +
                        "(Finance → All entries → Money categories). Recent changes are kept on this phone.",
                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(horizontal = 6.dp)
                )
            }
        }
    }
    if (adding) CategoryDialog(env, null, tab, { adding = false }) { adding = false }
    // Merchant rules and subcategories that name the category follow it, so none keeps pointing at an old name.
    fun followCategory(old: String, new: String?) {
        val deps = com.familyhub.app.money.Recategorize.dependents(env.data["items"].orEmpty(), old, new)
        if (deps.isEmpty()) return
        env.scope.launch {
            try { env.repo.setFieldsMany(env.familyId, env.uid, "items", deps) }
            catch (e: Exception) { android.widget.Toast.makeText(ctx, "Rules and subcategories for \"$old\" were not updated: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() }
        }
    }
    editing?.let { c ->
        CategoryDialog(env, c, c.kind, { editing = null }) { newName ->
            editing = null
            if (newName != c.name) followCategory(c.name, newName)
            if (newName != c.name && com.familyhub.app.money.Recategorize.usage(expenses, c.name) > 0) renamed = c.name to newName
        }
    }
    renamed?.let { (old, new) ->
        val p = remember(old, new, expenses) { com.familyhub.app.money.Recategorize.rename(expenses, old, new) }
        GlassDialog(
            onDismissRequest = { renamed = null },
            title = { Text("Rename on past transactions too?") },
            text = { Text("${p.count} ${if (p.count == 1) "transaction uses" else "transactions use"} \"$old\". Rename them to \"$new\" as well? Only the category changes, and you can undo it from Recent changes.") },
            confirmButton = {
                TextButton(onClick = {
                    renamed = null
                    applyCategoryPlan(env, ctx, p, "${p.count} from $old to $new") { changesTick++ }
                }) { Text("Rename ${p.count}", fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { renamed = null }) { Text("Keep old name on them") } }
        )
    }
    deleting?.let { c ->
        val n = com.familyhub.app.money.Recategorize.usage(expenses, c.name)
        GlassDialog(
            onDismissRequest = { deleting = null },
            title = { Text("Delete \"${c.name}\"?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (n > 0) {
                        Text("$n ${if (n == 1) "transaction uses" else "transactions use"} it. Move them to:")
                        OutlinedButton(onClick = { pickMove = true }) { Text(moveTo) }
                        Text("Or keep them as they are with \"Delete only\".", style = MaterialTheme.typography.bodySmall)
                    } else Text("It is not used by any transaction.")
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    deleting = null
                    if (n > 0) {
                        val p = com.familyhub.app.money.Recategorize.moveAll(expenses, c.name, moveTo)
                        applyCategoryPlan(env, ctx, p, "${p.count} from ${c.name} to $moveTo") { changesTick++ }
                    }
                    followCategory(c.name, if (n > 0) moveTo else null)
                    env.scope.launch { try { env.repo.setFieldScoped(env.familyId, env.uid, "items", c.rec, "isDeleted", true) } catch (e: Exception) { android.widget.Toast.makeText(ctx, "Category not deleted: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() } }
                }) { Text(if (n > 0) "Move $n and delete" else "Delete", color = Red) }
            },
            dismissButton = {
                Row {
                    if (n > 0) TextButton(onClick = {
                        deleting = null
                        followCategory(c.name, null)
                        env.scope.launch { try { env.repo.setFieldScoped(env.familyId, env.uid, "items", c.rec, "isDeleted", true) } catch (e: Exception) { android.widget.Toast.makeText(ctx, "Category not deleted: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() } }
                    }) { Text("Delete only") }
                    TextButton(onClick = { deleting = null }) { Text("Cancel") }
                }
            }
        )
        if (pickMove) CategoryPickerDialog(env, tabKind, "Move to…", { pickMove = false }) { moveTo = it; pickMove = false }
    }
    applyTo?.let { cat -> ApplyToExistingSheet(env, cat, tabKind) { applyTo = null; changesTick++ } }
    merging?.let { c ->
        if (pickMerge) CategoryPickerDialog(env, tabKind, "Merge \"${c.name}\" into…", { pickMerge = false; merging = null }) { mergeInto = it; pickMerge = false }
        mergeInto?.let { into ->
            val plan = remember(c.name, into, expenses) { com.familyhub.app.money.Recategorize.merge(expenses, c.name, into) }
            GlassDialog(
                onDismissRequest = { merging = null; mergeInto = null },
                title = { Text("Merge \"${c.name}\" into \"$into\"?") },
                text = { Text(if (plan == null) "Pick a different category to merge into."
                    else "${plan.count} ${if (plan.count == 1) "transaction moves" else "transactions move"} to \"$into\" and \"${c.name}\" is removed. " +
                        "You can undo the move from Recent changes on this phone.") },
                confirmButton = {
                    TextButton(enabled = plan != null, onClick = {
                        merging = null; mergeInto = null
                        if (plan != null) {
                            if (plan.count > 0) applyCategoryPlan(env, ctx, plan, "${plan.count} from ${c.name} to $into (merge)") { changesTick++ }
                            followCategory(c.name, into)
                            env.scope.launch { try { env.repo.setFieldScoped(env.familyId, env.uid, "items", c.rec, "isDeleted", true) } catch (e: Exception) { android.widget.Toast.makeText(ctx, "Category not deleted: " + (e.message ?: "try again"), android.widget.Toast.LENGTH_LONG).show() } }
                        }
                    }) { Text("Merge", fontWeight = FontWeight.Bold) }
                },
                dismissButton = { TextButton(onClick = { merging = null; mergeInto = null }) { Text("Cancel") } }
            )
        }
    }
}
