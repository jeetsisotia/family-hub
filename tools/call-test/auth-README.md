# Call authentication and membership regression harness

Run from the repository root with JDK 17 and Kotlin 1.9.24:

```sh
bash tools/call-test/run-auth-isolation.sh
```

`KOTLINC` can point to a compiler outside `PATH`. `KOTLIN_COROUTINES_JAR` can override the coroutines jar distributed alongside that compiler. Compilation uses a temporary directory that the script removes when it exits. The unit-test workflow runs this script as a required suite.

The harness compiles the production `AuthRepository.kt` and `CallSessionLifetime.kt`. The Firebase and CredentialManager adapters are inert stubs, and the call managers are reset spies. The separate `run-session-isolation.sh` suite exercises the production managers; `run-cleanup-isolation.sh` exercises the production call repositories.

The Firebase stub can deliver a callback after its listener has been removed, replace the current Firebase user before an auth listener runs, and mark membership snapshots as cached or locally pending. This exercises the real repository callbacks and lifetime guards under the following conditions:

- Different-account and same-UID authentication replacement, including A → B → A and a same-object sign-in after an observed sign-out.
- F1 → F2 → F1 with late callbacks from the first family observer.
- Missing, malformed, removed, pending or denied membership; cached or pending ACTIVE data cannot create or revive a lease.
- Profile errors and deletion, followed by recovery through a new current membership observer.
- A failed family selection restoring a fresh lease while old work stays invalid.
- Duplicate auth observations and disposal/recreation of UI auth collectors preserving the process-owned valid call identity.
- Sign-out held inside `CredentialManager.clearCredentialState`, proving both managers are invalidated before that suspend point; an unavailable credential provider still reaches Firebase sign-out.

No real credentials, network endpoints or Firebase data are used. Unrequested Firebase reads/writes/deletes and sign-in calls throw in the stub. These tests establish callback ordering and guard behavior. Android lifecycle rendering, microphone/camera permission dialogs, background services, PiP, WebRTC transport and live OAuth still require device verification.
