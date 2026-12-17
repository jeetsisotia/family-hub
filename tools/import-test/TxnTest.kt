import com.familyhub.app.money.TxnParser
import com.familyhub.app.money.StatementImport
import com.familyhub.app.money.SmsText

var failures = 0
fun check(name: String, cond: Boolean, detail: Any? = null) {
    if (cond) println("PASS $name") else { failures++; println("FAIL $name ${detail ?: ""}") }
}

fun main() {
    val now = 1_764_000_000_000L
    val a = TxnParser.parse("Rs.450.00 debited from A/c XX1234 on 24-11-26 to VPA swiggy@icici (UPI Ref No 432112345678). Not you? Call 18002586161 - HDFC Bank", "VM-HDFCBK", now, "SMS")
    check("upi debit parsed", a != null && !a.isCredit && a.amount == 450.0, a)
    check("upi ref", a?.refNo == "432112345678", a?.refNo)
    check("upi last4", a?.last4 == "1234", a?.last4)
    check("upi high confidence", a?.confidence == "HIGH", a?.confidence)
    val b = TxnParser.parse("INR 2,199.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at AMAZON PAY IN. Avl Lmt: INR 97,801.00. If not you, call 1800 2662", "AD-ICICIB", now, "SMS")
    check("card spend", b != null && b.method == "Credit card" && b.amount == 2199.0, b)
    check("card available limit", b?.availableLimit == 97801.0, b?.availableLimit)
    val c = TxnParser.parse("Dear Customer, Rs 25,000.00 credited to your A/c XXXXXX5678 on 25-11-2026 by NEFT from ACME PVT LTD. Avl Bal Rs 1,02,345.67 -SBI", "BZ-SBIINB", now, "SMS")
    check("credit parsed", c != null && c.isCredit && c.amount == 25000.0, c)
    check("balance parsed", c?.balance == 102345.67, c?.balance)
    val d = TxnParser.parse("Payment of Rs 3,804.00 received towards your HDFC Bank Credit Card XX4321. Thank you.", "VM-HDFCBK", now, "SMS")
    check("card payment detected", d != null && d.isCardPayment && d.isTransfer, d)
    val e = TxnParser.parse("Your OTP for transaction of Rs 999 is 123456. Do not share it with anyone.", "VM-HDFCBK", now, "SMS")
    check("otp skipped", e == null, e)
    val f = TxnParser.parse("Rs 500 paid", "SOMEONE", now, "SMS")
    check("vague message is low confidence or skipped", f == null || f.confidence == "LOW", f)
    val g = TxnParser.parse("Rs.12,601.00 debited from A/c XX1234 towards your HDFC Credit Card payment on 05-11-26. Avl Bal Rs 45,210.00", "VM-HDFCBK", now, "SMS")
    check("bank-side card payment", g != null && g.isCardPayment && !g.isCredit && g.balance == 45210.0, g)
    val r = TxnParser.parse("Rs.2,000.00 refunded to your A/c XX1234 on 25-11-26 by MYNTRA. Avl Bal Rs 47,210.00 - HDFC Bank", "VM-HDFCBK", now, "SMS")
    check("refund SMS is a refund, not income", r != null && r.isCredit && r.isRefund, r)
    val e2 = StatementImport.entryFor(r!!, emptyList(), "Shopping")
    check("refund entry lowers spending and is not income", e2["isRefund"] == true && e2["notExpense"] == true && e2["type"] == "INCOME", e2)
    val sal = TxnParser.parse("Rs.85,000.00 credited to A/c XX1234 on 01-11-26 by NEFT from ACME PVT LTD. Avl Bal Rs 1,30,210.00", "VM-HDFCBK", now, "SMS")
    check("salary credit is not a refund", sal != null && sal.isCredit && !sal.isRefund, sal)
    // Shared or pasted bank SMS (the app has no SMS-reading permission).
    val two = "Rs.450.00 debited from A/c XX1234 on 24-11-26 to VPA swiggy@icici (UPI Ref No 432112345678). Not you? Call 18002586161 - HDFC Bank\n\n" +
        "INR 2,199.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at AMAZON PAY IN. Avl Lmt: INR 97,801.00. If not you, call 1800 2662"
    val sh = SmsText.parse(two, now)
    check("shared: two messages separated by a blank line", sh.txns.size == 2 && sh.txns.map { it.amount }.toSet() == setOf(450.0, 2199.0), sh.txns)
    val oneLineEach = two.replace("\n\n", "\n")
    check("shared: one message per line also split", SmsText.parse(oneLineEach, now).txns.size == 2)
    check("shared: same SMS shared again has the same key", SmsText.parse(two, now).txns.map { it.key } == SmsText.parse(two, now + 86_400_000L).txns.map { it.key })
    check("shared: extra spaces don't change the key", SmsText.keyOf("Rs 5  paid  ") == SmsText.keyOf("rs 5 paid"))
    val mixed = SmsText.parse("Hi, see you at 6?\n\nYour OTP is 123456", now)
    check("shared: chat text and OTPs are not transactions", mixed.txns.isEmpty() && mixed.unread == 2, mixed)
    check("shared: a multi-line single SMS stays one message", SmsText.messages("Rs.450.00 debited from A/c XX1234\non 24-11-26 to VPA swiggy@icici").size == 1)
    instrumentChecks()
    inboxChecks()
    statementChecks()
    // A foreign-currency spend never takes a later rupee limit or balance as its amount.
    val fx = TxnParser.parse("USD 25.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at NETFLIX.COM. Avl Lmt: INR 1,23,456.00. If not you, call 1800 2662", "AD-ICICIB", now, "SMS")
    check("foreign spend (USD) is kept with its currency, the rupee limit is not its amount",
        fx != null && fx.foreignCurrency == "USD" && fx.foreignAmount == 25.0 && fx.amount == 0.0 && fx.rupeeUnknown && fx.confidence == "LOW", fx)
    val fx2 = TxnParser.parse("Txn of EUR 120.50 on HDFC Card XX9988 at BOOKING.COM on 20-11-26. Avl bal Rs 45,000", "VM-HDFCBK", now, "SMS")
    check("foreign spend (EUR): the rupee balance is not its amount", fx2 != null && fx2.foreignCurrency == "EUR" && fx2.foreignAmount == 120.5 && fx2.amount == 0.0, fx2)
    val fx3 = TxnParser.parse("USD 25.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM on 23-Nov-26. Charged INR 2,112.50. Avl Lmt: INR 1,23,456.00", "AD-ICICIB", now, "SMS")
    check("foreign spend with a stated rupee charge uses that charge, not the limit", fx3 != null && fx3.amount == 2112.5 && fx3.foreignAmount == 25.0 && !fx3.rupeeUnknown, fx3)
    val fx4 = TxnParser.parse("Spent \$12.99 on SBI Card XX1122 at SPOTIFY on 20-11-26. Avl Lmt INR 50,000", "VM-SBICRD", now, "SMS")
    check("a dollar sign reads as USD", fx4 != null && fx4.foreignCurrency == "USD" && fx4.foreignAmount == 12.99 && fx4.amount == 0.0, fx4)
    check("two different foreign spends do not share an import key",
        fx != null && TxnParser.parse("USD 30.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at NETFLIX.COM. Avl Lmt: INR 1,23,456.00", "AD-ICICIB", now, "SMS")!!.key != fx.key)
    if (fx != null) {
        val rec = StatementImport.entryFor(fx, emptyList(), "Entertainment")
        check("record keeps currency and amount, amount 0 and flagged for review",
            rec["foreignCurrency"] == "USD" && rec["foreignAmount"] == 25.0 && rec["amountInr"] == 0.0 && rec["sourceReviewRequired"] == true && rec["rupeeAmountMissing"] == true, rec)
    }
    if (fx3 != null) {
        val rec = StatementImport.entryFor(fx3, emptyList(), "Entertainment")
        check("stated rupee charge is recorded and not flagged missing", rec["amountInr"] == 2112.5 && rec["foreignCurrency"] == "USD" && rec["rupeeAmountMissing"] == null, rec)
    }
    val f4 = TxnParser.parse("USD25.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM on 23-Nov-26. Avl Lmt INR 90,000.00", "AD-ICICIB", now, "SMS")
    check("F4: USD25.00 with no space is a foreign spend, the limit is not its amount", f4 != null && f4.foreignCurrency == "USD" && f4.foreignAmount == 25.0 && f4.amount == 0.0, f4)
    val f5 = TxnParser.parse("Avl Lmt INR 1,23,456.00. USD 25.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM on 23-Nov-26", "AD-ICICIB", now, "SMS")
    check("F5: a rupee limit stated before the foreign spend is not its amount", f5 != null && f5.foreignCurrency == "USD" && f5.amount == 0.0, f5)
    val f5b = TxnParser.parse("Avl Lmt INR 1,23,456.00. Rs 500.00 spent on ICICI Bank Card XX4321 at SWIGGY on 23-Nov-26", "AD-ICICIB", now, "SMS")
    check("F5: an ordinary rupee spend after a stated limit still uses the spend", f5b != null && f5b.foreignCurrency == "" && f5b.amount == 500.0, f5b)
    val inrFirst = TxnParser.parse("INR 2,199.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at AMAZON (USD 26.40). Avl Lmt: INR 97,801.00", "AD-ICICIB", now, "SMS")
    check("rupee amount first still parsed, foreign mention after it ignored", inrFirst != null && inrFirst.amount == 2199.0, inrFirst)
    println(if (failures == 0) "ALL PASSED" else "$failures FAILED")
    kotlin.system.exitProcess(if (failures == 0) 0 else 1)
}


// What the last 4 digits belong to, and the payment mode, from real Indian alert wording.
fun instrumentChecks() {
    val now = 1_800_000_000_000L
    fun p(t: String, s: String = "alerts") = com.familyhub.app.money.TxnParser.parse(t, s, now, "Email")
    val upi = p("Rs.60.00 is debited from your account ending 2855 towards VPA abc@ybl (Star saloon) on 16-11-26.", "HDFC Bank InstaAlerts")
    check("account ending 2855 is an account, UPI", upi?.instrument == "account" && upi.method == "UPI" && upi.last4 == "2855", upi)
    val atm = p("Thank you for using your HDFC Bank Debit Card ending 9252 for ATM withdrawal for Rs 2000.00 on 10-11-26.", "HDFC Bank InstaAlerts")
    check("debit card ending 9252", atm?.instrument == "debit" && atm.last4 == "9252", atm)
    val axis = p("INR 330.00 was debited from your A/c no. XX0316. Date & Time: 28-03-25, 17:09:32 IST. Transaction Info: UPI/P2M/508770609798/SWIGGY", "alerts")
    check("Axis A/c XX0316 is an account", axis?.instrument == "account" && axis.last4 == "0316", axis)
    val known = listOf(
        mapOf("id" to "hdfc", "type" to "account", "bank" to "HDFC", "last4" to "2855"),
        mapOf("id" to "axis", "type" to "account", "bank" to "Axis Bank", "last4" to "2855"),
        mapOf("id" to "card", "type" to "card", "bank" to "HDFC", "last4" to "2855")
    )
    val valid = StatementImport.entryFor(upi!!, known, "Other")
    check("SMS source requires matching institution and instrument type", valid["accountId"] == "hdfc" && valid["cardId"] == null)
    val wrong = StatementImport.entryFor(upi, known.drop(1), "Other")
    check("a different institution's account is left for review", wrong["accountId"] == null && wrong["sourceReviewRequired"] == true)

    val cc = p("Rs.499.00 spent on your ICICI Bank Credit Card XX9007 at AMAZON on 12-11-26.", "credit_cards")
    check("credit card XX9007", cc?.instrument == "credit" && cc.method == "Credit card", cc)
    val tag = p("Rs.85.00 debited from your FASTag wallet for toll at Kherki Daula plaza on 12-11-26.", "IDFC FASTag")
    check("FASTag toll", tag?.method == "FASTag", tag)
    val accts = com.familyhub.app.money.AlertParser.accounts(listOfNotNull(upi, atm, axis, cc))
    check("kinds from alerts", accts.associate { it.last4 to it.kind } == mapOf("2855" to "account", "9252" to "debit_card", "0316" to "account", "9007" to "card"), accts.map { it.last4 + ":" + it.kind + ":" + it.bank })
    val parser = com.familyhub.app.money.AlertParser
    val equalSuffix = parser.accounts(listOf(upi, upi.copy(instrument = "credit"), upi.copy(instrument = "debit"),
        upi.copy(bank = "Axis Bank"), upi.copy(instrument = "")))
    check("a shared suffix does not merge different instrument types or issuers",
        equalSuffix.size == 4 && equalSuffix.map { it.key }.distinct().size == 4)
    val hdfc = equalSuffix.first { it.kind == "account" && it.bank == "HDFC Bank" }
    val existing = known[0] + ("_private" to true)
    check("known instrument suppression uses issuer, type, suffix and Personal scope",
        parser.hasSavedInstrument(hdfc, listOf(existing)) &&
            !parser.hasSavedInstrument(hdfc, listOf(known[0], known[1] + ("_private" to true), known[2] + ("_private" to true))))
}


// Reading the phone's SMS inbox: bank senders only, never OTPs, and the same message read twice is one entry.
fun inboxChecks() {
    val now = 1_800_000_000_000L
    val S = com.familyhub.app.money.SmsText
    check("bank sender with money is read", S.isBankSms("VM-HDFCBK", "Rs.60.00 debited from a/c **2855 on 21-11-26 to VPA x@ybl"))
    check("OTP is never read", !S.isBankSms("VM-HDFCBK", "123456 is your OTP for txn of Rs 500. Do not share."))
    check("a person's number is never read", !S.isBankSms("+919800000000", "Rs 500 sent, check"))
    val list = listOf(
        com.familyhub.app.money.SmsText.InboxSms(1, "VM-HDFCBK-S", "Rs.60.00 is debited from your account ending 2855 towards VPA abc@ybl (Star saloon) on 16-11-26.", now),
        com.familyhub.app.money.SmsText.InboxSms(2, "VM-HDFCBK-S", "Rs.60.00 is debited from your account ending 2855 towards VPA abc@ybl (Star saloon) on 16-11-26.", now),
        com.familyhub.app.money.SmsText.InboxSms(3, "AX-ICICIT", "Your OTP is 445566 for Rs 100 at Amazon", now),
        com.familyhub.app.money.SmsText.InboxSms(4, "JD-AXISBK", "INR 330.00 was debited from your A/c no. XX0316. Date & Time: 28-03-25. Transaction Info: UPI/P2M/1/SWIGGY", now))
    val r = S.parseInbox(list)
    check("inbox: 2 transactions, OTP skipped, copy dropped", r.txns.size == 2, r.txns.map { it.key })
    check("inbox: bank from the sender (HDFC, Axis)", r.txns.map { it.bank }.toSet() == setOf("HDFC Bank", "Axis Bank"), r.txns.map { it.bank })
    check("originals: the original sender, raw body and received time are retained for eligible transactions",
        r.originals.size == 2 && r.originals.values.contains(list.first()) && r.originals.values.contains(list.last()))
    check("originals: duplicated inbox metadata and OTPs do not become retained sources",
        r.originals.values.none { it.id == 2L || it.id == 3L })
    val exact = list.first().copy(body = "  " + list.first().body + "\r\n ")
    check("originals: normalization leaves the actual source body verbatim",
        S.parseInbox(listOf(exact)).originals.values.single().body == exact.body)
    check("originals: pasted text never claims verified device provenance",
        S.parse(exact.body, now).originals.isEmpty())

}


// Card statements from different issuers: the bill amount and the card number in each issuer's own wording.
fun statementChecks() {
    val now = 1_800_000_000_000L
    fun a(t: String, s: String) = com.familyhub.app.money.AlertParser.parse(t, s, now, "Email")
    val parser = com.familyhub.app.money.AlertParser
    check("bank alerts reject impossible dates instead of rolling into the next month",
        parser.parseDate("2027-02-29", now) == null && parser.parseDate("31 April 2027", now) == null &&
            parser.parseDate("29/02/2028", now) == com.familyhub.app.money.Ledger.importedNoon(2028, 2, 29))
    val icici = a("Amazon Pay ICICI Bank Credit Card Statement. Card No: 4375XXXXXXXX9007. Total Amount due Rs. 83,745.19 Minimum Amount due Rs. 4,190.00 Payment due by December 1, 2026.", "icicibank.com")
    check("ICICI statement: card 9007, total and minimum", icici?.kind == "card_due" && icici.last4 == "9007" && icici.amount == 83745.19 && icici.minDue == 4190.0 && icici.hasStatementTotal, icici)
    val axis = a("Your Axis Bank My Zone Credit Card Statement ending XX11 - November 2026. Total Payment Due INR 590.00 Minimum Payment Due INR 200.00 Payment Due Date 08/12/2026", "axisbank.com")
    check("Axis statement: ends with 11, total 590", axis?.kind == "card_due" && axis.last4 == "11" && axis.amount == 590.0 && axis.bank == "Axis Bank", axis)
    val reminder = a("ICICI Bank: Credit card ending 9007. Minimum due Rs. 300. Payment due by December 1, 2026.", "icicibank.com")
    check("due reminders without a statement total cannot replace a card statement", reminder?.hasStatementTotal == false, reminder)
    val hdfc = a("HDFC Bank Regalia Gold Credit Card XXXX XXXX XXXX 8071 statement. Total Dues Rs. 30,665.00 Minimum Due Rs. 1,540.00 Payment Due Date 03 Dec 2026", "hdfcbank.net")
    check("HDFC statement: 8071, Total Dues", hdfc?.kind == "card_due" && hdfc.last4 == "8071" && hdfc.amount == 30665.0, hdfc)
}
