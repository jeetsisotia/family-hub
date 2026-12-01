import android.content.SharedPreferences
import com.familyhub.app.core.platform.PlannerFocusStore
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser

/** Failed commit changes memory, as Android does, but leaves the simulated disk unchanged. */
private class Preferences : SharedPreferences {
    val memory = mutableMapOf<String, String>()
    val disk = mutableMapOf<String, String>()
    var failCommit = false
    var writes = 0
    var afterRead: (() -> Unit)? = null
    var afterPrepare: (() -> Unit)? = null
    override fun getString(key: String, fallback: String?): String? {
        val value = memory[key] ?: fallback
        afterRead?.also { afterRead = null; it() }
        return value
    }
    override fun edit(): SharedPreferences.Editor = object : SharedPreferences.Editor {
        private val changes = mutableMapOf<String, String?>()
        override fun putString(key: String, value: String?): SharedPreferences.Editor {
            changes[key] = value
            afterPrepare?.also { afterPrepare = null; it() }
            return this
        }
        private fun updateMemory() {
            writes++
            changes.forEach { (key, value) -> if (value == null) memory.remove(key) else memory[key] = value }
        }
        override fun apply() { updateMemory(); disk.clear(); disk.putAll(memory) }
        override fun commit(): Boolean {
            updateMemory()
            if (failCommit) return false
            disk.clear(); disk.putAll(memory)
            return true
        }
    }
    fun reopen(): Preferences = Preferences().also { it.memory.putAll(disk); it.disk.putAll(disk) }
}

private val auth = FirebaseAuth.getInstance()
private const val DAY = 1_796_083_200_000L
private fun signIn(uid: String): FirebaseUser = FirebaseUser(uid).also { auth.currentUser = it }
private fun expect(value: Boolean, message: String) { check(value) { message } }

fun main() {
    var passed = 0
    fun test(name: String, action: () -> Unit) {
        auth.currentUser = null
        action()
        passed++
        println("PASS: $name")
    }

    test("A to B to A preserves each same-day value and rejects old callbacks") {
        val prefs = Preferences(); val store = PlannerFocusStore(prefs)
        signIn("alice"); val a = store.bind("alice", DAY)
        expect(store.write(a, "Alice private focus"), "Alice write failed")
        signIn("bob"); val b = store.bind("bob", DAY)
        expect(store.read(b).isEmpty(), "Bob inherited Alice's focus")
        expect(!store.write(a, "late Alice callback"), "A stale callback wrote after switching")
        expect(store.write(b, "Bob private focus"), "Bob write failed")
        signIn("alice"); val returned = store.bind("alice", DAY)
        expect(store.read(returned) == "Alice private focus", "Alice's value was lost or replaced")
        expect(!store.write(a, "resurrected callback"), "Returning to Alice revived the older lease")
        expect(!store.write(b, "Bob callback"), "Bob's callback wrote into Alice's session")
        signIn("bob"); expect(store.read(store.bind("bob", DAY)) == "Bob private focus", "Bob's stored value changed")
    }

    test("day changes isolate values and invalidate the previous day's callback") {
        val store = PlannerFocusStore(Preferences()); signIn("alice")
        val first = store.bind("alice", DAY); expect(store.write(first, "Today"), "First day failed")
        val next = store.bind("alice", DAY + 86_400_000L)
        expect(store.read(next).isEmpty(), "Another day's focus appeared")
        expect(!store.write(first, "late day edit"), "Previous day's callback stayed active")
        expect(store.write(next, "Tomorrow"), "Next day failed")
        expect(store.read(store.bind("alice", DAY)) == "Today", "Returning to the first day lost its value")
    }

    test("blank, signed-out and mismatched sessions cannot read or mutate stored values") {
        val prefs = Preferences(); val store = PlannerFocusStore(prefs)
        signIn("alice"); expect(store.write(store.bind("alice", DAY), "Owned"), "Seed failed")
        val original = prefs.memory.toMap(); val writes = prefs.writes
        for (uid in listOf(null, "", " ", "bob")) {
            val lease = store.bind(uid, DAY)
            expect(lease == null && store.read(lease).isEmpty(), "An invalid owner got a lease or value")
            expect(!store.write(lease, "invalid") && !store.append(lease, "invalid"), "An invalid owner wrote")
        }
        auth.currentUser = null
        expect(store.bind("alice", DAY) == null, "A signed-out owner got a lease")
        signIn(" ")
        expect(store.bind(" ", DAY) == null, "A blank authenticated UID got a lease")
        expect(prefs.memory == original && prefs.writes == writes, "Invalid sessions changed preferences")
    }

    test("ownerless historical focus remains untouched and is never assigned to an account") {
        val prefs = Preferences()
        prefs.edit().putString("focus_$DAY", "Unknown old owner's text").apply()
        val store = PlannerFocusStore(prefs)
        for (uid in listOf("alice", "bob")) {
            signIn(uid); val lease = store.bind(uid, DAY)
            expect(store.read(lease).isEmpty(), "The ownerless value was adopted by $uid")
            expect(store.write(lease, "$uid new focus"), "Scoped write failed")
        }
        expect(prefs.memory["focus_$DAY"] == "Unknown old owner's text", "Legacy bytes were removed or rewritten")
        expect(prefs.disk["focus_$DAY"] == "Unknown old owner's text", "Legacy disk value changed")
    }

    test("fresh auth identity and explicit invalidation reject same-UID stale sessions") {
        val store = PlannerFocusStore(Preferences()); signIn("alice")
        val original = store.bind("alice", DAY); expect(store.write(original, "Saved"), "Seed failed")
        signIn("alice") // A new sign-in can arrive before Compose receives the auth callback.
        expect(store.read(original).isEmpty() && !store.write(original, "late"), "Same UID revived another auth lifetime")
        val current = store.bind("alice", DAY); expect(store.read(current) == "Saved", "Fresh sign-in lost owned data")
        store.invalidate()
        expect(!store.isCurrent(current) && !store.write(current, "disposed"), "A disposed/auth-invalidated lease wrote")
    }

    test("auth changes during storage reads or write preparation fail closed") {
        val prefs = Preferences(); val store = PlannerFocusStore(prefs); signIn("alice")
        val lease = store.bind("alice", DAY); expect(store.write(lease, "Private"), "Seed failed")
        prefs.afterRead = { signIn("bob") }
        expect(store.read(lease).isEmpty(), "A late storage read exposed the old account")
        signIn("alice"); val next = store.bind("alice", DAY); val writes = prefs.writes
        prefs.afterPrepare = { signIn("bob") }
        expect(!store.write(next, "late prepared write"), "Prepared write ignored the changed owner")
        expect(prefs.writes == writes, "An invalidated prepared editor persisted")
        signIn("alice"); expect(store.read(store.bind("alice", DAY)) == "Private", "The stale write changed stored focus")
    }

    test("planner and automation helpers share owned storage while delayed appends reject account changes") {
        val prefs = Preferences(); val planner = PlannerFocusStore(prefs); val automation = PlannerFocusStore(prefs)
        signIn("alice"); val page = planner.bind("alice", DAY); val action = automation.bind("alice", DAY)
        expect(planner.write(page, "Manual focus"), "Manual write failed")
        expect(automation.append(action, "• Approved task"), "The automation did not reach the same owner's planner")
        expect(planner.read(page) == "Manual focus\n• Approved task", "The two call sites used separate or unscoped data")
        val scheduled = { automation.append(action, "• Late callback") }
        signIn("bob"); val bob = planner.bind("bob", DAY)
        expect(!scheduled() && planner.read(bob).isEmpty(), "A delayed callback crossed into Bob's session")
        signIn("alice"); val returned = planner.bind("alice", DAY)
        expect(!scheduled(), "An account round trip revived the scheduled callback")
        expect(planner.read(returned) == "Manual focus\n• Approved task", "A stale callback changed Alice's saved focus")
    }

    test("approval append and receipt are idempotent, signature-bound and account-local") {
        val prefs = Preferences(); val store = PlannerFocusStore(prefs); signIn("alice")
        val lease = store.bind("alice", DAY)
        expect(store.write(lease, "Existing"), "Seed failed")
        expect(store.appendOnce(lease, "• Approved task", "family:approval", "payload-A"), "First append failed")
        expect(store.appendOnce(lease, "• Approved task", "family:approval", "payload-A"), "Matching retry failed")
        expect(store.read(lease) == "Existing\n• Approved task", "Retry duplicated focus")
        expect(!store.appendOnce(lease, "• Different task", "family:approval", "payload-B"), "Changed payload reused a receipt")
        signIn("bob"); val b = store.bind("bob", DAY)
        expect(store.appendOnce(b, "• Bob task", "family:approval", "payload-B"), "Alice's receipt blocked Bob's account")
        expect(store.read(b) == "• Bob task", "Bob inherited Alice's focus")
        signIn("alice"); expect(store.read(store.bind("alice", DAY)) == "Existing\n• Approved task", "Bob's approval changed Alice")
    }

    test("failed commits cannot report a durable approval receipt, including after A to B to A") {
        val prefs = Preferences(); var store = PlannerFocusStore(prefs); signIn("alice")
        var lease = store.bind("alice", DAY); expect(store.write(lease, "Existing"), "Seed failed")
        val before = prefs.disk.toMap(); prefs.failCommit = true
        expect(!store.appendOnce(lease, "• Once", "approval", "signature"), "Failed commit was reported as done")
        expect(prefs.memory != prefs.disk && prefs.disk == before, "Fixture must model Android's memory-changing commit failure")
        expect(!store.appendOnce(lease, "• Once", "approval", "signature"), "An unpersisted in-memory receipt was accepted")
        signIn("bob"); store.bind("bob", DAY)
        signIn("alice"); store = PlannerFocusStore(prefs); lease = store.bind("alice", DAY)
        expect(!store.appendOnce(lease, "• Once", "approval", "signature"), "Account round trip hid the failed durability")
        expect(prefs.disk == before, "Failed retry changed disk")
        prefs.failCommit = false
        expect(store.appendOnce(lease, "• Once", "approval", "signature"), "Durable retry failed")
        val reopened = PlannerFocusStore(prefs.reopen()); val restored = reopened.bind("alice", DAY)
        expect(reopened.read(restored) == "Existing\n• Once", "Retry lost or duplicated the append")
        expect(reopened.appendOnce(restored, "• Once", "approval", "signature"), "Persisted receipt was not reusable")
        expect(reopened.read(restored) == "Existing\n• Once", "Reopened receipt duplicated the append")
    }

    println("Planner focus: $passed passed")
}
