import com.familyhub.app.core.agent.TaskSummaryCrypto
import com.familyhub.app.core.agent.TaskSummaryCrypto.Envelope

fun main() {
    var n = 0
    fun ok(c: Boolean, what: String) { check(c) { "FAILED: $what" }; n++ }
    val text = """[{"id":"a","t":"Book flights to Goa","s":"BLOCKED","u":5,"b":"Needs OTP"}]"""
    val pass = "correct horse battery"

    val e = TaskSummaryCrypto.seal("u1", pass, text.toByteArray(), 100000)
    ok(TaskSummaryCrypto.open("u1", pass, e)?.toString(Charsets.UTF_8) == text, "round trip")
    ok(!(e.c + e.s + e.n).contains("Goa"), "envelope holds no readable task text")
    ok(TaskSummaryCrypto.open("u1", "wrong passphrase!", e) == null, "wrong passphrase fails")
    ok(TaskSummaryCrypto.open("u2", pass, e) == null, "another account fails")
    ok(TaskSummaryCrypto.open("u1", pass, e.copy(c = e.c.dropLast(4) + if (e.c.endsWith("AAAA")) "BBBB" else "AAAA")) == null, "tampering fails")
    ok(TaskSummaryCrypto.open("u1", pass, e.copy(i = 1)) == null, "weak round count refused")
    ok(TaskSummaryCrypto.seal("u1", pass, text.toByteArray(), 100000).s != e.s, "fresh salt each time")
    ok(runCatching { TaskSummaryCrypto.seal("u1", "short", text.toByteArray(), 100000) }.isFailure, "weak passphrase refused")
    ok(runCatching { TaskSummaryCrypto.seal("u\"1", pass, text.toByteArray(), 100000) }.isFailure, "odd account id refused")
    ok(TaskSummaryCrypto.open("u\"1", pass, e) == null, "odd account id cannot open")

    // Made by web/task-summary.mjs for uid-1: both sides must read each other's envelopes.
    val fromWeb = Envelope(1, 100000, "L7IlQaclIkMUY/hc2xtWdQ==", "FvlgX18lyvOM6NJr",
        "UNfprO8+gD4dCZAnHKg/yNsVfWbycL9tG3dQkCt9Q3Fh0qgobzYmB7WE/xcxWwuTREztuaDbbOXtm4LB1Hmb4WGyGS8/+zcP/VWmPqxrr+rhOF9uXTFyZnOE")
    ok(TaskSummaryCrypto.open("uid-1", pass, fromWeb)?.toString(Charsets.UTF_8) == text, "the phone reads what the web format produces")
    println("ALL PASSED ($n checks)")
}
