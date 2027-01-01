import com.familyhub.app.health.StepEstimates
import java.io.File
import kotlin.math.abs

fun main() {
    var n = 0; var fails = 0
    fun check(name: String, ok: Boolean) { n++; if (!ok) { fails++; println("FAIL $name") } }
    fun near(a: Double?, b: Double) = a != null && abs(a - b) < 1e-9
    check("same formula as before", near(StepEstimates.km(10_000, 165.0), 10_000 * (165.0 * 0.415 / 100) / 1000) && near(StepEstimates.kcal(10_000, 65.0), 400.0))
    check("in proportion to the weight", near(StepEstimates.kcal(10_000, 78.0), 480.0))
    check("no height, no distance", StepEstimates.km(10_000, null) == null); check("no weight, no calories", StepEstimates.kcal(10_000, null) == null)
    check("no steps, no numbers", StepEstimates.km(null, 165.0) == null && StepEstimates.kcal(null, 65.0) == null)
    check("zero steps is a real zero", near(StepEstimates.km(0, 165.0), 0.0) && near(StepEstimates.kcal(0, 65.0), 0.0))
    for (bad in listOf(0.0, -5.0, 1.65, Double.NaN, Double.POSITIVE_INFINITY)) check("height $bad", StepEstimates.km(10, bad) == null)
    for (bad in listOf(0.0, -5.0, 900.0, Double.NaN)) check("weight $bad", StepEstimates.kcal(10, bad) == null)
    check("negative steps", StepEstimates.km(-1, 165.0) == null && StepEstimates.kcal(-1, 65.0) == null)
    check("nothing missing", StepEstimates.missing(10, 165.0, 65.0) == null); check("no steps: nothing to ask for", StepEstimates.missing(null, null, null) == null)
    check("asks for both", StepEstimates.missing(10, null, null)!!.contains("height and weight"))
    check("asks only for height", StepEstimates.missing(10, null, 65.0)!!.let { "height" in it && "weight" !in it })
    check("asks only for weight", StepEstimates.missing(10, 165.0, null)!!.let { "weight" in it && "height" !in it })
    val screen = File("app/src/main/java/com/familyhub/app/ui/health/HealthScreen.kt").readText()
    check("Health shows these numbers and no stand-in person", "StepEstimates.km(" in screen && "StepEstimates.kcal(" in screen && "?: 165.0" !in screen && "?: 65.0" !in screen)
    println("StepEstimates: $n checks, $fails failures")
    if (fails == 0) println("ALL PASSED") else kotlin.system.exitProcess(1)
}
