import com.familyhub.app.core.security.AccountScope
import com.familyhub.app.core.security.AccountSecretCipher
import com.familyhub.app.core.security.AccountSessionGate
import com.familyhub.app.money.SmsConsent
import com.familyhub.app.widget.WidgetPrivacy
import java.util.Base64
import javax.crypto.KeyGenerator

/** Regression checks for the actual vault format and browser account-transition gate. No Android runtime needed. */
fun main() {
    var checked = 0
    fun expect(condition: Boolean, message: String) {
        check(condition) { message }
        checked++
    }
    fun rejects(message: String, block: () -> Unit) = expect(runCatching(block).isFailure, message)

    expect("Aa".hashCode() == "BB".hashCode(), "The regression input must reproduce the legacy slot collision")
    val ownerA = AccountScope.secretSlot("Aa")
    val ownerB = AccountScope.secretSlot("BB")
    expect(ownerA != ownerB, "Colliding legacy UIDs must have distinct secret slots")
    expect(AccountScope.key("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "Account keys must be stable SHA-256")
    expect(AccountScope.key("Aa")!!.matches(Regex("[0-9a-f]{64}")), "Account filenames must not expose raw UIDs")
    expect(AccountScope.key("Aa") != AccountScope.key("Aa "), "Do not trim distinct account identifiers")
    expect(AccountScope.key("") == null && AccountScope.key("  ") == null, "Signed-out identities have no account store")
    rejects("A blank identity cannot own a vault slot") { AccountScope.secretSlot("") }
    expect(AccountScope.isLegacySecretSlot("k_840"), "Retire old hashCode slots")
    expect(!AccountScope.isLegacySecretSlot(ownerA), "Retain the new owner-bound values")
    expect(!AccountScope.isLegacySecretSlot("blob_123"), "Do not delete the independent PR24 blob format")

    val key = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    val value = "private token · नमस्ते 🔒"
    val encrypted = AccountSecretCipher.encrypt(key, ownerA, value)
    expect(AccountSecretCipher.decrypt(key, ownerA, encrypted) == value, "Round-trip Unicode credentials")
    expect(AccountSecretCipher.decrypt(key, ownerA, AccountSecretCipher.encrypt(key, ownerA, "")) == "", "Round-trip empty values")
    expect(encrypted != AccountSecretCipher.encrypt(key, ownerA, value), "Repeated saves must use fresh IVs")
    rejects("Copying ciphertext to a different account must fail authentication") {
        AccountSecretCipher.decrypt(key, ownerB, encrypted)
    }
    rejects("Changing a secret's namespace must fail authentication") {
        AccountSecretCipher.decrypt(key, AccountScope.secretSlot("career:Aa"), encrypted)
    }
    val otherKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    rejects("A different keystore key must not read the secret") { AccountSecretCipher.decrypt(otherKey, ownerA, encrypted) }
    val parts = encrypted.split(':')
    val changedCiphertext = Base64.getDecoder().decode(parts[2]).apply { this[0] = (this[0].toInt() xor 1).toByte() }
    rejects("Modified ciphertext must fail authentication") {
        AccountSecretCipher.decrypt(key, ownerA, "v2:${parts[1]}:${Base64.getEncoder().encodeToString(changedCiphertext)}")
    }
    val changedIv = Base64.getDecoder().decode(parts[1]).apply { this[0] = (this[0].toInt() xor 1).toByte() }
    rejects("Modified IVs must fail authentication") {
        AccountSecretCipher.decrypt(key, ownerA, "v2:${Base64.getEncoder().encodeToString(changedIv)}:${parts[2]}")
    }
    listOf("", "${parts[1]}:${parts[2]}", "v1:${parts[1]}:${parts[2]}", "v2:not-base64!:???", "v2::", "$encrypted:extra").forEach {
        rejects("Malformed or owner-ambiguous legacy ciphertext must be rejected") { AccountSecretCipher.decrypt(key, ownerA, it) }
    }

    val smsOwner = AccountScope.key("Aa")
    expect(SmsConsent.canChange(null, "Aa"), "An account can explicitly opt in on an unbound device")
    expect(!SmsConsent.canRead(null, "Aa", null, null), "An unscoped legacy toggle cannot grant SMS access")
    expect(SmsConsent.canRead(smsOwner, "Aa", "original", "original"), "Only the owner with the current grant can read")
    expect(!SmsConsent.canChange(smsOwner, "BB"), "A new account cannot take over the linked phone inbox")
    expect(!SmsConsent.canRead(smsOwner, "BB", "original", "original"), "A UID collision cannot inherit inbox access")
    expect(!SmsConsent.canRead(smsOwner, "", "original", "original"), "Signed-out accounts cannot read bank SMS")
    expect(!SmsConsent.canRead(smsOwner, "Aa", "replacement", "original"), "Re-enabling access invalidates the previous grant")
    expect(!SmsConsent.canRead(null, "Aa", null, "original"), "Revoking access ends an in-progress SMS read")

    val widgetFamily = WidgetPrivacy.family("selected-family")
    expect(WidgetPrivacy.canShow(smsOwner, widgetFamily, "Aa", "selected-family"), "The launcher can show the current owner's verified family summary")
    expect(!WidgetPrivacy.canShow(smsOwner, widgetFamily, "BB", "selected-family"), "A different account never sees a previous launcher summary")
    expect(!WidgetPrivacy.canShow(smsOwner, widgetFamily, null, "selected-family"), "The launcher masks family data at sign-out")
    expect(!WidgetPrivacy.canShow(null, null, "Aa", "selected-family"), "Legacy scope-free snapshots on disk never render")
    expect(!WidgetPrivacy.canShow(smsOwner, null, "Aa", "selected-family"), "An inactive family cannot expose an older summary")
    expect(!WidgetPrivacy.canShow(smsOwner, widgetFamily, "Aa", "other-family"), "Same account switching families masks the old summary")
    expect(!WidgetPrivacy.canShow(smsOwner, widgetFamily, "Aa", null), "Cold start or lost proof masks persisted details")
    expect(!WidgetPrivacy.canShow(smsOwner, widgetFamily, "Aa", ""), "Verified personal scope is not family-widget authorization")
    expect(WidgetPrivacy.canShow(smsOwner, WidgetPrivacy.family("other-family"), "Aa", "other-family"), "New family snapshot renders only once its proof matches")

    val ready = List(5) { true }
    expect(WidgetPrivacy.summaryReady(true, true, "family", ready), "All initial emissions permit an available-record summary")
    expect(!WidgetPrivacy.summaryReady(false, true, "family", ready), "Unresolved profile blocks publication")
    expect(!WidgetPrivacy.summaryReady(true, false, "family", ready), "Inactive membership blocks publication")
    expect(!WidgetPrivacy.summaryReady(true, true, "", ready), "Blank family blocks publication")
    expect(!WidgetPrivacy.summaryReady(true, true, "family", ready.dropLast(1)), "Missing collection blocks publication")
    expect(!WidgetPrivacy.summaryReady(true, true, "family", ready.dropLast(1) + false), "Missing emission blocks publication")
    expect(setOf("periods", "gym", "vitals", "medicines").all { it in WidgetPrivacy.healthRoutes }, "Sensitive health routes are excluded")
    expect(WidgetPrivacy.overviewHeading(0, 0, false) == "No due items shown", "No false all-clear on partial data")
    expect(WidgetPrivacy.shoppingHeading(0) == "No shopping items shown", "No false empty shopping assertion")
    expect(WidgetPrivacy.overviewHeading(1, 2, true).startsWith("Available:"), "Due count qualifies available data")
    expect(WidgetPrivacy.shoppingHeading(2).startsWith("Available:"), "Shopping count qualifies available data")

    val gate = AccountSessionGate()
    expect(!gate.permits("Aa"), "A fresh process must not expose an unverified browser profile")
    val firstA = gate.begin("Aa")
    expect(!gate.permits("Aa"), "Browser remains blocked while deletion is pending")
    expect(gate.complete(firstA) && gate.permits("Aa"), "Only completed cleanup unlocks its owner")
    expect(!gate.permits("BB"), "The legacy hash collision must not share a browser session")
    val firstB = gate.begin("BB")
    expect(!gate.permits("Aa") && !gate.permits("BB"), "Transition locks both the old and new account")
    expect(!gate.complete(firstA), "A late old cleanup callback must not unlock the new account")
    expect(gate.complete(firstB) && gate.permits("BB"), "The current cleanup may unlock the current account")
    val secondA = gate.begin("Aa")
    expect(!gate.complete(firstA), "An A-to-B-to-A switch must reject callbacks from the first A session")
    expect(!gate.complete(firstB), "The B callback must also be stale after a return to A")
    expect(gate.complete(secondA) && gate.permits("Aa") && !gate.permits("BB"), "Only the newest A session is usable")
    val signedOut = gate.begin(null)
    expect(!gate.permits("Aa") && !gate.complete(signedOut), "Sign-out must never open a browser account")
    val blank = gate.begin("  ")
    expect(!gate.complete(blank) && !gate.permits("  "), "A blank owner must remain blocked")
    gate.begin("Aa")
    expect(!gate.permits("Aa"), "A failed or timed-out reset remains closed without completion")
    println("Account security regression checks passed: $checked")
}
