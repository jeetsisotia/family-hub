# SARAH AI account-isolation continuation — 1 December 2026

This continuation updates `feature/sarah-free-routing-account-isolation` and draft [PR #24](https://github.com/jeetsisotia/family-hub/pull/24). It preserves the reviewed UI and implementation work, Firebase configuration, Firestore rules, and application ID `com.familyhub.app`. It does not merge into `main`, publish a release, deploy Firebase changes, or access production user records.

## Work already completed before this continuation

The initial feature head was `4724eb5f942d943c9b4ed5bd85b68515580d20ea`, which includes the inspected `main` at `1c06b513d87c7e856654d78ba95232fe7899fad7`.

During verification, `main` advanced to `56effae13fa3a4ed15d895da734f9d33ba77ddd8` with the already-reviewed PR #39 Firebase test-dependency fix. That change was merged into this feature branch as `5f36923`; it changes only test dependencies, their compatibility tests and documentation. The affected installation, emulator suite and audit were rerun. No Android build input changed during that merge.

When checking hosted CI for the verified fixes published as `93f7ac7`, a further `main` update at `961be94f713cffe8806fcd787576a4ec4c85ff9a` was found. It adds the reviewed web-parity and private CSV-import release. That concurrent update caused conflicts in four PWA files; no PR-triggered checks had registered on `93f7ac7`. The feature branch reconciles the latest upstream work with the account-isolation fixes, retaining both sets of implementation and tests. The reviewed upstream UI, styles and CSV module are preserved. Android source/build inputs and Firestore rules/test dependencies remain unchanged; affected web tests are rerun after resolution.

- The original APK failure was R8 exhausting the default 2 GB Gradle heap. Commit `3b99aa5` already separated minified APK assembly from lint, with a 5 GB heap and two workers, and corrected the Gemini parser's `SuspiciousIndentation` issue. The existing fix is retained.
- All seven checks on that initial feature head passed. The [Android job](https://github.com/jeetsisotia/family-hub/actions/runs/46635594731/job/142601115979) explicitly records successful `:app:assembleDebug` and `:app:lintDebug` runs.
- [PR #25](https://github.com/jeetsisotia/family-hub/pull/25) had already merged as `076bc7acfd001f22016c1e2b2f8f78ae53c554ef`. Its head is an ancestor of PR #24. Owner-authenticated vault encryption, fail-closed WebView cleanup, shared-family rules, and hardened workflows remain integrated with PR #24's encrypted UID-scoped PWA key storage.
- Account-scoped assistant history, memory, browser metadata and browser-workflow stores, provider-consent fallback checks, and session-bound AI key changes are retained. This patch does not redo or discard those implementations.

## Remaining defects fixed

### Android token-based connectors

Queued connector work previously selected its account after entering the IO dispatcher. Multi-connector searches also looked up credentials afresh between requests. That could send work initiated by account A using B's credentials, or accept a delayed credential test after A → B → A.

The connector now captures its account-generation lease before dispatch, uses that lease for credential reads and writes, and validates it before requests and after responses. Account changes end the search rather than silently continuing with another connector. Cancellation propagates. Credential-bearing requests reject redirects and close their connections on every exit.

### Gmail imports and background reminders

Gmail authorization selects the Google identity linked to the current Firebase user. Its in-memory access handle contains the initiating session lease. Delayed authorization/consent, account switches, same-UID sign-out/sign-in, cancelled metadata reads and nested attachment reads cannot continue or publish results under a later session.

Background Gmail opt-in, import ignore lists, and reminder bookkeeping use collision-resistant account scopes. The legacy device-wide `gmailConnected` and ignore entries are left untouched and are not assigned to whoever signs in next. A user with legacy Gmail authorization must connect Gmail once to establish the owning account's opt-in.

The reminder worker initializes its session when started without an Activity and rechecks the session around asynchronous reads and notification side effects. Shared-family records require server verification before alarms are rebuilt. **When that preflight is unavailable, the worker retries and keeps existing scheduled alarms intact. Private reminder refresh in that worker is also deferred.** Substituting an empty shared list would risk cancelling valid existing alarms and is deliberately avoided.

### PWA shared reads, chat and calls

Shared family metadata, chat metadata, attachment parts and call offers require server reads. Another account's earlier cached shared document cannot satisfy those reads. Owner-scoped data and pending offline Firestore writes remain intact.

Chat sends capture account, family, sender, reply and edit target before asynchronous work. A delayed read cannot edit another account's message, and a stale failure cannot restore the previous account's private draft into a new composer's state.

One-to-one and group calls carry their account/family generation through media permissions, signaling, listeners and timers. Late camera/microphone grants are stopped. Old failures cannot terminate a newer call, and old group offers cannot write into the next group's path. After upstream reconciliation the service-worker shell cache is `sara-web-v46`, with `app.js?v=186` and `styles.css?v=179`; both encrypted-vault and CSV modules are cached and checked by Pages validation.

## Free-only AI routing

The existing allowlist is retained and reviewed across request, streaming, model-list and key-test paths:

| Provider | Allowed models |
| --- | --- |
| Gemini, Android and PWA | `gemini-3.5-flash-lite`, `gemini-3.6-flash` |
| OpenRouter, Android | `openrouter/free` |
| Groq, Android | `qwen/qwen3.8-27b` |

Paid-provider routes, arbitrary model selection, paid search grounding and credential-bearing redirects remain blocked. The PWA regression verifies that exhausted quota tries only the two permitted Gemini models. All development checks use local fixtures or free build/test tools; no live AI inference was requested.

An allowlisted model does not reveal a key's billing plan. Gemini and Groq must still use projects/organizations with billing disabled. Official sources checked for the current allowlist: [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing), [Groq Free Plan limits](https://console.groq.com/docs/rate-limits), and [OpenRouter free router](https://openrouter.ai/openrouter/free).

## Verification

| Check | Result in this continuation |
| --- | --- |
| Existing Kotlin unit workflow | All 24 product suites, Android URL checks, Android account/secret checks and repository checks passed; zero failed suites, using Kotlin 1.9.24 and JDK 21 locally. Hosted unit CI uses JDK 17. |
| Connector request regressions | 46 checks passed against actual `TokenConnectors.kt`, real coroutines and offline transport, including JDK 17/Kotlin 1.9.24 compatibility. Pre-fix source fails the queued-account test. |
| Gmail authorization/import regressions | 43 checks passed against actual `GmailReader.kt` with synthetic platform/auth/parser adapters, including JDK 17/Kotlin 1.9.24 compatibility. Removing only its nested-request cancellation checks causes the new regression to fail. |
| Web security runtime tests | 57 passed after upstream reconciliation, zero failed/skipped. All prior 35 cases remain, alongside upstream parity/CSV coverage and two merge regressions. Thirteen original new cases failed against pre-fix production handlers. |
| Other web checks | 28 session checks, 10 fitness checks, money rules, and JavaScript syntax passed. |
| Firestore emulator and dependency compatibility | 130 passed (128 rules tests and two dependency checks), zero failed/skipped, using only `demo-familyhub`. Rules were not changed or deployed. |
| Locked test dependencies | Fresh `npm ci --ignore-scripts` succeeded. Audit: zero high/critical and 13 moderate findings. |
| Local Android APK/lint/Gradle unit tasks | `:app:assembleDebug` passed. `:app:lintDebug` passed with zero errors, 220 warnings and 22 informational findings. `:app:testDebugUnitTest` completed as `NO-SOURCE`; the standalone suites above provide the executed unit tests. |
| Browser fixture | Eight server routes, all 15 shell assets, CSP, SDK-import replacement and syntax verified after reconciliation. Full browser execution is blocked: the cloud browser cannot reach the workspace's localhost service. No browser pass is claimed. |
| Preservation | Firebase client configuration, Firebase config/rules and Android manifest/build identity are byte-identical to the initial feature head. The latest reviewed upstream PWA layout, styles and CSV implementation are retained. No production data writes. |

Both new Android harnesses are part of the unit CI gate. Hosted results for the final pushed commit are recorded on [PR #24's checks](https://github.com/jeetsisotia/family-hub/pull/24/checks); historical successful checks above are not substituted for that commit's results.

The first local assembly attempt lost its Gradle daemon during R8 after Kotlin/Java compilation passed. No JVM crash log or Java heap exception established the cause. An isolated incremental retry passed with the unchanged 5 GB heap/two-worker settings; no additional workflow fix was needed. The digest of all 250 Android source/build inputs matched before and after verification.

Android tooling verified `com.familyhub.app`, SDK 36 and a valid APK v2 debug signature. The local default version is code `1` / name `2.0.0`, signed with a disposable verification key. It is not a production upgrade candidate. The verified APK SHA-256 is `8f928254b1aed2756ceb245fccc06bd9557e1434be6a5e849a151b1243693702`.

The lint warnings include three `TrustAllX509TrustManager` findings inside the existing `bcpkix-jdk15to18-1.72.jar` dependency; no matching trust-all implementation was found in app source. This continuation does not suppress those warnings or establish whether those dependency paths are reachable. They remain dependency-review work alongside the reported moderate npm advisories.

### Reproduction

With Kotlin 1.9.24 on `PATH` (or `KOTLINC` set to its compiler):

```sh
bash tools/security-test/run-connectors.sh
bash tools/security-test/run-gmail.sh
node --test tools/web-test/security.mjs
node tools/web-test/sync-state.mjs
node tools/web-test/fitness-coach.mjs
node tools/web-test/money-rules.mjs
python3 tools/security-check.py
python3 tools/security-test/test_repository_guard.py
```

The Android build uses JDK 17, Gradle 8.11.1, SDK 36, and the existing separate APK/lint commands in `.github/workflows/android-pr-build.yml`. Local debug signing is disposable; it is not a release or upgrade candidate.

For Firestore, run `npm ci --ignore-scripts --no-audit --no-fund` and `npm test` in `firebase/rules-test`. For the full-browser fixture, follow [the browser-test README](../tools/web-test/README.md). Its seven proposed scenarios use the actual PWA modules, native IndexedDB/WebCrypto and local Firebase/provider adapters; they still require execution on a browser that can reach that local server.

## Remaining release verification

- Full-browser fixture execution and live PWA sign-in/service-worker upgrade behavior.
- Physical Android account switching and WebView cookie/storage cleanup, including a workflow paused for approval. Existing pure session tests do not simulate WebView platform deletion.
- Real Google/Microsoft OAuth and real Gmail consent with the intended accounts and signing identity. Synthetic task/transport adapters do not verify those services.
- Live provider calls with independently verified unbilled credentials. No user's provider account or billing configuration was accessed.
- Signed in-place upgrade with the published signing identity and a higher version code. This continuation does not change that identity or publish the locally signed test APK.

The PWA retains persisted Firestore data to preserve pending offline writes. UI account separation is not a claim that a person controlling the browser profile or device cannot inspect its storage. These explicit boundaries remain part of release review. Merging into `main` still requires the owner's approval.
