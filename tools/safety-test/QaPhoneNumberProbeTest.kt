import com.familyhub.app.safety.SafetyLogic

/**
 * QA probe of the emergency-contact number readers (SafetyLogic.cleanPhone / waNumber / samePhone), synthetic numbers only.
 * An SOS goes to whatever these return, so a number that is accepted but cannot be dialled is a silent failure of the safety feature.
 * FINDING lines are report-only; QA_STRICT_PHONE=1 makes them fail.
 */
private var findings = 0; private var checks = 0
private fun expect(id: String, what: String, got: Any?, want: Any?) {
    checks++
    if (got == want) println("PASS $id $what -> $got") else { findings++; println("FINDING $id $what -> got $got, expected $want") }
}
fun main() {
    // documented behaviour (control)
    expect("P-1", "'+91 98765 43210' for SMS", SafetyLogic.cleanPhone("+91 98765 43210"), "+919876543210")
    expect("P-2", "10-digit number for WhatsApp", SafetyLogic.waNumber("98765 43210"), "919876543210")
    // numbers people really type
    expect("P-3", "'0091 98765 43210' (00 international prefix) for WhatsApp (wa.me takes no leading zeros)", SafetyLogic.waNumber("0091 98765 43210"), "919876543210")
    expect("P-4", "'0091 98765 43210' for SMS keeps working as +91 or 0091 (not lost)", SafetyLogic.cleanPhone("0091 98765 43210")?.let { it.endsWith("919876543210") }, true)
    expect("P-5", "Devanagari digits '९८७६५४३२१०' are refused or converted to ASCII digits (SMS needs 0-9)", SafetyLogic.cleanPhone("\u096F\u096E\u096D\u096C\u096B\u096A\u0969\u0968\u0967\u0966")?.all { it in '0'..'9' || it == '+' } ?: true, true)
    expect("P-6", "Arabic-Indic digits are refused or converted to ASCII digits", SafetyLogic.cleanPhone("\u0669\u0668\u0667\u0666\u0665\u0664\u0663\u0662\u0661\u0660")?.all { it in '0'..'9' || it == '+' } ?: true, true)
    expect("P-7", "a plus in the middle ('98765+43210') is refused", SafetyLogic.cleanPhone("98765+43210"), null)
    expect("P-8", "a 10-digit number starting 0 ('0987654321') is not turned into 91 + 0987654321", SafetyLogic.waNumber("0987654321")?.startsWith("910"), false)
    expect("P-9", "two different people in different countries with the same last 10 digits are not 'the same phone' (+1 987 654 3210 vs +91 98765 43210)",
        SafetyLogic.samePhone("+1 987 654 3210", "+91 98765 43210"), false)
    expect("P-10", "'+91 98765 43210' equals '09876543210' and '9876543210' (control)", SafetyLogic.samePhone("+91 98765 43210", "09876543210") && SafetyLogic.samePhone("9876543210", "09876543210"), true)
    expect("P-11", "extension text is refused ('98765 43210 ext 12')", SafetyLogic.cleanPhone("98765 43210 ext 12"), null)
    expect("P-12", "15 digits max, 16 refused", SafetyLogic.cleanPhone("+" + "1".repeat(16)), null)
    println(if (findings == 0) "ALL PASSED ($checks checks)" else "FINDINGS: $findings of $checks")
    if (findings > 0 && System.getenv("QA_STRICT_PHONE") == "1") System.exit(1)
}
