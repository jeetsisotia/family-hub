package com.familyhub.app.ui.money

import com.familyhub.app.core.theme.GlassBottomSheet
import com.familyhub.app.core.theme.GlassDialog
import com.familyhub.app.core.theme.GlassFilterChip
import com.familyhub.app.core.theme.GlassInputField
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.Ledger
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.num
import com.familyhub.app.ui.modules.str
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val rupees: NumberFormat = NumberFormat.getCurrencyInstance(Locale("en", "IN")).apply { maximumFractionDigits = 2 }
private fun rupee(v: Double): String = rupees.format(v).removeSuffix(".00")

/** Stable key for a record in a list: family and "Only me" records can share an id. */
fun recKey(r: Rec): String = (r[PRIVATE_FLAG] == true).toString() + r.str("id")

fun categoryIcon(category: String): ImageVector = when (category.lowercase()) {
    "groceries" -> Icons.Outlined.LocalGroceryStore
    "rent" -> Icons.Outlined.House
    "utilities" -> Icons.Outlined.Bolt
    "education" -> Icons.Outlined.School
    "health" -> Icons.Outlined.MedicalServices
    "transport" -> Icons.Outlined.DirectionsBus
    "travel" -> Icons.Outlined.FlightTakeoff
    "fuel" -> Icons.Outlined.LocalGasStation
    "dining" -> Icons.Outlined.Restaurant
    "shopping" -> Icons.Outlined.ShoppingBag
    "entertainment" -> Icons.Outlined.Movie
    "emi" -> Icons.Outlined.AccountBalance
    "insurance" -> Icons.Outlined.Shield
    "salary" -> Icons.Outlined.Payments
    else -> Icons.Outlined.ReceiptLong
}

private val categoryColors = listOf(
    Color(0xFF34C759), Color(0xFF0A84FF), Color(0xFFFF9F0A), Color(0xFFAF52DE),
    Color(0xFFFF375F), Color(0xFF30B0C7), Color(0xFF5E5CE6), Color(0xFFFF6B35)
)

fun categoryColor(category: String): Color =
    com.familyhub.app.core.theme.Palettes.themed(categoryColors[(category.lowercase().hashCode() and 0x7fffffff) % categoryColors.size], 0.3f)

/** A clean transaction line: icon, merchant, details, amount. Tap for actions, long-press to select. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun TransactionRow(
    rec: Rec,
    selected: Boolean,
    selecting: Boolean,
    onClick: () -> Unit,
    onLongClick: () -> Unit
) {
    val type = rec.str("type").ifBlank { "EXPENSE" }
    val category = rec.str("category").ifBlank { if (type == "INCOME") "Salary" else "Other" }
    val excluded = rec.bool("notExpense")
    val refund = rec.num("refundAmount") ?: 0.0
    val amount = Ledger.amount(rec)
    val displayAmount = Ledger.transactionDisplayAmount(rec)
    val isDue = (type == "BILL" || type == "EMI") && !rec.bool("isPaid")
    val date = rec.lng("dateMillis")?.let { SimpleDateFormat("dd MMM", Locale.getDefault()).format(Date(it)) }.orEmpty()
    val details = listOf(category, rec.str("paymentMethod"), date, rec.str("memberName"))
        .filter { it.isNotBlank() }.joinToString(" • ")
    val shape = RoundedCornerShape(20.dp)

    GlassCard(
        shape = shape,
        modifier = Modifier
            .fillMaxWidth()
            .then(if (selected) Modifier.border(2.dp, MaterialTheme.colorScheme.primary, shape) else Modifier)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .combinedClickable(onClick = onClick, onLongClick = onLongClick)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier.size(42.dp).clip(CircleShape).background(
                    if (selected) Brush.linearGradient(listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.primary))
                    else Brush.linearGradient(listOf(categoryColor(category).copy(alpha = 0.85f), categoryColor(category)))
                ),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    if (selected) Icons.Outlined.Check else categoryIcon(category),
                    contentDescription = null, tint = Color.White, modifier = Modifier.size(22.dp)
                )
            }
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (rec[PRIVATE_FLAG] == true) {
                        Icon(Icons.Outlined.Lock, contentDescription = "Only me", modifier = Modifier.size(13.dp), tint = MaterialTheme.colorScheme.primary)
                        Spacer(modifier = Modifier.width(4.dp))
                    }
                    Text(
                        rec.str("title").ifBlank { "(untitled)" },
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Text(
                    details,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                val tags = buildList {
                    if (excluded) add("Not an expense" to Color(0xFF8E8E93))
                    if (refund > 0) add("Refund ${rupee(refund)} merged" to Color(0xFF1B8A3A))
                    if (rec.str("refundOf").isNotBlank()) add("Refund" to Color(0xFF1B8A3A))
                    if (isDue) add("Due" to Color(0xFFD97706))
                }
                if (tags.isNotEmpty()) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 3.dp)) {
                        tags.forEach { (t, c) ->
                            Text(
                                t, style = MaterialTheme.typography.labelSmall, color = c,
                                modifier = Modifier.clip(RoundedCornerShape(50)).background(c.copy(alpha = 0.12f))
                                    .padding(horizontal = 7.dp, vertical = 2.dp)
                            )
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.width(8.dp))
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    (if (type == "INCOME") "+" else "") + rupee(displayAmount),
                    fontWeight = FontWeight.Bold,
                    color = when {
                        excluded -> MaterialTheme.colorScheme.onSurface.copy(alpha = 0.45f)
                        type == "INCOME" -> Color(0xFF1B8A3A)
                        else -> MaterialTheme.colorScheme.onSurface
                    },
                    textDecoration = if (excluded) TextDecoration.LineThrough else null,
                    maxLines = 1
                )
                com.familyhub.app.money.TxnParser.foreignLabel(rec.str("foreignCurrency"), rec.num("foreignAmount") ?: 0.0).takeIf { it.isNotBlank() }?.let { f ->
                    Text(f, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f), maxLines = 1)
                }
                if (displayAmount != amount) {
                    Text(
                        "Original " + rupee(amount),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                    )
                }
            }
            if (selecting && !selected) {
                Spacer(modifier = Modifier.width(6.dp))
                Icon(Icons.Outlined.RadioButtonUnchecked, contentDescription = null, tint = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.35f))
            }
        }
    }
}

/** Refund candidates for a spend: credits within 60 days after it, not already merged, not larger than it. */
fun refundCandidates(spend: Rec, all: List<Rec>): List<Rec> {
    val t = spend.lng("dateMillis") ?: 0L
    val remaining = Ledger.paise(Ledger.spendAmount(spend)) + Ledger.loanExcessDuePaise(listOf(spend))
    val merchant = spend.str("title").lowercase().take(6)
    return all.filter { r ->
        (r[PRIVATE_FLAG] == true) == (spend[PRIVATE_FLAG] == true) && recKey(r) != recKey(spend) && !r.bool("isDeleted") &&
            r.str("type") == "INCOME" && Ledger.isPosted(r) && r.str("refundOf").isBlank() && Ledger.paiseOf(r) in 1L..remaining &&
            (r.bool("pendingLoanCredit") || (r.lng("dateMillis") ?: 0L) in (t - 86_400_000L)..(t + 60L * 86_400_000L))
    }.sortedWith(
        compareByDescending<Rec> { merchant.isNotBlank() && it.str("title").lowercase().contains(merchant) }
            .thenByDescending { "refund" in it.str("title").lowercase() || "reversal" in it.str("title").lowercase() }
            .thenBy { it.lng("dateMillis") ?: 0L }
    )
}

/** Spends a credit could be the refund of: within 60 days before it and at least as large. */
fun refundTargets(refund: Rec, all: List<Rec>): List<Rec> {
    val t = refund.lng("dateMillis") ?: 0L
    val credit = Ledger.paiseOf(refund)
    val merchant = refund.str("title").lowercase().take(6)
    return all.filter { r ->
        (r[PRIVATE_FLAG] == true) == (refund[PRIVATE_FLAG] == true) && recKey(r) != recKey(refund) && Ledger.isSpend(r) &&
            credit in 1L..(Ledger.paise(Ledger.spendAmount(r)) + Ledger.loanExcessDuePaise(listOf(r))) &&
            (refund.bool("pendingLoanCredit") || (r.lng("dateMillis") ?: 0L) in (t - 60L * 86_400_000L)..(t + 86_400_000L))
    }.sortedWith(
        compareByDescending<Rec> { merchant.isNotBlank() && it.str("title").lowercase().contains(merchant) }
            .thenByDescending { it.lng("dateMillis") ?: 0L }
    )
}

/** What a tap on a transaction can do. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun TransactionSheet(
    rec: Rec,
    all: List<Rec>,
    onDismiss: () -> Unit,
    onEdit: () -> Unit,
    onSet: (Rec, Map<String, Any?>) -> Unit,
    onDelete: () -> Unit,
    onAskAi: (() -> Unit)? = null,
    onRemember: ((merchant: String, category: String) -> Unit)? = null,
    sources: List<Rec> = emptyList(),
    /** Money items (categories, loans, accounts): custom categories and loans come from here (D01, D08). */
    categoryItems: List<Rec> = sources,
    /** Writes several records in one batch (EMI link and unlink). Without it the EMI link action is hidden. */
    onSetMany: ((List<Pair<Rec, Map<String, Any?>>>) -> Unit)? = null,
    /** Writes one batch and returns when it is saved (or throws): enables the full merchant categorisation review. */
    writeMany: (suspend (List<Pair<Rec, Map<String, Any?>>>) -> Set<String>)? = null,
    byName: String = "",
    onRefund: ((Rec, Rec, Boolean) -> Unit)? = null,
    /** "Not a lender credit": a credit waiting for allocation becomes ordinary income. */
    onReleaseCredit: (() -> Unit)? = null,
    onUnlinkRenewal: ((Rec) -> Unit)? = null,
    onLinkRenewal: ((Rec, Ledger.RenewalMatch) -> Unit)? = null,
    statementSource: String? = null,
    statementCorrectionLabel: String? = null,
    onStatementCorrection: (() -> Unit)? = null,
    onPostingStatus: ((Ledger.PostingStatus) -> Unit)? = null,
    onPrivateNotes: (() -> Unit)? = null,
    originalOwnerUid: String = "",
    originalFamilyId: String = ""
) {
    val type = rec.str("type").ifBlank { "EXPENSE" }
    val kind = if (type == "INCOME") com.familyhub.app.money.FinanceMonth.Kind.INCOME else com.familyhub.app.money.FinanceMonth.Kind.EXPENSE
    // After a category change: offer the same category for this merchant (like Axio).
    var askMerchant by remember { mutableStateOf<Pair<String, List<Rec>>?>(null) }
    // The shared merchant review (MerchantReview.kt): nothing is written until Review and apply.
    var reviewCategory by remember { mutableStateOf<String?>(null) }
    reviewCategory?.let { c ->
        if (writeMany != null) MerchantCategoryReview(
            auditKey = CategoryAudit.key(originalOwnerUid, originalFamilyId),
            original = rec, originalSaved = false, category = c, all = all, categoryItems = categoryItems,
            canRemember = onRemember != null, onRemember = { m, cat -> onRemember?.invoke(m, cat) },
            write = writeMany, onDone = { reviewCategory = null }
        )
    }
    var newCategory by remember { mutableStateOf("") }
    var rememberRule by remember { mutableStateOf(true) }
    askMerchant?.let { (merchant, others) ->
        val name = com.familyhub.app.money.MerchantRules.label(merchant)
        val cap = 300
        GlassDialog(
            onDismissRequest = { askMerchant = null },
            title = { Text("Use \"$newCategory\" for $name?") },
            text = {
                Column {
                    Text(
                        if (others.isEmpty()) "No other $name transactions need changing."
                        else "${com.familyhub.app.ui.common.plural(others.size, "other transaction")} from $name " +
                            (if (others.size == 1) "has" else "have") + " a different category." +
                            (if (others.size > cap) " The first $cap will be changed now; do the rest the same way." else "")
                    )
                    if (onRemember != null) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(top = 8.dp).fillMaxWidth().clickable { rememberRule = !rememberRule }
                        ) {
                            Checkbox(checked = rememberRule, onCheckedChange = { rememberRule = it })
                            Text("Also use it for new $name transactions from SMS and statement imports", style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = others.isNotEmpty() || (onRemember != null && rememberRule),
                    onClick = {
                        others.take(cap).forEach { onSet(it, com.familyhub.app.money.Recategorize.chosen(newCategory)) }
                        if (rememberRule) onRemember?.invoke(merchant, newCategory)
                        askMerchant = null
                    }
                ) { Text(if (others.isEmpty()) "Remember" else "Apply to all ${others.size.coerceAtMost(cap) + 1}", fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { askMerchant = null }) { Text("Only this one") } }
        )
    }
    val amount = rec.num("amountInr") ?: 0.0
    val displayAmount = Ledger.transactionDisplayAmount(rec)
    var showCategories by remember { mutableStateOf(false) }
    var showRefunds by remember(rec.str("id"), Ledger.isPersonal(rec)) { mutableStateOf(false) }
    var selectedLoanRefund by remember(rec.str("id"), Ledger.isPersonal(rec)) { mutableStateOf<Pair<Rec, Rec>?>(null) }
    var confirmRelease by remember(rec.str("id"), Ledger.isPersonal(rec)) { mutableStateOf(false) }
    if (confirmRelease) {
        GlassDialog(onDismissRequest = { confirmRelease = false }, title = { Text("Not a lender credit?") },
            text = { Text("It will count as ordinary income in the month it arrived. You can still mark it as a refund later.") },
            confirmButton = { TextButton(onClick = { confirmRelease = false; onReleaseCredit?.invoke() }) { Text("Count as income") } },
            dismissButton = { TextButton(onClick = { confirmRelease = false }) { Text("Cancel") } })
    }
    selectedLoanRefund?.let { (purchase, credit) ->
        GlassDialog(onDismissRequest = { selectedLoanRefund = null }, title = { Text("Link this credit?") },
            text = { Text("Declared loan excess is repaid first; only the remainder reduces spending. Principal corrections are separate.") },
            confirmButton = { TextButton(onClick = { selectedLoanRefund = null; onRefund?.invoke(purchase, credit, false) }) { Text("Link") } },
            dismissButton = { TextButton(onClick = { selectedLoanRefund = null }) { Text("Cancel") } })
    }
    var showReconciliation by remember(rec.str("id"), Ledger.isPersonal(rec)) { mutableStateOf(false) }
    var showRenewals by remember(rec.str("id"), Ledger.isPersonal(rec)) { mutableStateOf(false) }
    var renewalSearch by remember(rec.str("id"), Ledger.isPersonal(rec)) { mutableStateOf("") }
    var selectedRenewal by remember(rec.str("id"), Ledger.isPersonal(rec)) { mutableStateOf<Ledger.RenewalOption?>(null) }
    val renewalOptions = remember(rec, categoryItems, all, onLinkRenewal != null) {
        if (onLinkRenewal == null) emptyList() else Ledger.renewalReviewOptions(rec, categoryItems, all, System.currentTimeMillis())
    }
    selectedRenewal?.let { option ->
        val day = com.familyhub.app.ui.common.formatDate(option.match.dueMillis)
        GlassDialog(
            onDismissRequest = { selectedRenewal = null },
            title = { Text("Link this subscription renewal?") },
            text = { Text("${option.title} • $day • Scheduled ${rupee(option.scheduledAmount)}. "
                + "This records the existing ${rupee(amount)} payment without changing its amount, category or refunds.") },
            confirmButton = {
                TextButton(onClick = { selectedRenewal = null; onLinkRenewal?.invoke(rec, option.match) }) { Text("Link renewal") }
            },
            dismissButton = { TextButton(onClick = { selectedRenewal = null }) { Text("Cancel") } }
        )
    }
    var confirmRenewal by remember { mutableStateOf(false) }
    val renewal = rec["importedRenewal"] == true
    if (confirmRenewal) GlassDialog(
        onDismissRequest = { confirmRenewal = false },
        title = { Text("Unlink this renewal?") },
        text = { Text("The transaction and its refunds stay in Finance. The scheduled renewal will appear as open again.") },
        confirmButton = { TextButton(onClick = { confirmRenewal = false; onUnlinkRenewal?.invoke(rec) }) { Text("Unlink renewal") } },
        dismissButton = { TextButton(onClick = { confirmRenewal = false }) { Text("Cancel") } }
    )
    var confirmDelete by remember { mutableStateOf(false) }
    val date = rec.lng("dateMillis")?.let { SimpleDateFormat("EEE, dd MMM yyyy", Locale.getDefault()).format(Date(it)) }.orEmpty()

    if (confirmDelete) {
        GlassDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("Delete this entry?") },
            text = { Text("${rec.str("title")} • ${rupee(amount)} will be removed from Finance and all totals.") },
            confirmButton = {
                TextButton(onClick = { confirmDelete = false; onDelete() }) {
                    Text("Delete", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } }
        )
    }

    var linking by remember { mutableStateOf(false) }
    val loans = remember(categoryItems, rec) {
        categoryItems.filter { it.str("type") == "loan" && Ledger.live(it) && Ledger.isPersonal(it) == Ledger.isPersonal(rec) }
    }
    if (showCategories) {
        CategoryPickerSheet(
            items = categoryItems, kind = kind, title = "Category for ${rec.str("title").ifBlank { "this entry" }.take(40)}",
            current = rec.str("category"), recentFrom = all, onDismiss = { showCategories = false }
        ) { c ->
            val changed = !rec.str("category").equals(c, true) || com.familyhub.app.money.Recategorize.autoOther(rec)
            showCategories = false
            if (changed && writeMany != null && com.familyhub.app.money.MerchantRecategorize.eligible(rec)) {
                reviewCategory = c
                return@CategoryPickerSheet
            }
            onSet(rec, com.familyhub.app.money.Recategorize.chosen(c))
            val merchant = com.familyhub.app.money.MerchantRules.merchantOf(rec)
            if (changed && type != "TRANSFER" && type != "CARD_PAYMENT" &&
                com.familyhub.app.money.MerchantRules.key(merchant).isNotBlank()
            ) {
                newCategory = c
                rememberRule = onRemember != null
                askMerchant = merchant to com.familyhub.app.money.MerchantRules.matches(rec, all, c)
            }
        }
    }
    if (linking && onSetMany != null) {
        EmiLinkSheet(rec, loans, all, byName, onDismiss = { linking = false }) { changes ->
            onSetMany(changes); linking = false; onDismiss()
        }
    }

    // UAT build 244: a solid, compact sheet (the old one let the list behind show through) with the facts first.
    GlassBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 28.dp)
        ) {
            val cat = rec.str("category").ifBlank { "Other" }
            Row(verticalAlignment = Alignment.CenterVertically) {
                CategoryBadge(cat, categoryItems, 44)
                Spacer(modifier = Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(rec.str("title").ifBlank { "(untitled)" }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold,
                        maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(date, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f))
                }
                Text(
                    (if (type == "INCOME") "+" else "") + rupee(displayAmount),
                    style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold,
                    color = if (type == "INCOME") Color(0xFF1B8A3A) else MaterialTheme.colorScheme.onSurface
                )
            }
            val source = (rec.str("card").takeIf { it.isNotBlank() && it != "None" } ?: rec.str("account")).let { s0 ->
                listOf(s0, rec.str("paymentMethod")).filter { it.isNotBlank() }.distinct().joinToString(" · ")
            }
            val typeLabel = when (type) {
                "INCOME" -> if (rec.bool("isRefund")) "Refund" else "Income"
                "TRANSFER" -> "Transfer"; "CARD_PAYMENT" -> "Card payment"; "EMI" -> "Loan EMI"; "BILL" -> "Bill"; "SAVING" -> "Saving"
                else -> "Expense"
            }
            val status = when {
                !Ledger.isPosted(rec) -> rec.str("status").ifBlank { "Unposted" }
                rec.bool("notExpense") -> "Not counted"
                (type == "BILL" || type == "EMI") && !rec.bool("isPaid") -> "Not paid yet"
                else -> "Paid"
            }
            val needsCat = com.familyhub.app.money.Recategorize.categorisable(rec) && com.familyhub.app.money.Recategorize.uncategorised(rec)
            GlassCard(modifier = Modifier.fillMaxWidth().padding(top = 12.dp), shape = RoundedCornerShape(16.dp), strong = true) {
                Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    DetailRow("Type", typeLabel, "Status", status)
                    if (displayAmount != amount) {
                        DetailRow("Original purchase", rupee(amount), "Refund applied", rupee(amount - displayAmount))
                    }
                    com.familyhub.app.money.TxnParser.foreignLabel(rec.str("foreignCurrency"), rec.num("foreignAmount") ?: 0.0).takeIf { it.isNotBlank() }?.let { f ->
                        DetailRow("Charged in", f, "Rupee amount", if (amount <= 0.0) "Not known yet: use Edit" else rupee(amount))
                    }
                    DetailRow("Category", if (needsCat) "$cat (not chosen yet)" else cat, "Space", if (rec[PRIVATE_FLAG] == true) "Only me" else "Family")
                    DetailRow("Paid from", source.ifBlank { "Not set" }, "Added by", rec.str("memberName").ifBlank { "—" })
                    com.familyhub.app.money.EmiLink.linkOf(rec)?.let { (lid, no) ->
                        val loanTitle = loans.firstOrNull { it.str("id") == lid }?.str("title") ?: rec.str("loan").ifBlank { "Loan" }
                        Text("Payment of $loanTitle EMI $no", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.primary)
                    }
                    if (rec.str("mergedInto").isNotBlank()) Text("Merged into the bank payment for this EMI, so it is not counted again.",
                        style = MaterialTheme.typography.bodySmall)
                }
            }
            val notes = rec.str("notes")
            if (notes.isNotBlank()) Text(notes, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp),
                maxLines = 3, overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f))
            val sourceKey = rec.str("sourceKey")
            // Quick actions first; everything occasional sits under "More actions", and Delete is kept apart at the bottom.
            Spacer(modifier = Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                if (!renewal && !Ledger.hasRefundLink(rec)) AssistChip(onClick = { onEdit() }, label = { Text("Edit details") }, leadingIcon = { Icon(Icons.Outlined.Edit, contentDescription = null) })
                if (type != "TRANSFER" && type != "CARD_PAYMENT") AssistChip(onClick = { showCategories = true }, label = { Text(if (needsCat) "Choose category" else "Category") }, leadingIcon = { Icon(Icons.Outlined.Category, contentDescription = null) })
                if (onPrivateNotes != null) AssistChip(onClick = onPrivateNotes, label = { Text("Notes") }, leadingIcon = { Icon(Icons.Outlined.Description, contentDescription = null) })
            }
            if (rec.bool("pendingLoanCredit")) {
                Text("Credit awaiting allocation. Any recorded account posting is retained; net worth is provisional until you link it to the correct payment under More actions, or choose Not a lender credit there.", style = MaterialTheme.typography.bodySmall)
            } else if (!renewal && Ledger.hasRefundLink(rec)) {
                Text("Unlink refunds before editing or deleting this entry.", style = MaterialTheme.typography.bodySmall)
            }
            var showDetails by remember(rec["id"]) { mutableStateOf(false) }
            if (statementSource != null || (sourceKey.startsWith("sms-") && originalOwnerUid.isNotBlank())) {
                TextButton(onClick = { showDetails = !showDetails }) { Text(if (showDetails) "Hide original entry" else "Original entry") }
                if (showDetails) {
            if (statementSource != null) {
                if (true) {
                    Text(statementSource, style = MaterialTheme.typography.bodySmall)
                    if (statementCorrectionLabel != null && onStatementCorrection != null) {
                        TextButton(onClick = onStatementCorrection) { Text(statementCorrectionLabel) }
                    }
                }
            }
            if (sourceKey.startsWith("sms-") && originalOwnerUid.isNotBlank()) {
                OriginalSmsNote(originalOwnerUid, originalFamilyId, rec[PRIVATE_FLAG] == true, sourceKey)
            }
                }
            }
            var showMore by remember(rec["id"]) { mutableStateOf(false) }
            TextButton(onClick = { showMore = !showMore }) { Text(if (showMore) "Fewer actions" else "More actions") }
            if (showMore) {
            if (onPostingStatus != null && Ledger.canChangePostingStatus(rec)) {
                var expanded by remember(rec["id"]) { mutableStateOf(false) }
                TextButton(onClick = { expanded = !expanded }) { Text("Change posting status") }
                if (expanded) {
                    Ledger.PostingStatus.entries.forEach { status ->
                        TextButton(onClick = { onPostingStatus(status) }) { Text(status.title) }
                    }
                }
            }
            if (Ledger.canPickPaymentSource(rec)) {
                var showPaid by remember { mutableStateOf(false) }
                val now = rec.str("card").takeIf { it.isNotBlank() && it != "None" } ?: rec.str("account")
                SheetAction(Icons.Outlined.CreditCard, "Paid from (card, account or method)",
                    note = listOf(now, rec.str("paymentMethod")).filter { it.isNotBlank() }.joinToString(" • ").ifBlank { "Not tagged yet" }) { showPaid = !showPaid }
                if (showPaid) PaidFromPicker(rec, Ledger.fundingSources(sources, Ledger.isPersonal(rec))) { fields ->
                    onSet(rec, fields + ("updatedAt" to System.currentTimeMillis()))
                    showPaid = false
                }
            }
            if (type == "BILL" || type == "EMI") {
                val paid = rec.bool("isPaid")
                SheetAction(if (paid) Icons.Outlined.Undo else Icons.Outlined.TaskAlt, if (paid) "Mark as not paid" else "Mark as paid") {
                    onSet(rec, mapOf("isPaid" to !paid))
                }
            }
            val excluded = rec.bool("notExpense")
            if (!renewal && !Ledger.hasRefundLink(rec)) SheetAction(
                if (excluded) Icons.Outlined.AddCircleOutline else Icons.Outlined.RemoveCircleOutline,
                if (excluded) "Count it again" else if (type == "INCOME") "Not income (exclude from totals)" else "Not an expense",
                note = if (excluded) "It's left out of spending and budgets now" else "Self transfers, card bill payments, money moved between your accounts"
            ) { onSet(rec, mapOf("notExpense" to !excluded)) }

            val canLinkEmi = !renewal && onSetMany != null && loans.isNotEmpty() &&
                type !in setOf("INCOME", "TRANSFER", "CARD_PAYMENT") && rec.str("mergedInto").isBlank() &&
                (com.familyhub.app.money.EmiLink.linkOf(rec) == null || com.familyhub.app.money.EmiLink.isBankLinked(rec))
            val canReconcileRefund = onRefund != null &&
                (type == "INCOME" || Ledger.isSpend(rec) || Ledger.hasRefundLink(rec))
            val canUnlinkRenewal = renewal && onUnlinkRenewal != null
            if (canLinkEmi || canReconcileRefund || canUnlinkRenewal || renewalOptions.isNotEmpty()) {
                SheetAction(Icons.Outlined.Link, "Link or reconcile",
                    note = if (showReconciliation) "Hide transaction links" else "Review payments, refunds and linked records") {
                    showReconciliation = !showReconciliation
                }
            }
            if (showReconciliation) {
                if (renewalOptions.isNotEmpty()) {
                    SheetAction(Icons.Outlined.Link, "Link to subscription renewal") { showRenewals = !showRenewals }
                    if (showRenewals) {
                        GlassInputField(value = renewalSearch, onValueChange = { renewalSearch = it },
                            label = { Text("Search subscriptions") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        val matches = renewalOptions.filter { it.title.contains(renewalSearch.trim(), ignoreCase = true) }
                        if (matches.isEmpty()) Text("No subscriptions match your search.", style = MaterialTheme.typography.bodySmall)
                        matches.take(20).forEach { option ->
                            val day = com.familyhub.app.ui.common.formatDate(option.match.dueMillis)
                            SheetAction(Icons.Outlined.ReceiptLong, option.title, note = "$day • ${rupee(option.scheduledAmount)}") {
                                selectedRenewal = option
                            }
                        }
                        if (matches.size > 20) Text("Search by subscription name to narrow the list.", style = MaterialTheme.typography.bodySmall)
                    }
                }
                if (canUnlinkRenewal) {
                    SheetAction(Icons.Outlined.CallSplit, "Unlink subscription renewal") { confirmRenewal = true }
                }
                if (canLinkEmi) {
                    val linked = com.familyhub.app.money.EmiLink.isBankLinked(rec)
                    SheetAction(Icons.Outlined.Link, if (linked) "Linked EMI" else "Link to loan EMI",
                        note = if (linked) "Change or remove the link" else "This bank payment is an EMI: count it once, as that EMI") { linking = true }
                }
                if (onRefund != null) {
                    val linked = rec.str("refundOf")
                    val credits = if (Ledger.isSpend(rec)) all.filter {
                        Ledger.live(it) && (it[PRIVATE_FLAG] == true) == (rec[PRIVATE_FLAG] == true) && it.str("refundOf") == rec.str("id")
                    } else emptyList()
                    val purchase = if (linked.isNotBlank()) all.firstOrNull {
                        Ledger.live(it) && (it[PRIVATE_FLAG] == true) == (rec[PRIVATE_FLAG] == true) && it.str("id") == linked
                    } else null
                    if (linked.isBlank() && (type == "INCOME" || Ledger.isSpend(rec))) {
                        SheetAction(Icons.Outlined.CallMerge, if (rec.bool("pendingLoanCredit")) "Link credit to payment…" else if (type == "INCOME") "This is a refund…" else "Merge a refund") {
                            showRefunds = !showRefunds
                        }
                        if (showRefunds) {
                            val matches = if (type == "INCOME") refundTargets(rec, all) else refundCandidates(rec, all)
                            RefundPicker(matches, empty = "No eligible entries in this space.") { match ->
                                val purchase = if (type == "INCOME") match else rec
                                val credit = if (type == "INCOME") rec else match
                                if (Ledger.loanExcessPaise(purchase) > 0L || credit.bool("pendingLoanCredit")) selectedLoanRefund = purchase to credit
                                else onRefund(purchase, credit, false)
                            }
                        }
                    }
                    if (rec.bool("pendingLoanCredit") && onReleaseCredit != null) {
                        SheetAction(Icons.Outlined.CallSplit, "Not a lender credit", note = "Count it as ordinary income") { confirmRelease = true }
                    }
                    credits.forEach { credit ->
                        SheetAction(Icons.Outlined.CallSplit, "Unlink refund", note = credit.str("title") + " · " + rupee(Ledger.amount(credit))) {
                            onRefund(rec, credit, true)
                        }
                    }
                    if (purchase != null) {
                        if (Ledger.canRepairRefund(purchase, rec)) {
                            SheetAction(Icons.Outlined.CallMerge, "Repair refund total") { onRefund(purchase, rec, false) }
                        }
                        SheetAction(Icons.Outlined.CallSplit, "Unmerge this refund") { onRefund(purchase, rec, true) }
                    }
                }
            }
            if (onAskAi != null) {
                SheetAction(Icons.Outlined.AutoAwesome, "Ask AI about this") { onAskAi() }
            }
            }
            if (!renewal && !Ledger.hasRefundLink(rec)) {
                HorizontalDivider(modifier = Modifier.padding(vertical = 6.dp))
                SheetAction(Icons.Outlined.Delete, "Delete", tint = MaterialTheme.colorScheme.error) { confirmDelete = true }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun RefundPicker(options: List<Rec>, empty: String, onPick: (Rec) -> Unit) {
    Column(modifier = Modifier.padding(start = 40.dp, bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (options.isEmpty()) {
            Text(empty, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f))
        }
        options.forEach { o ->
            val d = o.lng("dateMillis")?.let { SimpleDateFormat("dd MMM", Locale.getDefault()).format(Date(it)) }.orEmpty()
            OutlinedCard(onClick = { onPick(o) }, modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(o.str("title"), maxLines = 1, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.Medium)
                        Text(d, style = MaterialTheme.typography.labelSmall)
                    }
                    Text(rupee(o.num("amountInr") ?: 0.0), fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

/** Two label/value pairs side by side in the transaction details card. */
@Composable
private fun DetailRow(l1: String, v1: String, l2: String, v2: String) {
    Row(Modifier.fillMaxWidth()) {
        Column(Modifier.weight(1f).padding(end = 8.dp)) {
            Text(l1, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f))
            Text(v1, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        Column(Modifier.weight(1f)) {
            Text(l2, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f))
            Text(v2, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun SheetAction(
    icon: ImageVector,
    label: String,
    note: String? = null,
    tint: Color = MaterialTheme.colorScheme.primary,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable(onClick = onClick).padding(vertical = 11.dp, horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(22.dp))
        Spacer(modifier = Modifier.width(14.dp))
        Column {
            Text(label, fontWeight = FontWeight.Medium, color = if (tint == MaterialTheme.colorScheme.error) tint else MaterialTheme.colorScheme.onSurface)
            if (note != null) Text(note, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f))
        }
    }
}

/** Shown instead of the title bar while transactions are selected. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BulkActionBar(
    count: Int,
    total: Int,
    onClose: () -> Unit,
    onSelectAll: () -> Unit,
    onCategory: (String) -> Unit,
    onNotExpense: (Boolean) -> Unit,
    onPrivate: (Boolean) -> Unit,
    onDelete: () -> Unit,
    sources: List<Rec> = emptyList(),
    onPaidFrom: ((Map<String, Any?>) -> Unit)? = null,
    categoryItems: List<Rec> = sources,
    kind: com.familyhub.app.money.FinanceMonth.Kind = com.familyhub.app.money.FinanceMonth.Kind.EXPENSE
) {
    var pickCategory by remember { mutableStateOf(false) }
    var pickPaid by remember { mutableStateOf(false) }
    if (pickPaid && onPaidFrom != null) {
        GlassDialog(
            onDismissRequest = { pickPaid = false },
            title = { Text("Paid from, for $count entries") },
            text = { Column { PaidFromPicker(emptyMap(), sources, indent = 0) { f -> pickPaid = false; onPaidFrom(f) } } },
            confirmButton = { TextButton(onClick = { pickPaid = false }) { Text("Cancel") } }
        )
    }
    var confirmDelete by remember { mutableStateOf(false) }
    if (confirmDelete) {
        GlassDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("Delete $count entries?") },
            text = { Text("They will be removed from Finance and all totals.") },
            confirmButton = {
                TextButton(onClick = { confirmDelete = false; onDelete() }) {
                    Text("Delete", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } }
        )
    }
    if (pickCategory) {
        // D01: the same picker as one entry, with the family's own categories (bulk categorisation).
        CategoryPickerSheet(categoryItems, kind, "Category for $count entries", current = "", onDismiss = { pickCategory = false }) { c ->
            pickCategory = false; onCategory(c)
        }
    }
    GlassCard(modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp), shape = RoundedCornerShape(22.dp), strong = true) {
        Column(modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, contentDescription = "Stop selecting") }
                Text("$count selected", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                if (count < total) TextButton(onClick = onSelectAll) { Text("Select all") }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(start = 8.dp, bottom = 4.dp)) {
                AssistChip(onClick = { pickCategory = true }, label = { Text("Category") }, leadingIcon = { Icon(Icons.Outlined.Category, null, Modifier.size(16.dp)) })
                if (onPaidFrom != null) AssistChip(onClick = { pickPaid = true }, label = { Text("Paid from") }, leadingIcon = { Icon(Icons.Outlined.CreditCard, null, Modifier.size(16.dp)) })
                AssistChip(onClick = { onNotExpense(true) }, label = { Text("Not an expense") }, leadingIcon = { Icon(Icons.Outlined.RemoveCircleOutline, null, Modifier.size(16.dp)) })
                AssistChip(onClick = { onNotExpense(false) }, label = { Text("Count again") }, leadingIcon = { Icon(Icons.Outlined.AddCircleOutline, null, Modifier.size(16.dp)) })
                AssistChip(onClick = { onPrivate(true) }, label = { Text("Only me") }, leadingIcon = { Icon(Icons.Outlined.Lock, null, Modifier.size(16.dp)) })
                AssistChip(onClick = { onPrivate(false) }, label = { Text("Family") }, leadingIcon = { Icon(Icons.Outlined.Groups, null, Modifier.size(16.dp)) })
                AssistChip(onClick = { confirmDelete = true }, label = { Text("Delete") },
                    leadingIcon = { Icon(Icons.Outlined.Delete, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.error) })
            }
        }
    }
}


/**
 * Two separate choices (owner decision): WHERE the money came from (a saved account or card, searchable once there are many) and HOW it was
 * paid (UPI, cash, net banking...). Changing one never clears the other unless they cannot go together (cash has no account or card).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PaidFromPicker(rec: Rec, sources: List<Rec>, indent: Int = 40, onPick: (Map<String, Any?>) -> Unit) {
    val visible = sources.filter(Ledger::live)
    val cards = visible.filter { it.str("type") in setOf("card", "debit_card") }
    val accounts = visible.filter { it.str("type") == "account" }
    val selectedSource = Ledger.savedFundingSource(rec, visible)
    fun end(record: Rec) = record.str("last4").takeIf { it.isNotBlank() }?.let { " ••$it" }.orEmpty()
    var query by remember { mutableStateOf("") }
    val q = query.trim().lowercase()
    fun matches(r: Rec) = q.isBlank() || r.str("title").lowercase().contains(q) || r.str("last4").contains(q)
    Column(Modifier.padding(start = indent.dp, bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("Account or card", style = MaterialTheme.typography.labelMedium)
        if (cards.size + accounts.size > 5) GlassInputField(
            value = query, onValueChange = { query = it }, singleLine = true, placeholder = { Text("Search accounts and cards") },
            modifier = Modifier.fillMaxWidth()
        )
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            cards.filter(::matches).forEach { c ->
                val credit = c.str("type") == "card"
                GlassFilterChip(
                    selected = selectedSource == c,
                    onClick = { onPick(Ledger.fundingFields(c, visible, rec.str("paymentMethod"))) },
                    label = { Text((if (credit) "Credit card" else "Debit card") + " · " + c.str("title") + end(c)) },
                    leadingIcon = { Icon(Icons.Outlined.CreditCard, contentDescription = null, modifier = Modifier.size(16.dp)) }
                )
            }
            accounts.filter(::matches).forEach { a ->
                GlassFilterChip(
                    selected = selectedSource == a,
                    onClick = { onPick(Ledger.fundingFields(a, visible, rec.str("paymentMethod"))) },
                    label = { Text("Bank account · " + a.str("title") + end(a)) },
                    leadingIcon = { Icon(Icons.Outlined.AccountBalance, contentDescription = null, modifier = Modifier.size(16.dp)) }
                )
            }
        }
        if (q.isNotBlank() && cards.none(::matches) && accounts.none(::matches)) Text("Nothing matches \"$query\".", style = MaterialTheme.typography.bodySmall)
        Text("How it was paid", style = MaterialTheme.typography.labelMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            com.familyhub.app.ui.modules.PAYMENT_METHODS.filter { it != "Credit card" && it != "Debit card" }.forEach { m ->
                GlassFilterChip(
                    selected = rec.str("paymentMethod") == m,
                    onClick = {
                        // Cash or a wallet isn't paid from a card; UPI and net banking keep the bank account.
                        val f = HashMap<String, Any?>(); f["paymentMethod"] = m
                        if (m == "Cash" || m == "Wallet" || m == "Other") { f["cardId"] = ""; f["card"] = "None"; f["cardKind"] = "" }
                        if (m == "Cash" || m == "Wallet") { f["accountId"] = ""; f["account"] = "" }
                        if ((m == "UPI" || m == "Net banking") && rec.str("cardKind") == "credit") { f["cardId"] = ""; f["card"] = "None"; f["cardKind"] = "" }
                        onPick(f)
                    },
                    label = { Text(m) }
                )
            }
        }
        if (cards.isEmpty() && accounts.isEmpty()) Text("Add your cards and accounts under Money to tag entries with them.", style = MaterialTheme.typography.bodySmall)
    }
}
