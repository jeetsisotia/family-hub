# Native planner accounts and family approvals

This note describes the native account and approval hardening prepared on 1 December 2026. Publication and deployment status belong in the [completion checklist](SARAH_AI_COMPLETION_PLAN.md). The changes keep the existing Android package/signing identity, Firebase project and provider credential protections.

## Planner focus belongs to an account and day

[`PlannerFocusStore`](../app/src/main/java/com/familyhub/app/core/platform/PlannerFocusStore.kt) stores focus under a UID-derived namespace and the local day in the existing phone preferences. Focus stays local to that phone. Binding a store requires a nonblank expected UID that matches the live Firebase user. The resulting lease captures that exact sign-in identity; a new binding, explicit invalidation, sign-out or account change prevents an older callback from reading or writing through it. Returning to the same UID does not restore an old lease.

The three existing focus writer paths now use that store:

| Writer | Account and session boundary |
| --- | --- |
| [`PlannerScreen`](../app/src/main/java/com/familyhub/app/ui/tools/PlannerScreen.kt) direct editing | Compose state follows UID, day and auth session. Disposal/auth changes invalidate the lease. Blank or mismatched sessions show an empty, disabled field. |
| [`AutomationEngine.run`](../app/src/main/java/com/familyhub/app/core/platform/Platform.kt) daily focus | Captures the initiating actor's UID before work begins, rechecks the live session before persistence and only fills that owner's blank day. |
| [`approvePending`](../app/src/main/java/com/familyhub/app/ui/platform/PlatformScreens.kt) local approval | Captures the initiating account before launching the coroutine; a delayed planner append must still hold the current lease before the proposal is resolved. |

Historical `focus_<day>` values have no recorded owner. The new code deliberately does not read, migrate, delete or assign those bytes to any account. They therefore do not appear as an account's focus. Their original owner cannot be determined from these entries.

The earlier feature branch also used a known-owner format, `focus_<SHA-256 UID>_<day>`. That format remains a read-only fallback when the current account's `focus_v2` slot is absent. An explicitly cleared current slot takes precedence. New edits preserve the earlier bytes and retain the existing focus text; switching accounts or losing the exact session during either read prevents the old result from being displayed.

The server-backed family approval path in [`SpaceScreens`](../app/src/main/java/com/familyhub/app/ui/platform/SpaceScreens.kt) also uses the store. Its `appendOnce` operation commits the appended focus and an account-scoped signature receipt together. A matching receipt avoids a second append, but still requires a successful synchronous commit on retry. Android preferences can change in memory even when `commit()` returns `false`; an unacknowledged in-memory receipt must not cause the cloud request to be marked done.

## Family decisions and execution

[`ApprovalExecutionRules`](../app/src/main/java/com/familyhub/app/core/platform/ApprovalExecutionRules.kt) supplies the rules used by the repository transaction and the native request UI. Decisions compare the exact request the adult reviewed. Execution accepts only supported automation payloads and rechecks the requester, selected family, current membership and the deciding adult's authority. Unsupported or changed requests remain unexecuted instead of being reported as done. Session checks cover sign-out/sign-in to the same UID as well as switching to another account.

For supported private reminder/task creation, the new APK creates a deterministic output record and completes the request in one Firestore transaction. A retry reuses the matching output; a conflicting or deleted destination is not overwritten. This retry protection belongs to the new execution path and cannot identify outputs previously created by older clients without its markers.

Local planner appends and notifications cannot be committed atomically with Firestore. The app rechecks authority before and after the local work, and only records request completion after the local receipt is durably acknowledged. An effect already shown or written cannot be undone if authority changes afterward. In particular, a crash after showing a notification but before saving its receipt can replay that notification. Disabled/failed notification delivery does not report a successful action.

The feature integration additionally retains [`ApprovalExecutionLifetime`](../app/src/main/java/com/familyhub/app/core/platform/ApprovalExecutionLifetime.kt) around the repository and local action. Account/family replacement, selection failure, disposed screens and cancelled or late asynchronous work cannot revive an older lease. Local execution and its owner receipt use the same synchronous lifetime boundary, so an account switch after a displayed effect cannot drop the receipt and cause a retry solely because the scope changed. Existing known-owner approval receipts remain recognized when adopting the planner store's combined append/receipt path.

Approval decisions and execution now require online Firestore transactions; they are not queued offline actions. The app does not turn an approval into permission to run an arbitrary payload, and these rules do not require every independent private or child write in the product to pass through approvals.

## Shared views and rules rollout

The new shared-copy and family-approval observers in [`RecordRepository`](../app/src/main/java/com/familyhub/app/data/remote/RecordRepository.kt) bind to the live account. A newly opened view remains empty until a server-confirmed snapshot arrives; cached or pending-write snapshots do not populate it. Shared-copy queries follow the source collection and section permissions, and an owner can query their own copies to revoke them. Account/permission changes rebuild the relevant listeners, failures clear protected rows, and disposed listeners cannot publish queued callbacks. These changes cover the updated shared-copy and approval observers; they do not make every repository query an online-only query.

The follow-up [`firebase/firestore.rules`](../firebase/firestore.rules) must be deployed separately from the APK. They require an active requester and a currently authorized adult guardian, administrator or family owner, reject both the child flag and `CHILD` role as approval authority, and restrict the requester lifecycle to pending → cancelled or approved → done. Source/section-scoped shared-copy queries are allowed while broader unauthorized reads remain denied.

Readback on 1 December 2026 from the [active Firestore rules editor](https://console.firebase.google.com/u/1/project/family-hub-1465f/firestore/databases/-default-/security/rules), version shown as **8:20 PM Asia/Calcutta**, matched this tested 543-line file after normalizing the copied text's line endings. Both SHA-256 hashes are `dec6dd436706893ceb0fcb08558d4d55ef0ab540362532693b72ff401c75b470`. This verification only read the active rules; it did not deploy or alter production data. No additional rules deployment is needed for this exact revision. A later rules revision requires its own readback.

For older clients, an ordinary approved → done update remains allowed when `decidedByUid` is recorded and still authorized. Pending, declined or cancelled requests cannot become done; revoked guardians and invalid old approvals intentionally fail. Deploying the rules does not upgrade older APKs to the new atomic output/execution behavior.

## Focused verification

The following checks passed locally on 1 December 2026. They are focused regression evidence, not a completed APK release or physical-device validation.

| Runner | Result | What it exercises |
| --- | --- | --- |
| [`tools/planner-test/run.sh`](../tools/planner-test/run.sh) | 12 cases passed | Compiles the production planner store and account namespace helper unchanged with lightweight auth/preferences adapters, including memory-changing failed commits and preservation of earlier known-owner focus. |
| [`tools/platform-test/run-approvals.sh`](../tools/platform-test/run-approvals.sh) | 75 checks passed | Production approval execution, account session and listener gate helpers with transaction/storage fixtures. |
| [`tools/security-test/run-approval-lifetime.sh`](../tools/security-test/run-approval-lifetime.sh) | 67 checks passed | Production account/family lifetime and executor, including the real local-completion helper under concurrent invalidation and owner-receipt retry. |
| [`firebase/rules-test`](../firebase/rules-test) | 143 cases passed | Actual Firestore emulator permission, transition, shared-query and existing security regressions. |

The twelve planner cases cover same-day A → B → A separation and stale callbacks; day changes; blank/signed-out/mismatched sessions; untouched ownerless history; fresh same-UID auth identities and explicit invalidation; auth changes during reads or write preparation; separate planner/automation stores and delayed appends; signature-bound, account-local approval receipts; failed commit retry across account changes and helper recreation; earlier known-owner text retention; explicit clearing; and account changes during the previous-format fallback. The preference adapter models memory changing despite a failed disk commit, then a later acknowledged commit without a duplicate append. A temporary negative control removing only the fallback fails the intended retention assertion; production code remains unchanged.

Run the lightweight native checks from the repository root with `kotlinc` and Java available:

```bash
bash tools/planner-test/run.sh
bash tools/platform-test/run-approvals.sh
bash tools/security-test/run-approval-lifetime.sh
```

`KOTLINC=/path/to/kotlinc` can select the compiler. For the rules suite, use the checked-in lockfile and Java, then run these commands from `firebase/rules-test`:

```bash
npm ci
./node_modules/.bin/firebase emulators:exec --only firestore --project demo-familyhub 'node --test --test-reporter=tap'
```

These helper fixtures do not execute Compose or Android disk I/O. The emulator checks do not deploy production rules. The final candidate still needs its exact-source hosted checks, APK signing/permission audit, full emulator run, screenshot review, Android 9 gate and real-device checks recorded in the completion checklist.
