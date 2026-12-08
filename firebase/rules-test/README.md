# Firestore rules tests

`rules.test.mjs` checks `../firestore.rules` in the Firestore emulator, with made-up data in a `demo-familyhub` project. It never touches the real database.

They cover:
- **Families:** signed-out, stranger, pending, member, Family Admin and Super Admin access.
- **Invites:** lookup by code only; codes cannot be listed; only admins can create or change them, and an existing code cannot be reassigned to another family.
- **Joining:** a new member always starts as pending without admin privileges or the owner role.
- **Roles:** who can make admins and remove members.
- **Shared entries:** members move them to Recently deleted; only admins delete them for good.
- **Only me records:** owner-only, including against the Super Admin.
- **Chat access:** section permissions also protect chat metadata and attachment uploads; direct chats remain limited to their members.

The **Firestore rules tests** workflow runs them on GitHub (Actions → Firestore rules tests → Run workflow). To run them on a computer use Node 22.19 or newer within the Node 22 line, or Node 24, and Java 21:

```
npm ci
npm test
```

New rules are published in the Firebase console only after these tests pass. The rules that were live before are kept next to them for rollback.

The dependency lockfile fixes the test tooling versions so CI and local runs use the same dependency tree.
Rules tests validate the local file; they do not verify which rules are deployed or audit existing production records.

## Test-tool dependency security (1 December 2026)

These dependencies run the local rules tests. They do not change the Android Firebase configuration or deploy any database rules.

| Dependency | Previous locked version | Current locked version | Reason |
| --- | --- | --- | --- |
| `firebase-tools` | 13.35.1 | 15.37.0 | Supported CLI release with a maintained `tar` dependency. |
| `tar` | 6.2.1 | 7.5.24 | Removes the vulnerable archive dependency; no major-version override is needed. |
| `undici` used by Firebase 10 | 6.19.7 | 6.29.1 | Scoped override for Firebase's exact old pin; stays within Undici 6. |
| `@grpc/grpc-js` used by Firebase 10 | 1.9.16 | 1.14.7 | Scoped override for the old 1.9 range; stays within gRPC 1. |
| `uuid` used by `gaxios` 6.7.1 | 9.0.1 | 11.1.1 | Override only this consumer after checking its CommonJS import and no-argument `v4()` call. |

The `undici` override addresses advisories including [GHSA-2m5v-pch6-74hx](https://github.com/advisories/GHSA-2m5v-pch6-74hx) and [GHSA-rfgv-xxqx-mfg5](https://github.com/advisories/GHSA-rfgv-xxqx-mfg5).
The gRPC override addresses [GHSA-m9gg-hp2v-232j](https://github.com/advisories/GHSA-m9gg-hp2v-232j).
The `tar` upgrade addresses advisories including [GHSA-23hp-3jrh-7fpw](https://github.com/advisories/GHSA-23hp-3jrh-7fpw) and [GHSA-34x7-hfp2-rc4v](https://github.com/advisories/GHSA-34x7-hfp2-rc4v).
Remove the scoped overrides when an intentionally tested Firebase SDK upgrade stops requiring the older versions.

The UUID override addresses [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq). The locked `gaxios` 6.7.1 is the only consumer of UUID: its [source](https://github.com/googleapis/gaxios/blob/v6.7.1/src/gaxios.ts) imports `v4` to generate a multipart boundary without arguments. UUID 11.1.1 retains the [CommonJS export](https://github.com/uuidjs/uuid/blob/v11.1.1/package.json) and this API, unlike the later ESM-only major releases. The project's supported Node 22.19+/24 runtime already exceeds UUID 11's requirements. Remove this override when a tested upstream Gaxios upgrade no longer needs it. This removes a vulnerable development dependency; the affected buffer-writing APIs are not used by the observed Gaxios call site.

Validation: a fresh `npm ci --ignore-scripts --no-audit --no-fund` installation and **128 tests** passed with Node 24.22.3, Java 21, and Firestore emulator 1.22.0. These comprise the existing **126 rules tests** and two network-free dependency tests: a real Gaxios multipart request through a test adapter, and rejection of out-of-bounds UUID buffers. An **online** `npm audit --json` completed with **0 critical, 0 high, and 13 moderate** findings. The exact baseline at `076bc7acfd001f22016c1e2b2f8f78ae53c554ef` had 14 moderate findings; the UUID finding is now absent. The moderate count includes dependency entries affected by the same underlying advisory; it is not 13 distinct advisories. A default `npm audit` still exits nonzero because those moderate findings remain.

The existing high/critical audit gate, `npm audit --audit-level=high`, passed with exit status 0. This does not suppress the moderate findings or close their repository alerts.

The remaining root advisories are:

- `@opentelemetry/core` 1.30.1: [unbounded W3C baggage allocation](https://github.com/advisories/GHSA-8988-4f7v-96qf).
- `glob` 10.5.0: [cancellation does not stop filesystem traversal](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4).
- `minimatch` 9.0.9: [glob-part amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249).

Do not override Minimatch 9 to 11 under the current Glob 10.5.0. In an isolated compatibility check, the current pair found `expected.txt` for `*.txt`, while Glob 10.5.0 with Minimatch 11.0.1 returned no files. Minimatch 11 changes compiled pattern parts from regular expressions to matcher objects, while Glob 10 tests `instanceof RegExp`. This needs a coordinated upstream Glob update. The Minimatch advisory covers versions 7 through 11.0.0; the separate 3, 5 and 6 major lines in this lockfile are not implicated by that advisory and are left unchanged.

These require further upstream dependency updates or separately tested compatibility changes. Do not use `npm audit fix --force`: its suggested Firebase/CLI downgrades would undo this remediation. Re-run an online audit when updating dependencies; the recorded result is a dated check of this test dependency tree, not a security guarantee for the deployed app.

## Test-tool dependency security (8 December 2026)

The rules test project now resolves Glob 15.0.2 with its compatible Minimatch 11.0.11. The
Firebase CLI's scoped Pub/Sub 6.5.0 override resolves OpenTelemetry Core 2.12.1. These changes
address the remaining Glob, Minimatch and OpenTelemetry advisories recorded above. Remove the
overrides when the Firebase CLI and its dependencies adopt compatible patched versions.

A fresh install with scripts disabled passed 150 tests against the local Firestore emulator,
including Firebase CLI file discovery and local Pub/Sub client construction. An online npm audit
reported zero advisories for this test dependency tree.
