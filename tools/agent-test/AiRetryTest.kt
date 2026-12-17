import com.familyhub.app.ui.ai.AiRecordId

var failures = 0
fun check(name: String, ok: Boolean) { if (ok) println("PASS $name") else { failures++; println("FAIL $name") } }

fun main() {
    val a = "0f1e2d3c4b5a69788796a5b4c3d2e1f0"
    check("same card gives the same record id on every attempt", AiRecordId.forAttempt(a) == AiRecordId.forAttempt(a))
    check("a retry after a failed save reuses the first attempt's id", (1..5).map { AiRecordId.forAttempt(a) }.toSet().size == 1)
    check("two different cards never share an id", AiRecordId.forAttempt(a) != AiRecordId.forAttempt("ffffffffffffffffffffffffffffffff"))
    check("ids are plain letters and digits, safe as a record id", AiRecordId.forAttempt("a-b_c d!e").all { it.isLetterOrDigit() })
    check("ids start with ai and are bounded", AiRecordId.forAttempt(a).startsWith("ai") && AiRecordId.forAttempt(a).length <= 26)
    check("different random attempt ids differ", (1..200).map { AiRecordId.forAttempt(java.util.UUID.randomUUID().toString()) }.toSet().size == 200)
    println(if (failures == 0) "ALL PASSED" else "$failures FAILED")
    kotlin.system.exitProcess(if (failures == 0) 0 else 1)
}
