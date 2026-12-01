# Family Hub security hardening — 1 December 2026

This change addresses specific repository, Android, web and Firestore weaknesses found in a defensive review. No system can be guaranteed impossible to hack. Passing these checks does not establish that the deployed app, the owner's account or every existing database record is secure.

The repository/Firebase observations below record the original audit. Follow-up repository inspection on 1 December confirmed that PR #25 had already merged as `076bc7acfd001f22016c1e2b2f8f78ae53c554ef`. PR #24 incorporates that security history and the inspected `main`, including PR #39's test-dependency fix at `56effae13fa3a4ed15d895da734f9d33ba77ddd8` and the later reviewed web-parity/private CSV release at `961be94f713cffe8806fcd787576a4ec4c85ff9a`. Its encrypted PWA key storage, account history/memory and browser-session boundaries are reconciled; the earlier separate-branch status is superseded. This continuation does not merge into `main`, publish clients, or change production Firebase settings/data. The owner's explicit approval is still required before merging PR #24.

The implementation preserves the Android application ID `com.familyhub.app`, the Firebase project and existing family records. No app-signing identity was changed, no production records were written during the live checks, and no app release was published.

## Repository protections already active

The following settings were saved and checked on GitHub for `jeetsisotia/family-hub`:

| Protection | Verified state |
| --- | --- |
| Default-branch ruleset | Active; pull requests required; unresolved conversations block merging. |
| Required checks | GitHub Actions `tests` and `rules`; branch must be up to date before merging. The `rules` job includes emulator tests and the high/critical npm audit gate. |
| Force pushes and deletion | Blocked for the default branch. |
| Ruleset bypass | No bypass actors configured. |
| Review count | Zero required approvals, so a sole maintainer is not prevented from merging their own reviewed PR. This does not enforce owner-only approval. |
| Actions token | Read-only contents/packages by default. Workflows cannot create or approve PRs through the repository permission option. |
| External-contributor workflows | Approval required for all external contributors. |
| Allowed Actions | Repository-owner and GitHub-authored actions, plus `android-actions/setup-android@*`, `gradle/actions/*@*` and `reactivecircus/android-emulator-runner@*`. Blanket verified-creator access is off. |
| Dependency protection | Dependency graph, Dependabot alerts and security updates enabled; malware alerts enabled. |
| Secret protection | Secret scanning and push protection enabled. |
| Vulnerability reports | Private vulnerability reporting enabled. |
| Direct collaborators | The latest GitHub collaborators view showed zero direct collaborators. |
| Repository access mechanisms | No deploy keys or configured webhooks were listed during the final browser review. |

The repository remains public. Public visibility permits reading and forking; it does not itself grant write permission. Changing visibility was not part of this patch because GitHub Pages and plan-dependent features need checking first. Forks and prior copies would not be recalled by a visibility change.

A read-only account access inventory has been completed. Access ownership, any revocations, authentication and recovery actions still need owner participation. An administrator can change repository rules, so branch protection is not a substitute for account security.

## Live Firebase rollout

The following state was observed in the Firebase and Google Cloud consoles on 1 December 2026:

| Control or check | Observed state |
| --- | --- |
| Firestore rules | Published through the Firebase console at **14:02 IST**. Readback exactly matched the tested target rules. |
| Live Rules Playground | A signed-out family read was denied; an authenticated owner family read was allowed. No production record writes were performed. |
| Authentication | Google was the only enabled sign-in provider. |
| Project access | One human Firebase owner was observed. The `firebase-adminsdk` service account had no listed keys. |
| Browser Firebase API key | Website restrictions were saved for the exact origins and `/*` variants of `https://jeetsisotia.github.io` and `https://family-hub-1465f.firebaseapp.com`. The existing allowlist of 25 APIs was retained; it does not include the Generative Language API. |
| Android Firebase API key | The same 25-API allowlist is present. Application restrictions remain unset while compatibility is assessed. |
| Live web compatibility | Reloading the deployed app with its existing session returned “Up to date” with no console errors. A fresh sign-in was not exercised. |
| App Check | Android and web apps are not registered. Registration and enforcement remain staged work after compatible clients are available. |

No Firebase client API key was rotated. These console checks verify the listed settings and narrow read cases; they do not certify every production membership record or client flow.

Android application restrictions are deferred because the checked-in Android OAuth certificate differs from the APK workflow's expected certificate, AAB/Play signing identities have not been verified, and no device was available for validation. Before restricting the key, verify the signing inventory and test fresh login, token refresh, Firestore, Firebase Installations and FCM on a signed build. The existing Firebase API allowlist remains in place.

The deployed rules' SHA-256 is `0a8f2e58366fd021a28f64fa33afcf51aaf7550e8505d77e8cfa70cc76ed293a`. The previous deployed source matched the rules on `main` and is retained in repository history; its SHA-256 is `3d0ead14b4279c9c428db17511e62fadfe268ff233a4a2300f2158246ec36bde`.

## Source changes in this pull request

### Repository and delivery

- Pin external GitHub Actions to verified full commit SHAs and restrict workflow permissions to the jobs that need them.
- Keep checkout credentials out of build/test jobs; pass signing secrets through environment variables and remove temporary key files after use.
- Retire the bundle workflow that could apply archive contents and push directly to `main`.
- Remove the screenshot branch force-push path; screenshots remain available as workflow artifacts.
- Require both emulator smoke jobs before release publication and require zero failed screen tests. Existing device-test failures must be fixed rather than bypassed.
- Add private reporting instructions, CODEOWNERS routing, weekly dependency updates, CodeQL for Actions/JavaScript/Python, and a focused repository security guard.
- Run locked Firebase test installations with install scripts disabled, and fail CI on high or critical npm advisories.
- Add a checksum check for the standalone Kotlin compiler downloaded by CI.

Full-SHA enforcement in GitHub's repository-wide Actions setting is deferred until these pinned workflows reach `main`, so the current tag-based workflows are not abruptly disabled. CODEOWNERS provides review routing; the ruleset does not require a second maintainer's approval. CodeQL in this change does not scan Android Kotlin.

### Android

- Make app-lock authentication fail closed and avoid restoring an unlocked state after process/activity recreation.
- Restrict Android backup/transfer to display and language preferences; exclude authentication, API keys, databases and browser storage by default.
- Reject unsafe/malformed navigation, remove website-supplied Android intent capabilities, require a user gesture and confirmation for external app links, and bind camera/microphone/location consent to the current HTTPS origin.
- Bind encrypted vault entries to a collision-resistant account/secret identifier using AES-GCM authenticated data. Personal connector tokens and AI preferences use the signed-in account.
- Destroy old WebViews and wait for full browsing-data cleanup across account changes. Generation checks reject stale callbacks. Unsupported or failed cleanup blocks the in-app browser and offers an explicit external-browser fallback.

See [Android details and device checks](ANDROID_SECURITY_HARDENING.md).

### Web app

- Keep the active Gemini key in tab memory. The integrated PR #24 restores only the current UID's encrypted IndexedDB credential; it ignores the old unowned local-storage entry.
- Bind async profile loads, snapshots, AI replies, attachments and multi-step record moves to their initiating account/family session. A late response cannot populate the newly selected account.
- Validate attachment types and bounds, prevent active HTML/SVG previews, release stale object URLs, and stop media capture on session changes.
- Limit service-worker caching to the known static application shell and avoid redirected/private response caching. Use `strict-origin` referrers to hide page paths/query strings while preserving the origin required by Firebase browser-key website restrictions.

See [web details and remaining browser-storage limits](WEB_SECURITY_HARDENING.md).

### Firestore rules and test dependencies

- Reject self-created pending memberships that preselect administrator privileges or the owner role.
- Apply chat-section visibility/edit permissions to chat metadata and attachment writes, while preserving direct-chat membership checks.
- Prevent an existing invite code from being reassigned to a different family.
- Update the Firebase CLI and targeted vulnerable HTTP/gRPC dependencies. The final online audit of the locked test-tool dependency tree found **zero critical, zero high and 14 moderate dependency findings**. Those 14 entries arise from four underlying advisories and their dependent packages; they remain documented rather than suppressed.

See [rules coverage and dependency advisory details](../firebase/rules-test/README.md). The tested rules are now deployed, with the readback and live checks recorded above. Existing privileged membership records still require review.

## Verification completed

| Check | Observed result |
| --- | --- |
| Firestore emulator | 126 tests passed; zero failures or skips; demo project only. |
| Android URL/origin policy | 62 checks passed against production policy code. |
| Android account encryption/session gate | 37 checks passed, including cross-owner ciphertext, tampering and stale A → B → A callbacks. |
| Android compilation | `:app:compileDebugKotlin` passed after the complete Android patch. |
| Web security regressions | 11 runtime tests passed using the actual application handlers with mocked UI/Firebase dependencies. |
| Web session isolation | 28 checks passed. |
| Existing web fitness and money checks | Passed. |
| Repository guard diagnostic redaction | Synthetic matches for all four detection patterns rejected with only path, line and fixed diagnostics; clean fixture passed. |
| Repository guard, workflow YAML, JavaScript syntax and whitespace checks | Passed locally. |
| Locked dependency install and online audit | Fresh install passed; zero high/critical findings; moderate findings remain. |
| GitHub-hosted PR #25 checks at `fd5a551` | All six checks passed: `tests`, `rules`, the three CodeQL language scans and the aggregate CodeQL result. No new CodeQL alerts were reported. |

The hosted checks above apply to the specified PR commit; later revisions require their own CI results. Local compilation and pure tests do not verify Android platform behavior, fresh production sign-in or a phone's update/signing compatibility. The Firebase readback, Rules Playground and existing-session checks provide the limited live evidence described above. No production penetration test was performed.

A read-only credential-pattern scan inspected 894 reachable commits and 2,488 blobs in the fetched repository history. It found no matches for the high-confidence private-key/token patterns checked and no tracked signing-key files. This is a limited scan, not proof that credentials have never been exposed.

Three existing GitHub secret-scanning alerts identify Google-format API keys in the Android/web Firebase client configuration. They remain open. Firebase client API keys are designed to appear in apps; the browser restrictions and both API allowlists have now been checked as described above. Android application restrictions, client compatibility and any separate non-Firebase credential use still need assessment before deciding whether to rotate a key or close an alert. No key value is reproduced in this report.

## Upgrade effects and remaining work

1. **Owner account actions:** verify ownership of inventoried access. Confirm strong authentication and recovery methods with the owner. Remove access only after identifying it; the patch does not silently revoke working integrations.
2. **Review and merge:** PR #25 is already merged and its overlap with PR #24 is reconciled. PR #24 remains the feature review boundary and requires the owner's explicit approval before merging into `main`. Do not restore legacy unowned-vault adoption; do not infer a verified client rollout from repository merge status.
3. **Firebase follow-up:** review existing privileged memberships and exercise fresh sign-in. Complete the Android signing inventory and signed-build checks described above before applying application restrictions. Register compatible Android and web clients for App Check before enabling enforcement. The tested rules and browser key restrictions are already live; retain their verification evidence when making further changes.
4. **Release testing:** test app lock, account switching, permission prompts, WebView cleanup/fallback and website sign-in on a device/emulator. Resolve the existing release smoke-test failures. Move the debuggable/debug-signed publication pipeline to a verified production build while preserving installed-app update compatibility.
5. **One-time re-entry after release:** legacy Android credentials/profiles without trustworthy owner metadata require re-entry; existing full-owner encrypted records are preserved. Hash-based AI preferences start from defaults. In-app websites require sign-in after the first cleanup and after account changes. The current PWA restores a verified UID's encrypted key after reload/sign-in; only the legacy browser-wide key requires re-entry. Legacy device-wide Gmail background consent is not adopted: connect Gmail once for the owning account.
6. **Local-data limitations after release:** local-only Android data will no longer transfer through general Android backups; export what is needed before replacing a phone. Browser bookmarks/download metadata are account-scoped, while private tabs share their current account's cookie profile. Google/Microsoft OAuth callbacks carry session generations but still require live account-switch verification. Persistent web Firestore cache is retained to preserve queued offline writes; a shared browser profile is not an isolation boundary against a person controlling that profile.
7. **Ongoing maintenance:** resolve the remaining moderate dependency advisories through tested upgrades, respond to security alerts, and review new access/dependency changes. Security controls reduce specific risks; they require continuing maintenance.

## Primary references

- [GitHub ruleset rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
- [GitHub Actions secure use](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions)
- [GitHub repository visibility implications](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)
- [Firebase API keys and restrictions](https://firebase.google.com/docs/projects/api-keys)
- [Google API key website restrictions](https://docs.cloud.google.com/docs/authentication/api-keys#http_referrers)
- [Referrer-Policy behavior](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Referrer-Policy)
- [GitHub passkeys](https://docs.github.com/en/authentication/authenticating-with-a-passkey/about-passkeys)
