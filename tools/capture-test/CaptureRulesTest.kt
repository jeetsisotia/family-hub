import com.familyhub.app.ui.platform.CaptureRules
import com.familyhub.app.ui.platform.CaptureRules.FileResult

var failed = 0
fun check(n: String, ok: Boolean) { println((if (ok) "PASS " else "FAIL ") + n); if (!ok) failed++ }

fun main() {
    check("a capture is visible to the account that shared it", CaptureRules.visibleTo("u1", "u1"))
    check("another account on the same phone does not see it", !CaptureRules.visibleTo("u1", "u2"))
    check("captures made before owners were recorded stay visible (nothing disappears)", CaptureRules.visibleTo("", "u2"))
    check("room while under 500", CaptureRules.hasRoom(499))
    check("a full inbox refuses instead of dropping the oldest", !CaptureRules.hasRoom(500))
    check("a complete copy of a known size is kept", CaptureRules.check(1234, 1234, false) == FileResult.OK)
    check("a complete copy of unknown size is kept", CaptureRules.check(1234, null, false) == FileResult.OK)
    check("a copy that stopped at the limit is refused, not truncated", CaptureRules.check(CaptureRules.MAX_FILE_BYTES, null, true) == FileResult.TOO_LARGE)
    check("a declared size over 20 MB is refused before copying", CaptureRules.check(0, 25L * 1024 * 1024, false) == FileResult.TOO_LARGE)
    check("a copy shorter than the declared size is incomplete", CaptureRules.check(1000, 1234, false) == FileResult.INCOMPLETE)
    check("an empty copy is incomplete", CaptureRules.check(0, null, false) == FileResult.INCOMPLETE)
    if (failed > 0) { println("FAILED $failed"); System.exit(1) }
    println("ALL PASSED (capture rules)")
}
