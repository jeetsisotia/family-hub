# Native call isolation checks

These tests use synthetic accounts, local coroutines and inert platform adapters. They do not place calls, request microphone/camera permissions, contact Firebase, read credentials or use a paid service.

- `GroupCallTest.kt` covers the existing pure group-call rules.
- `run-session-isolation.sh` compiles the production call-session controller and both call managers with test repositories, media engines and notification/service hooks. Its paused operations and delayed callbacks exercise account/family changes, round trips, permission actions and cleanup while preserving a current session across Activity recreation.
- `run-auth-isolation.sh` compiles the production `AuthRepository` and call-session controller against inert SDK adapters. It checks process-owned auth/profile/membership observations, stale listener rejection, server-confirmed membership, and invalidation before asynchronous sign-out work.
- `run-cleanup-isolation.sh` compiles the **production `CallRepository` and `GroupCallRepository`**, using inert Firestore/task types only at the SDK boundary. It pauses a signal deletion, changes the initiating lifetime, then resumes it to verify that no later delete is sent. It also covers cancellation, already-revoked sessions, intended signal paths and ordinary best-effort failures.

Run the isolation harnesses from the repository root:

```sh
bash tools/call-test/run-session-isolation.sh
bash tools/call-test/run-auth-isolation.sh
bash tools/call-test/run-cleanup-isolation.sh
```

The runners use `kotlinc` and its bundled coroutines JAR. Set `KOTLINC` and `KOTLIN_COROUTINES_JAR` when the compiler or JAR is installed elsewhere. Temporary compiled files are removed when each runner exits.

These checks verify the production control flow with deterministic adapters. Actual WebRTC audio/video, Android permission UI, background/PiP behavior on a device and signed-in Firebase account switching still need device verification. An already-issued server write cannot be rolled back by cancelling its caller; the guards prevent later requests and stale local state from crossing the session boundary.
