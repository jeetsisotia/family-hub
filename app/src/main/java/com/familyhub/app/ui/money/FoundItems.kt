package com.familyhub.app.ui.money

import com.familyhub.app.core.theme.GlassInputField
import android.app.DatePickerDialog
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.ParsedAlert
import com.familyhub.app.money.PhoneEvent
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.modules.DAY_MS
import com.familyhub.app.ui.modules.localNoon
import com.familyhub.app.ui.modules.str
import java.util.Calendar

/** What the person changed on a found item before adding it. */
/** [kind]: what you said a found number is ("card", "debit_card" or "account"); null keeps what the alerts suggested. */
data class AlertEdit(val title: String, val amount: Double?, val dateMillis: Long?, val kind: String? = null)

fun defaultEdit(a: ParsedAlert) = AlertEdit(a.title, a.amount?.takeIf { a.kind !in setOf("card", "account") }, a.dueMillis ?: a.expiryMillis)

fun alertKindLabel(kind: String): String = when (kind) {
    "card_due" -> "Card bill"
    "bill_due" -> "Bill due"
    "subscription" -> "Subscription"
    "policy" -> "Insurance"
    "action" -> "Needs action"
    "card" -> "Credit card"
    "debit_card" -> "Debit card"
    "account" -> "Bank account"
    else -> "Found"
}

fun alertIcon(kind: String): ImageVector = when (kind) {
    "card_due", "card", "debit_card" -> Icons.Outlined.CreditCard
    "bill_due" -> Icons.Outlined.ReceiptLong
    "subscription" -> Icons.Outlined.Subscriptions
    "policy" -> Icons.Outlined.Shield
    "action" -> Icons.Outlined.TaskAlt
    "account" -> Icons.Outlined.AccountBalance
    else -> Icons.Outlined.Notifications
}

private val kindColors = mapOf(
    "card_due" to Color(0xFFFF6B35), "bill_due" to Color(0xFFFF9F0A), "subscription" to Color(0xFFAF52DE),
    "policy" to Color(0xFF30B0C7), "action" to Color(0xFFFF375F), "card" to Color(0xFF0A84FF), "account" to Color(0xFF34C759)
)

/** Saves one found item where it belongs: bills to Finance, renewals and policies to their lists, actions as reminders. */
suspend fun saveFoundAlert(env: AppEnv, a0: ParsedAlert, e: AlertEdit, familyVisible: Boolean, cards: List<Rec>, dues: List<ParsedAlert>) {
    val a = if (e.kind != null && a0.kind in setOf("card", "account", "debit_card")) a0.copy(kind = e.kind) else a0
    val now = System.currentTimeMillis()
    val repo = env.repo
    val note = "Found in ${if (a.source == "SMS") "SMS" else "email"}" + (a.minDue?.let { " • minimum due ₹%,.0f".format(it) } ?: "")
    when (a.kind) {
        "card_due", "bill_due" -> {
            // The card this bill is for: the same last 4 digits; or, when the bank shows only 2 ("XX11"), that bank's card
            // ending with them; or, failing both, that bank's only credit card.
            val sameBank = cards.filter {
                Ledger.live(it) && it.str("type") == "card" && Ledger.isPersonal(it) == !familyVisible && a.bank.isNotBlank() &&
                    com.familyhub.app.money.AlertParser.bankName("", it.str("bank").ifBlank { it.str("title") }).ifBlank { it.str("bank") }
                        .equals(a.bank, ignoreCase = true)
            }
            val card = if (a.kind != "card_due") null else when (a.last4.length) {
                4 -> sameBank.singleOrNull { it.str("last4") == a.last4 }
                2 -> sameBank.singleOrNull { it.str("last4").endsWith(a.last4) }
                0 -> sameBank.singleOrNull()
                else -> null
            }
            val due = e.dateMillis ?: localNoon(now)
            val total = (e.amount ?: a.amount ?: 0.0).takeIf { it.isFinite() && it >= 0 } ?: 0.0
            val minimum = a.minDue?.takeIf { it.isFinite() && it in 0.0..total }
            val expense = mapOf(
                "type" to "BILL", "title" to e.title, "amountInr" to total,
                "category" to a.category.ifBlank { "Utilities" }, "dateMillis" to due, "dueDateMillis" to due,
                "isPaid" to false, "isDeleted" to false, "paymentMethod" to "",
                "notExpense" to (a.kind == "card_due"),
                "card" to (card?.str("title") ?: "None"), "cardId" to (card?.str("id") ?: ""), "notes" to note, "sourceKey" to a.key,
                "memberUid" to env.uid, "memberName" to env.profile.name, "createdAt" to now
            )
            val occurrence = card?.takeIf { a.hasStatementTotal && total > 0 && a.receivedMillis <= now }?.let {
                Ledger.issuerCardOccurrence(it, due, a.receivedMillis)
            }
            if (card != null && occurrence != null) {
                repo.saveIssuerCardBill(env.familyId, env.uid, card, occurrence, due, a.receivedMillis, a.source,
                    expense + ("minDue" to minimum))
            } else {
                val details = if (card == null) emptyMap() else mapOf("dueKind" to "card", "minDue" to minimum)
                repo.saveScoped(env.familyId, env.uid, "expenses", null, expense + details, !familyVisible)
            }
        }
        "subscription" -> repo.saveScoped(
            env.familyId, env.uid, "items", null,
            mapOf(
                "type" to "subscription", "title" to e.title, "category" to a.category.ifBlank { "Other" },
                "amountInr" to (e.amount ?: 0.0), "cycle" to "Monthly", "renewalMillis" to e.dateMillis,
                "notes" to note, "sourceKey" to a.key, "createdAt" to now
            ),
            !familyVisible
        )
        "policy" -> repo.saveScoped(
            env.familyId, env.uid, "items", null,
            mapOf(
                "type" to "policy", "title" to e.title, "insurer" to "", "category" to a.category.ifBlank { "Other" },
                "amountInr" to e.amount, "premiumDueMillis" to (if (a.dueMillis != null || a.expiryMillis == null) e.dateMillis else a.dueMillis),
                "expiryMillis" to (if (a.dueMillis == null && a.expiryMillis != null) e.dateMillis else a.expiryMillis),
                "notes" to note, "sourceKey" to a.key, "createdAt" to now
            ),
            !familyVisible
        )
        "action" -> repo.saveScoped(
            env.familyId, env.uid, "items", null,
            mapOf(
                "type" to "reminder", "title" to e.title, "dateMillis" to (e.dateMillis ?: localNoon(now + DAY_MS)),
                "time" to "10:00", "repeat" to "None", "done" to false, "notes" to note, "sourceKey" to a.key, "createdAt" to now
            ),
            true
        )
        "card" -> {
            // The due day comes from the newest bill reminder for the same card, if one was found.
            val dueDay = dues.filter { it.kind == "card_due" && it.last4 == a.last4 }.mapNotNull { it.dueMillis }.maxOrNull()
                ?.let { Calendar.getInstance().apply { timeInMillis = it }.get(Calendar.DAY_OF_MONTH).toDouble() }
            repo.saveScoped(
                env.familyId, env.uid, "items", null,
                mapOf(
                    "type" to "card", "title" to e.title, "bank" to a.bank, "last4" to a.last4,
                    "statementDay" to null, "dueDay" to dueDay, "notes" to "Found in bank alerts", "sourceKey" to a.key, "createdAt" to now
                ),
                true
            )
        }
        "debit_card" -> {
            // Linked to your only account with the same bank, so its spends lower that account's balance.
            val acct = env.data["items"].orEmpty().filter { Ledger.live(it) && Ledger.isPersonal(it) && it.str("type") == "account" &&
                a.bank.isNotBlank() && it.str("bank").lowercase().startsWith(a.bank.substringBefore(' ').lowercase()) }.singleOrNull()
            repo.saveScoped(
                env.familyId, env.uid, "items", null,
                mapOf(
                    "type" to "debit_card", "title" to e.title, "bank" to a.bank, "last4" to a.last4,
                    "account" to (acct?.str("title") ?: ""), "accountId" to (acct?.str("id") ?: ""),
                    "notes" to "Found in bank alerts", "sourceKey" to a.key, "createdAt" to now
                ),
                true
            )
        }
        "account" -> repo.saveScoped(
            env.familyId, env.uid, "items", null,
            mapOf(
                "type" to "account", "title" to e.title, "bank" to a.bank, "last4" to a.last4, "category" to "Savings",
                "notes" to "Found in bank alerts", "sourceKey" to a.key, "createdAt" to now
            ),
            true
        )
    }
}

suspend fun saveFoundEvent(env: AppEnv, ev: PhoneEvent, title: String, familyVisible: Boolean) {
    env.repo.saveScoped(
        env.familyId, env.uid, "events", null,
        mapOf(
            "title" to title, "category" to "Other", "startTimeMillis" to ev.begin,
            "endTimeMillis" to (if (ev.end > ev.begin) ev.end else ev.begin + 3_600_000L),
            "recurrence" to "NONE", "isDeleted" to false, "reminderMinutesBefore" to 30L,
            // The event's time from the phone calendar ("All day" events keep none).
            "time" to (if (ev.allDay) "" else java.util.Calendar.getInstance().apply { timeInMillis = ev.begin }.let {
                String.format(java.util.Locale.US, "%02d:%02d", it.get(java.util.Calendar.HOUR_OF_DAY), it.get(java.util.Calendar.MINUTE))
            }),
            "notes" to listOf(ev.location, "From phone calendar: ${ev.calendar}").filter { it.isNotBlank() }.joinToString("\n"),
            "sourceKey" to ev.key, "createdByUid" to env.uid, "createdAt" to System.currentTimeMillis()
        ),
        !familyVisible
    )
}

/** One found bill, renewal, policy, card, account or action, with a tick box; tap to edit before adding. */
@Composable
fun FoundAlertRow(
    a: ParsedAlert,
    edit: AlertEdit,
    checked: Boolean,
    onCheck: (Boolean) -> Unit,
    onEdit: (AlertEdit) -> Unit
) {
    val context = LocalContext.current
    var open by remember { mutableStateOf(false) }
    var title by remember(edit.title) { mutableStateOf(edit.title) }
    var amount by remember(edit.amount) { mutableStateOf(edit.amount?.let { if (it % 1.0 == 0.0) it.toLong().toString() else it.toString() }.orEmpty()) }
    val color = kindColors[a.kind] ?: Color(0xFF8E8E93)
    GlassCard(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(18.dp), onClick = { open = !open }) {
        Column(modifier = Modifier.padding(start = 4.dp, end = 12.dp, top = 6.dp, bottom = 6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = checked, onCheckedChange = onCheck)
                Box(
                    modifier = Modifier.size(34.dp).clip(CircleShape).background(color),
                    contentAlignment = Alignment.Center
                ) { Icon(alertIcon(a.kind), contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp)) }
                Spacer(modifier = Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(edit.title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        listOfNotNull(
                            alertKindLabel(a.kind),
                            edit.dateMillis?.let {
                                (when (a.kind) { "subscription" -> "renews "; "policy" -> if (a.dueMillis == null) "expires " else "due "; "action" -> "by "; else -> "due " }) + formatDate(it)
                            },
                            a.minDue?.let { "min ₹%,.0f".format(it) },
                            if (a.kind == "card" || a.kind == "account" || a.kind == "debit_card") "seen in ${a.amount?.toInt() ?: 1} alert(s)" else null,
                            a.source
                        ).joinToString(" • "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                        maxLines = 2, overflow = TextOverflow.Ellipsis
                    )
                }
                if (edit.amount != null) Text(inr(edit.amount), fontWeight = FontWeight.Bold)
            }
            if (a.kind in setOf("card", "account", "debit_card")) {
                // Confirm what this number is before it's added; the alerts' guess is pre-selected.
                val now = edit.kind ?: a.kind
                Text("What is ••${a.last4}?", style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(start = 12.dp, top = 4.dp))
                Row(Modifier.padding(start = 12.dp, top = 2.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("card" to "Credit card", "debit_card" to "Debit card", "account" to "Bank account").forEach { (k, label) ->
                        com.familyhub.app.core.theme.GlassFilterChip(selected = now == k, onClick = {
                            val word = when (k) { "card" -> "card"; "debit_card" -> "debit card"; else -> "account" }
                            val bankPart = a.bank.ifBlank { if (k == "card") "Credit" else "Bank" }
                            onEdit(edit.copy(kind = k, title = "$bankPart $word ••${a.last4}"))
                            onCheck(true)
                        }, label = { Text(label, maxLines = 1) })
                    }
                }
            }
            if (open) {
                Column(modifier = Modifier.padding(start = 12.dp, top = 6.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    GlassInputField(
                        value = title, onValueChange = { title = it }, label = { Text("Name") }, singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (a.kind !in setOf("card", "account", "action")) {
                        GlassInputField(
                            value = amount, onValueChange = { s -> amount = s.filter { it.isDigit() || it == '.' } },
                            label = { Text("Amount (₹)") }, singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                    if (a.kind !in setOf("card", "account")) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                "Date: " + (edit.dateMillis?.let { formatDate(it) } ?: "not set"),
                                style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f)
                            )
                            TextButton(onClick = {
                                val c = Calendar.getInstance().apply { timeInMillis = edit.dateMillis ?: System.currentTimeMillis() }
                                DatePickerDialog(context, { _, y, m, d ->
                                    val t = Calendar.getInstance().apply { clear(); set(y, m, d, 12, 0, 0) }.timeInMillis
                                    onEdit(edit.copy(dateMillis = t))
                                }, c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH)).show()
                            }) { Text("Change") }
                        }
                    }
                    Row {
                        Spacer(modifier = Modifier.weight(1f))
                        TextButton(onClick = {
                            onEdit(edit.copy(title = title.trim().ifBlank { edit.title }, amount = amount.toDoubleOrNull() ?: edit.amount))
                            open = false
                        }) { Text("Save changes", fontWeight = FontWeight.Bold) }
                    }
                }
            }
        }
    }
}

@Composable
fun FoundEventRow(ev: PhoneEvent, checked: Boolean, onCheck: (Boolean) -> Unit) {
    GlassCard(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(18.dp)) {
        Row(modifier = Modifier.padding(start = 4.dp, end = 12.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Checkbox(checked = checked, onCheckedChange = onCheck)
            Box(
                modifier = Modifier.size(34.dp).clip(CircleShape).background(Color(0xFF5E5CE6)),
                contentAlignment = Alignment.Center
            ) { Icon(Icons.Outlined.CalendarMonth, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp)) }
            Spacer(modifier = Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(ev.title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    listOf(
                        formatDate(ev.begin) + if (!ev.allDay) " " + java.text.SimpleDateFormat("HH:mm", java.util.Locale.getDefault()).format(java.util.Date(ev.begin)) else "",
                        ev.calendar.ifBlank { ev.account }
                    ).filter { it.isNotBlank() }.joinToString(" • "),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                    maxLines = 1, overflow = TextOverflow.Ellipsis
                )
            }
        }
    }
}
