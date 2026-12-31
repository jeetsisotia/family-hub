import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import com.familyhub.app.data.remote.SyncStatus
import java.lang.reflect.Modifier

private var checks = 0
private fun expect(name: String, condition: Boolean) {
    check(condition) { name }
    checks++
    println("PASS $name")
}

fun main() {
    // Reflection makes the shared-monitor invariant deterministic; no flaky timing/stress test.
    // With the previous code, setOnline and showForDemo were not synchronized on SyncStatus.
    val writers = SyncStatus::class.java.declaredMethods.filter {
        it.name in setOf("reportPending", "setOnline", "showForDemo")
    }
    expect("all three state writers serialize on the SyncStatus monitor",
        writers.size == 3 && writers.all { Modifier.isSynchronized(it.modifiers) && !Modifier.isStatic(it.modifiers) })

    val first = Network(1)
    val replacement = Network(2)
    val cm = ConnectivityManager(first)
    SyncStatus.watch(Context(cm))
    expect("initial connected default network", SyncStatus.flow.value.online)
    val listA = SyncStatus.openPendingListener()
    val listB = SyncStatus.openPendingListener()
    listA.report(2)
    expect("pending count appears", SyncStatus.flow.value.pending == 2)

    cm.available(replacement)
    cm.lost(first) // loss of the old network can arrive after new availability
    expect("late old default loss cannot mark replacement offline", SyncStatus.flow.value.online)
    expect("network handoff retains pending count", SyncStatus.flow.value.pending == 2)
    cm.lost(replacement)
    expect("loss of current default network marks offline", !SyncStatus.flow.value.online)
    listB.report(1)
    expect("pending list updates preserve offline state", !SyncStatus.flow.value.online && SyncStatus.flow.value.pending == 3)
    cm.available(first)
    expect("reconnection resumes online with pending count retained", SyncStatus.flow.value.online && SyncStatus.flow.value.pending == 3)
    listA.close()
    expect("closing one listener preserves the other count", SyncStatus.flow.value.pending == 1)
    listA.report(5) // The callback already passed the repository's active check when close happened.
    expect("a queued callback after close cannot resurrect a pending count", SyncStatus.flow.value.pending == 1)
    listA.close()
    expect("repeated close does not remove another live listener's count", SyncStatus.flow.value.pending == 1)
    listB.report(0)
    expect("a confirmed snapshot clears the count but keeps its subscription open", SyncStatus.flow.value.pending == 0)
    listB.report(4)
    expect("an open subscription can report new pending rows after zero", SyncStatus.flow.value.pending == 4)
    listB.close()
    expect("closing listeners clears their counts without disconnecting", SyncStatus.flow.value.online && SyncStatus.flow.value.pending == 0)
    val neverReported = SyncStatus.openPendingListener()
    neverReported.close()
    neverReported.report(1)
    expect("a listener closed before its first report cannot add a pending row", SyncStatus.flow.value.pending == 0)

    // Each of these independent service simulations has no further callbacks after its assertion.
    // The production application still registers its process-lifetime watcher only once.
    val lostBeforeRegistration = ConnectivityManager(first).apply {
        beforeRegistration = { lost(first) }
    }
    SyncStatus.watch(Context(lostBeforeRegistration))
    expect("loss just before callback registration cannot leave the initial state online", !SyncStatus.flow.value.online)

    val lostDuringSnapshot = ConnectivityManager(first).apply {
        afterCapabilitiesRead = { lost(first) }
    }
    SyncStatus.watch(Context(lostDuringSnapshot))
    expect("a loss callback beats the stale connected snapshot", !SyncStatus.flow.value.online)

    val availableDuringSnapshot = ConnectivityManager().apply {
        afterCapabilitiesRead = { available(replacement) }
    }
    SyncStatus.watch(Context(availableDuringSnapshot))
    expect("an availability callback beats the stale offline snapshot", SyncStatus.flow.value.online)
    availableDuringSnapshot.lost(replacement)
    expect("the winning callback establishes the current network", !SyncStatus.flow.value.online)

    val registrationFailure = ConnectivityManager(first).apply { rejectRegistration = true }
    SyncStatus.watch(Context(registrationFailure))
    expect("registration failure still leaves a best-effort initial snapshot", SyncStatus.flow.value.online)

    // Demo mode is terminal for this process, so exercise it last.
    SyncStatus.showForDemo(false, 7)
    cm.available(replacement)
    SyncStatus.openPendingListener().report(5)
    expect("late real updates cannot replace demo state", !SyncStatus.flow.value.online && SyncStatus.flow.value.pending == 7)
    println("ALL PASSED ($checks checks)")
}
