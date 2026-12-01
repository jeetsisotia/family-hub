package com.familyhub.app.calling

// The separate session harness uses the real managers. These spies isolate auth callback wiring.
object CallManager {
    var resets = 0
    var privateState = ""
    internal fun resetSession() { resets++; privateState = "" }
}
object GroupCallManager {
    var resets = 0
    var privateState = ""
    internal fun resetSession() { resets++; privateState = "" }
}
