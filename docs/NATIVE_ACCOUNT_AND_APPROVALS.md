# Native planner accounts and family approvals

This note describes the native account and approval hardening merged in [PR #56](https://github.com/jeetsisotia/family-hub/pull/56) and published in [Android build 214](https://github.com/jeetsisotia/family-hub/releases/tag/build-214) on 1 December 2026, from exact source `a23a183abb2861ae15bd291e16123f2d68929659`. The corresponding Firestore rules were deployed separately that day. Exact release, deployment and verification evidence is recorded in the [completion checklist](SARAH_AI_COMPLETION_PLAN.md). The changes keep the existing Android package/signing identity, Firebase project and provider credential protections.

## Planner focus belongs to an account and day

[`PlannerFocusStore`](../app/src/main/java/com/familyhub/app/core/platform/PlannerFocusStore.kt) stores focus under a UID-derived namespace and the local day in the existing phone preferences. Focus stays local to that phone. Binding a store requires a nonblank expected UID that matches the live Firebase user. The resulting lease captures that exact sign-in identity; a new binding, explicit invalidation, sign-out or account change prevents an older callback from reading or writing through it. Returning to the same UID does not restore an old lease.

The three existing focus writer paths now use that store:

| Writer | Account and session boundary |
| --- | --- |
| [`PlannerScreen`](../app/src/main/java/com/familyhub/app/ui/tools/PlannerScreen.kt) direct editing | Compose state follows UID, day and auth session. Disposal/auth changes invalidate the lease. Blank or mismatched sessions show an empty, disabled field. |
| [`AutomationEngine.run`](../app/src/main/java/com/familyhub/app/core/platform/Platform.kt) daily focus | Captures the initiating actor's UID before work begins, rechecks the live session before persistence and only fills that owner's blank day. |
| [`approvePending`](../app/src/main/java/com/familyhub/app/ui/platform/PlatformScreens.kt) local approval | Captures the initiating account before launching the coroutine; a delayed planner append must still hold the current lease before the proposal is resolved. |

Historical `focus_<day>` values have no recorded owner. The new code deliberately does not read, migrate, delete or assign those bytes to any account. They therefore do not appear as an account's focus. Their original owner cannot be determined from these entries.

The server-backed family approval path in [`SpaceScreens`](../app/src/main/java/com/familyhub/app/ui/platform/SpaceScreens.kt) also uses the store. Its `appendOnce` operation commits the appended focus and an account-scoped signature receipt together. A matching receipt avoids a second append, but still requires a successful synchronous commit on retry. Android preferences can change in memory even when `commit()` returns `false`; an unacknowledged in-memory receipt must not cause the cloud request to be marked done.

## Family decisions and execution

[`ApprovalExecutionRules`](../app/src/main/java/com/familyhub/app/core/platform/ApprovalExecutionRules.kt) supplies the rules used by the repository transaction and the native request UI. Decisions compare the exact request the adult reviewed. Execution accepts only supported automation payloads and rechecks the requester, selected family, current membership and the deciding adult's authority. Unsupported or changed requests remain unexecuted instead of being reported as done. Session checks cover sign-out/sign-in to the same UID as well as switching to another account.

For supported private reminder/task creation, the new APK creates a deterministic output record and completes the request in one Firestore transaction. A retry reuses the matching output; a conflicting or deleted destination is not overwritten. This retry protection belongs to the new execution path and cannot identify outputs previously created by older clients without its markers.

Local planner appends and notifications cannot be committed atomically with Firestore. The app rechecks authority before and after the local work, and only records request completion after the local receipt is durably acknowledged. An effect already shown or written cannot be undone if authority changes afterward. In particular, a crash after showing a notification but before saving its receipt can replay that notification. Disabled/failed notification delivery does not report a successful action.

Approval decisions and execution now require online Firestore transactions; they are not queued offline actions. The app does not turn an approval into permission to run an arbitrary payload, and these rules do not require every independent private or child write in the product to pass through approvals.

## Shared views and rules rollout

The new shared-copy and family-approval observers in [`RecordRepository`](../app/src/main/java/com/familyhub/app/data/remote/RecordRepository.kt) bind to the live account. A newly opened view remains empty until a server-confirmed snapshot arrives; cached or pending-write snapshots do not populate it. Shared-copy queries follow the source collection and section permissions, and an owner can query their own copies to revoke them. Account/permission changes rebuild the relevant listeners, failures clear protected rows, and disposed listeners cannot publish queued callbacks. These changes cover the updated shared-copy and approval observers; they do not make every repository query an online-only query.

The follow-up [`firebase/firestore.rules`](../firebase/firestore.rules) was published separately from the APK at 20:20 IST on 1 December 2026 and verified against source SHA-256 `dec6dd436706893ceb0fcb08558d4d55ef0ab540362532693b72ff401c75b470`. An APK install does not deploy rules. The rules require an active requester and a currently authorized adult guardian, administrator or family owner, reject both the child flag and `CHILD` role as approval authority, and restrict the requester lifecycle to pending → cancelled or approved → done. Source/section-scoped shared-copy queries are allowed while broader unauthorized reads remain denied.

For older clients, an ordinary approved → done update remains allowed when `decidedByUid` is recorded and still authorized. Pending, declined or cancelled requests cannot become done; revoked guardians and invalid old approvals intentionally fail. Deploying the rules does not upgrade older APKs to the new atomic output/execution behavior.

## Focused verification

The following checks passed locally on 1 December 2026; the planner and approval runners are also included in hosted unit CI. All eight hosted checks passed on exact PR #56 head `ef3863ee9f1694668e731abfb578285dff710a46` before merge. These focused regression checks complement the separately completed build 214 release gates; they do not establish physical-device validation.

| Runner | Result | What it exercises |
| --- | --- | --- |
| [`tools/planner-test/run.sh`](../tools/planner-test/run.sh) | 9 cases passed | Compiles the production planner store and account namespace helper unchanged with lightweight auth/preferences adapters, including memory-changing failed commits. |
| [`tools/platform-test/run-approvals.sh`](../tools/platform-test/run-approvals.sh) | 75 checks passed | Production approval execution, account session and listener gate helpers with transaction/storage fixtures. |
| [`firebase/rules-test`](../firebase/rules-test) | 143 cases passed | Actual Firestore emulator permission, transition, shared-query and existing security regressions. |

The nine planner cases cover same-day A → B → A separation and stale callbacks; day changes; blank/signed-out/mismatched sessions; untouched ownerless history; fresh same-UID auth identities and explicit invalidation; auth changes during reads or write preparation; separate planner/automation stores and delayed appends; signature-bound, account-local approval receipts; and failed commit retry across account changes and helper recreation. The preference adapter models memory changing despite a failed disk commit, then a later acknowledged commit without a duplicate append.

Run the lightweight native checks from the repository root with `kotlinc` and Java available:

```bash
bash tools/planner-test/run.sh
bash tools/platform-test/run-approvals.sh
```

`KOTLINC=/path/to/kotlinc` can select the compiler. For the rules suite, use the checked-in lockfile and Java, then run these commands from `firebase/rules-test`:

```bash
npm ci
./node_modules/.bin/firebase emulators:exec --only firestore --project demo-familyhub 'node --test --test-reporter=tap'
```

These helper fixtures do not execute Compose or Android disk I/O, and the emulator checks do not deploy production rules. [Build APK #214](https://github.com/jeetsisotia/family-hub/actions/runs/46672930592) separately passed its signed APK builds/audits, full smoke run (200 PASS, 0 FAIL, 0 SKIP) and Android 9 gate (8/8), then published the tested `a23a183` source. The [completion checklist](SARAH_AI_COMPLETION_PLAN.md) records the representative 19 full-smoke plus 12 Android 9 screenshot review, its compact-label/scroll-edge limitations, the deployed rules and published asset digests. Physical-device and owner-controlled integration checks remain outstanding.
