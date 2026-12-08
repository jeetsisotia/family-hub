# SARAH integration ledger
The canonical roadmap is [#172](https://github.com/jeetsisotia/family-hub/issues/172). See [coordination #118](https://github.com/jeetsisotia/family-hub/issues/118) and [release tracker #68](https://github.com/jeetsisotia/family-hub/issues/68).

## A01 baseline after Build 269

The 8 December 2026 baseline is the published Build 269 tree at `ee3489054dbaa4a329c819ea30eecf915f8fd49e` on `main`. The merge tree matches the validated integration candidate at `841a220781647ec53772a0efffab18844033c9f5`. Start subsequent work on `integration/sarah-next` from this merge. [Release](https://github.com/jeetsisotia/family-hub/releases/tag/build-269) · [APK validation](https://github.com/jeetsisotia/family-hub/actions/runs/48024779352) · [Web deployment](https://github.com/jeetsisotia/family-hub/actions/runs/48024738964)

The owner confirmed an in-place upgrade from 262 to 269, intact existing records, a step increase consistent with their walk, and a stable reading after reopening the app. This verifies the reported handset regression. [#174 acceptance](https://github.com/jeetsisotia/family-hub/issues/174#issuecomment-7515053257)

| Surface | Existing entry points and data contract | Evidence or gap |
|---|---|---|
| Navigation | Android has five primary tabs and nine App Hub groups with 57 unique explicit routes. Web has nine directory groups with 22 unique entries and 37 record specifications. The directories operate at different levels of detail. | Use the Android route IDs and Web keys as the inputs for A05 reachability checks. The older inventory in `docs/INVENTORY.md` describes a historical release. See [Android navigation](../app/src/main/java/com/familyhub/app/ui/navigation/MainNavHost.kt), [Android App Hub](../app/src/main/java/com/familyhub/app/ui/hub/Hubs.kt), and the [Web directory](../web/app-sections.mjs). |
| Records and money | Android `RecordRepository` and Web record adapters use `users/{uid}/{collection}/{id}` for private records and `families/{familyId}/{collection}/{id}` for family records. Expenses and typed items are distinct contracts. Firestore enforces the owner for private records, with active membership and section permissions governing family access. | Verify scope, collection, and ID together where records are merged or linked. See [Android repository](../app/src/main/java/com/familyhub/app/data/remote/RecordRepository.kt), [Web catalog](../web/record-catalog.mjs), and [rules](../firebase/firestore.rules). |
| Health | Daily readings live under `users/{uid}/activity`. Android assigns cumulative sensor deltas to a local date and scopes the cache by account. Web reads the same date-scoped activity, and shared family figures are explicit opt-in. | Owner handset acceptance, Build 269 upgrade checks, and the Web step regression all pass. See [DailySteps](../app/src/main/java/com/familyhub/app/health/DailySteps.kt) and [Web activity](../web/steps-activity.mjs). |
| Chat and calling | Family-scoped chats, direct calls, and group calls have separate participant checks. Chat access also has section permissions. Android call sessions and repository cleanup have distinct test harnesses. | Local harnesses passed 251 session checks across 29 scenarios, 68 authentication and membership checks, and 32 repository cleanup checks. These use inert I/O. Direct and group calling on two real devices still needs acceptance. See [call harnesses](../tools/call-test) and [rules](../firebase/firestore.rules). |
| Release | Android package `com.familyhub.app`, standard and SMS editions, and the registered signer are shared with Build 262. The Web app uses the existing Pages deployment. | Build 269 passed 223 emulator smoke checks, 8 Android 9 checks, and 48 checks across the three direct Build 262 paths. Build, lint, CodeQL, unit, Firestore, and browser CI passed on the identical integration tree. See [candidate CI](https://github.com/jeetsisotia/family-hub/pull/177/checks) and [release CI](https://github.com/jeetsisotia/family-hub/actions/runs/48024779352). |

The baseline recheck passed the release cost gate, repository security guardrails, the Web step regression, and all ten browser account-isolation scenarios. The browser fixtures made no live Firebase or provider requests.

The [branch reconciliation](SARAH_BRANCH_RECONCILIATION.md) records all 138 branch heads and 34 open PRs, including 13 dependency updates. It records ancestry, patch-equivalence evidence, and a preservation decision for every head. Branches with a different tree or unpaired commits remain available for per-feature review. [PR #175](https://github.com/jeetsisotia/family-hub/pull/175) was reviewed file by file. Its rollover, refreshed-day replacement, and daily-total behavior are covered by Build 269. Its optional tap-to-select weekly bars remain a separate A08 UI change and are preserved in the source PR.

## A02 Personal Home and account scope

Personal Home follows the record's collection on both clients. Android's separate My views in Money and the assistant check saved UIDs before matching legacy labels. A label without a UID can match an unambiguous full name. See [Home attribution](../app/src/main/java/com/familyhub/app/ui/hub/HomeAttribution.kt).

Android clears rows when the account, family or section permissions change. Shared listeners wait for server confirmation before showing a family's cached rows and can show offline edits once the listener is verified. Private records remain available independently of that confirmation. The PWA browser fixture tests both directions of the active-family profile contract and verifies that Personal and Family views stay scoped across account changes. See [Android regression](../tools/sync-test/RecordReadScopeTest.kt) and [PWA regression](../tools/web-test/browser-fixture-runner.mjs).

## Initial integration snapshot from 7 December 2026

Integration branch: integration/sarah-next. Start main SHA 31e3458b11d71bf86ffcbbc2ded0fd4961f7c66a. Main remains production. 135 branches discovered across two pages; cursor still present, final pagination not yet certified. 31 open PR search results.
## Disposition queue (file lists reviewed, not proof of equivalence)
|PR|Scope|Disposition pending diff/CI|
|---|---|---|
|175|HealthConnectSync, StepTracker, HealthScreen|First health review, preserve fix and tests|
|110|FASTag classifier and tests, unit workflow|Review local classifier; integrate without duplicate finance logic|
|108|Retire legacy AI probe, workflow/docs/tests|Cost-first review|
|111|Cost audit checker/tests|Cost-first review; overlap 117|
|107|Seven CI workflows|Reconcile with main, 110,108, other workflow PRs|
|176|Independent product review doc|Reference #172; preserve evidence, no competing plan|
|89,115,67|Master v9, Hark/DOT, family gaps, category/loan/web code|Preserve acceptance IDs; separate unique runtime from duplicate docs|
|20|Personal OS blueprint|Historical evidence; app-only decision supersedes conflicting launcher plans|
|48,59|Extensive overlapping web/native calls, auth, approval, tests, workflows|High-risk: compare exact heads with main, do not bulk merge|
|57|AI/security docs|Reconcile historical guidance|
|14|Provider keys, browser, platform memory, tests|Review current isolation against unique changes|
|18,19,22|BrowserAgentPanel, BrowserScreen, AssistantScreen, agent logic|Compare overlaps; single browser owner|
|17,13|Build workflow and progress doc|Compare current main; historical evidence|
|117|Telemetry, gradle, cost and CI|Hold pending owner/privacy/cost gate|
|27–37|Dependabot updates|Separate compatibility tests; no bulk upgrades|
## Safe retirement protocol
For each branch: record branch and head SHA; compare against current main and integration; classify identical/ancestor, patch-equivalent, unique, backup/evidence, active/dependency. For unique changes preserve source and review/test before integration. Record integration commit and verification, then close superseded PR with link and delete only eligible redundant branch after evidence and no open dependency. Keep backup/evidence refs; never force push. Never delete unmerged work or assume patch equivalence from file lists. One active integration branch, temporary task branches only as needed. One final draft candidate PR to main, owner approval before production merge/deploy/APK.
## Current verification
No runtime source changes or branch retirement in this initialization. Candidate tests not run. Existing PRs preserved. Branch head changes require fresh review. Exact-head CI, isolation, cost gate, signed upgrade and real device/PWA evidence required. Owner intervention format: decision, options, recommended option, impact, exact approval requested. Routine decisions delegated. Record progress and blockers in #118 and #172.
