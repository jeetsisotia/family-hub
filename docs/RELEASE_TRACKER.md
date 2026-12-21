# Release handover index

Use [RELEASE_SAFETY.md](RELEASE_SAFETY.md), actual exact-head workflow definitions and [#68](https://github.com/jeetsisotia/family-hub/issues/68) as release authority. This dated 21 Dec 2026 snapshot is not permission to release.

Latest release: [SARAH AI 2.1.368](https://github.com/jeetsisotia/family-hub/releases/tag/build-368), main b4fe2180db8544cb5e55ea3af7b571c7937567c3. Next [#288](https://github.com/jeetsisotia/family-hub/pull/288), exact 2af1bc982ad94baf37aa552213bd4a056b84c830, draft, not approved. Exact-head workflow conclusions refreshed 21 Dec (not a new test execution):

| Workflow | Run | Conclusion |
|---|---|---|
| Android PR build | [50531625321](https://github.com/jeetsisotia/family-hub/actions/runs/50531625321) | success |
| Unit tests | [50531625527](https://github.com/jeetsisotia/family-hub/actions/runs/50531625527) | success |
| Cloud emulator QA | [50531625391](https://github.com/jeetsisotia/family-hub/actions/runs/50531625391) | success |
| Web preview | [50531625485](https://github.com/jeetsisotia/family-hub/actions/runs/50531625485) | success |
| Android compile | [50531625374](https://github.com/jeetsisotia/family-hub/actions/runs/50531625374) | success |
| Code security analysis | [50531625500](https://github.com/jeetsisotia/family-hub/actions/runs/50531625500) | success |
| Firestore rules | [50531625331](https://github.com/jeetsisotia/family-hub/actions/runs/50531625331) | success |

These are workflow conclusions, not a fresh job-by-job audit by the handover author. Mandatory job/shard completeness must be verified at release; independent REQUEST CHANGES remains decisive. No signed 369 artifact/upgrade, release or physical acceptance claimed. #287 superseded. Isolated source-approved ingredients do not advance the candidate by themselves.

Release procedure: one coordinator claims exact head; confirm current mandatory checks and individual jobs/shards plus regressions; independent reviewer without author conflict approves exact head; resolve all critical risks and cost/security checks. Respect established merge protection and release workflow, verify exact main head, one signed artifact, signer/package/version and in-place upgrade over published baseline, all smoke shards/gates and SHA-256. Publish only verified release scope; record links/head/digest/results on #68/#118/#172. No manual asset upload, no bypass, no production data or signing edits. If failure, inspect actual logs, fix on isolated authorized branch, add regression, fresh review and one coordinated CI. Retain rollback-forward procedure. Physical acceptance separate, not falsely certified. 31 Dec target remains stretch; no fabricated deadlines or completion.

No PR/CI dispatch/merge or release is authorized by this documentation handover. Integrate docs through next appropriately reviewed noncompeting PR; sign-off on code is unaffected.
