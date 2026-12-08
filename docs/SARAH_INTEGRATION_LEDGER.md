# SARAH integration ledger
2026-12-07. Canonical execution roadmap: https://github.com/jeetsisotia/family-hub/issues/172. Coordination: #118. Release: #68. This ledger is evidence, not a second roadmap.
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
