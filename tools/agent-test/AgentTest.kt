import com.familyhub.app.core.agent.AgentLogic
import com.familyhub.app.core.agent.AgentLogic.Mode
import com.familyhub.app.core.agent.AgentLogic.StepKind
import com.familyhub.app.core.agent.AgentLogic.StepState
import com.familyhub.app.core.agent.AgentLogic.TaskState
import com.familyhub.app.core.agent.AgentLogic.Task
import com.familyhub.app.core.agent.AgentLogic.Cab
import com.familyhub.app.core.agent.AgentLogic.Job
import com.familyhub.app.ui.tools.ToolMath

var fails = 0
fun check(name: String, ok: Boolean) { println("CHECK $name: " + if (ok) "PASS" else "FAIL"); if (!ok) fails++ }
fun near(a: Double, b: Double, tol: Double = 1e-6) = kotlin.math.abs(a - b) <= tol * maxOf(1.0, kotlin.math.abs(b))

fun main() {
    // Approval rules
    check("booking always needs approval in trusted mode", AgentLogic.needsApproval(StepKind.BOOK, Mode.TRUSTED))
    check("payment always needs approval", AgentLogic.needsApproval(StepKind.PAY, Mode.TRUSTED))
    check("send message always needs approval", AgentLogic.needsApproval(StepKind.SEND_MESSAGE, Mode.TRUSTED))
    check("opening a page in trusted mode goes ahead", !AgentLogic.needsApproval(StepKind.OPEN_PAGE, Mode.TRUSTED))
    check("opening a page in approval mode waits", AgentLogic.needsApproval(StepKind.OPEN_PAGE, Mode.APPROVAL))

    // Task flow
    val cab = Cab("Home", "Airport", "uber")
    check("cab with drop is valid", AgentLogic.cabProblems(cab).isEmpty())
    check("cab without drop is refused", AgentLogic.cabProblems(Cab("", "", "uber")).isNotEmpty())
    check("cab with unknown service refused", AgentLogic.cabProblems(Cab("", "X", "taxi")).isNotEmpty())
    var t = Task("1", "Cab", "cab", AgentLogic.cabSteps(cab))
    t = AgentLogic.advance(t, Mode.TRUSTED)
    check("trusted: prepare runs", t.currentStep?.state == StepState.RUNNING)
    t = AgentLogic.complete(t); t = AgentLogic.advance(t, Mode.TRUSTED)
    t = AgentLogic.complete(t); t = AgentLogic.advance(t, Mode.TRUSTED)
    check("trusted: book step waits for you", t.state == TaskState.NEEDS_YOU && t.currentStep?.kind == StepKind.BOOK)
    val paused = AgentLogic.pause(t)
    check("pause holds the task", AgentLogic.advance(paused, Mode.TRUSTED).state == TaskState.PAUSED)
    check("resume continues", AgentLogic.resume(paused).state == TaskState.RUNNING)
    t = AgentLogic.approve(t); t = AgentLogic.complete(t); t = AgentLogic.advance(t, Mode.TRUSTED)
    check("not done before you confirm the result", t.state != TaskState.DONE)
    t = AgentLogic.approve(t); t = AgentLogic.complete(t, "Uber showed: driver on the way")
    check("done only after confirmation step", t.state == TaskState.DONE && t.progress == 1f)
    check("cancel a finished task does nothing", AgentLogic.cancel(t).state == TaskState.DONE)
    val f = AgentLogic.fail(AgentLogic.advance(Task("2", "x", "x", AgentLogic.cabSteps(cab)), Mode.TRUSTED), "No network")
    check("fail marks task failed", f.state == TaskState.FAILED)
    check("retry resets the failed step", AgentLogic.retry(f).currentStep?.state == StepState.WAITING)

    // Jobs
    val a = Job("Acme", "Android Developer", "https://www.linkedin.com/jobs/view/123456/?refId=abc")
    val b = Job("ACME ", "android  developer", "")
    val c = Job("Other", "Role", "https://linkedin.com/jobs/view/123456")
    check("same LinkedIn id is a duplicate", AgentLogic.isDuplicate(c, listOf(a)))
    check("same company and role is a duplicate", AgentLogic.isDuplicate(b, listOf(a)))
    check("different job is not a duplicate", !AgentLogic.isDuplicate(Job("Beta", "QA", ""), listOf(a)))
    val note = AgentLogic.coverNote(mapOf("name" to "Jeet"), a)
    check("cover note marks missing facts instead of inventing", note.contains("[add your experience]") && note.contains("Jeet"))
    check("profile gaps listed", AgentLogic.profileGaps(mapOf("name" to "J")).contains("Skills"))
    check("success words detected", AgentLogic.claimsSuccess("Your ride is booked") && !AgentLogic.claimsSuccess("opened Uber"))

    // Browser agent safety
    check("password field is secret", AgentLogic.isSecretField("Email", "password"))
    check("OTP field is secret", AgentLogic.isSecretField("Enter OTP"))
    check("CVV is secret", AgentLogic.isSecretField("cvv"))
    check("name field is not secret", !AgentLogic.isSecretField("First name", "text"))
    check("captcha page hands over", AgentLogic.handOver("https://x.com", "Please complete the CAPTCHA") != null)
    check("checkout hands over", AgentLogic.handOver("https://shop.in/checkout", "") != null)
    check("ordinary page does not hand over", AgentLogic.handOver("https://news.in/a", "hello") == null)

    // Calculator
    check("2+3*4 = 14", ToolMath.eval("2+3×4") == 14.0)
    check("brackets", ToolMath.eval("(2+3)*4") == 20.0)
    check("power right-assoc", ToolMath.eval("2^3^2") == 512.0)
    check("percent", ToolMath.eval("50%") == 0.5)
    check("sin 30 deg", near(ToolMath.eval("sin(30)"), 0.5))
    check("sin pi rad", ToolMath.eval("sin(π)", radians = true) == 0.0)
    check("factorial", ToolMath.eval("5!") == 120.0)
    check("negative", ToolMath.eval("-3+-2") == -5.0)
    check("sqrt", ToolMath.eval("√(16)") == 4.0)
    check("divide by zero errors", runCatching { ToolMath.eval("1/0") }.isFailure)
    check("bad input errors", runCatching { ToolMath.eval("2+") }.isFailure)
    check("format drops zeros", ToolMath.format(0.1 + 0.2) == "0.3" && ToolMath.format(14.0) == "14")
    // Units
    check("1 km = 1000 m", near(ToolMath.convert("Length", 1.0, "km", "m"), 1000.0))
    check("100 C = 212 F", near(ToolMath.convert("Temperature", 100.0, "°C", "°F"), 212.0))
    check("1 pound = 0.4536 kg", near(ToolMath.convert("Weight", 1.0, "pound", "kg"), 0.45359237))
    check("1 GB = 1024 MB", near(ToolMath.convert("Data", 1.0, "GB", "MB"), 1024.0))
    // Fitness
    check("1RM 100x10 = 133.3", near(ToolMath.oneRepMax(100.0, 10), 133.3333, 1e-3))
    check("volume", ToolMath.volume(listOf(60.0 to 10, 70.0 to 8)) == 1160.0)
    check("clock", ToolMath.clock(90_000) == "01:30" && ToolMath.clock(3_661_000) == "1:01:01")

    tripChecks()
    println(if (fails == 0) "ALL PASSED" else "$fails FAILED")
    if (fails > 0) kotlin.system.exitProcess(1)
}

fun tripChecks() {
    val day = 86_400_000L
    val trip = AgentLogic.Trip("Goa", 10 * day, 14 * day, 40_000.0, 4)
    check("trip valid", AgentLogic.tripProblems(trip).isEmpty())
    check("trip ending before start refused", AgentLogic.tripProblems(trip.copy(endMillis = 5 * day)).isNotEmpty())
    check("trip without destination refused", AgentLogic.tripProblems(trip.copy(destination = "")).isNotEmpty())
    val steps = AgentLogic.tripSteps(trip)
    check("trip has a booking step you do", steps.any { it.kind == AgentLogic.StepKind.BOOK })
    check("trip steps name their agents", steps.take(4).all { it.title.contains("agent:") })
    check("saving records needs approval in approval mode", AgentLogic.needsApproval(AgentLogic.StepKind.SAVE_RECORD, AgentLogic.Mode.APPROVAL))
    check("saving records runs in trusted mode", !AgentLogic.needsApproval(AgentLogic.StepKind.SAVE_RECORD, AgentLogic.Mode.TRUSTED))
    check("international checklist has passports", AgentLogic.tripChecklist(trip, true).any { it.contains("Passport") })
    check("domestic checklist has no visa", AgentLogic.tripChecklist(trip, false).none { it.contains("Visa") })
}
