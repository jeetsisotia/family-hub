# Local sync-status regression fixture

This fixture runs the production `SyncStatus` and `SyncMath` JVM code against
test-only Android system-service stubs and the **real** coroutines library. It
does not use an emulator, network, Firebase, or device account.

From the repo root, with Kotlin and the same coroutines jar as the existing
record-scope test installed:

```sh
A=app/src/main/java/com/familyhub/app
COROUTINES=/path/to/kotlinx-coroutines-core-jvm.jar
kotlinc "$A/data/remote/SyncStatus.kt" "$A/data/remote/SyncMath.kt" \
  tools/sync-test/Stub.kt tools/sync-test/sync-status-stubs/*.kt \
  tools/sync-test/SyncStatusRaceTest.kt -cp "$COROUTINES" \
  -include-runtime -d /tmp/sync-status-race.jar
java -cp "/tmp/sync-status-race.jar:$COROUTINES" SyncStatusRaceTestKt
```

The monitor invariant is deterministic, rather than hoping to provoke races
in a timed thread stress test. Explicit callback ordering checks the stale
old-network loss after the replacement becomes available. Registration and
capability-read hooks simulate a transition before subscription, a callback
overlapping the initial snapshot (in both directions), and registration
failure. Subscription-lifetime checks simulate a callback that already entered when its
listener was closed, closure before a first report, and repeated close; they also verify
that a live listener can report again after a zero snapshot. The fixture does not establish
real-device network validation or reachability. The existing
flow's connectivity criterion (availability / Internet capability) is unchanged.
