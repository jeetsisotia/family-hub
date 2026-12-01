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

The `undici` override addresses advisories including [GHSA-2m5v-pch6-74hx](https://github.com/advisories/GHSA-2m5v-pch6-74hx) and [GHSA-rfgv-xxqx-mfg5](https://github.com/advisories/GHSA-rfgv-xxqx-mfg5).
The gRPC override addresses [GHSA-m9gg-hp2v-232j](https://github.com/advisories/GHSA-m9gg-hp2v-232j).
The `tar` upgrade addresses advisories including [GHSA-23hp-3jrh-7fpw](https://github.com/advisories/GHSA-23hp-3jrh-7fpw) and [GHSA-34x7-hfp2-rc4v](https://github.com/advisories/GHSA-34x7-hfp2-rc4v).
Remove the scoped overrides when an intentionally tested Firebase SDK upgrade stops requiring the older versions.

Validation: a fresh `npm ci --offline --ignore-scripts --no-audit --no-fund` installation and all **126 emulator tests** passed with Node 24.22.3, Java 21, and Firestore emulator 1.22.0. An **online** `npm audit --json` completed with **0 critical, 0 high, and 14 moderate** findings. The moderate count includes dependency entries affected by the same underlying advisory; it is not 14 distinct advisories. A default `npm audit` still exits nonzero because those moderate findings remain.

The remaining root advisories are:

- `@opentelemetry/core` 1.30.1: [unbounded W3C baggage allocation](https://github.com/advisories/GHSA-8988-4f7v-96qf).
- `glob` 10.5.0: [cancellation does not stop filesystem traversal](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4).
- `minimatch` 9.0.9: [glob-part amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249).
- `uuid` 9.0.1: [missing buffer bounds checks](https://github.com/advisories/GHSA-w5hq-g745-h8pq).

These require further upstream dependency updates or separately tested compatibility changes. Do not use `npm audit fix --force`: its suggested Firebase/CLI downgrades would undo this remediation. Re-run an online audit when updating dependencies; the recorded result is a dated check of this test dependency tree, not a security guarantee for the deployed app.
