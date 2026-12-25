# Android navigation entry-point audit

Date: 20 December 2026  
Base: `codex/navigation-scope-registry` at `5d8b379f9107c329c33555c6f007e50ce7218b71`  
Finding: `NAV-SCOPE-2` (privacy/reliability, High)  
Target: Android UI/UX 2.5.0–2.5.9

## Evidence boundary

This is a source inventory and implementation contract. It is not an Android compile, emulator run,
rendered preview, physical-device result, independent acceptance or release evidence. No runtime code
is changed by this document.

The 93 direct Explore destinations are classified by `RouteScopeRegistry`, but
`MainActivity.EXTRA_ROUTE`, `pendingRoute`, contextual links and dynamic `ExtraRoute` values do
not yet use one authorization decision. Firestore rules still protect stored data; the open gap is
UI privacy, wrong-space display and stale account/family navigation.

## External and delayed entry points

| Producer | Current route(s) | Required bound context | Safe open behavior |
|---|---|---|---|
| Shared text / bank SMS | `import` | signed-in uid; Personal | reject another account; switch to Personal only after validation |
| Capture activity | `capture_inbox` | signed-in uid; Personal | reject another account; switch to Personal |
| Health notification | `health_hub` | uid; Personal | reject another account; switch to Personal |
| Chat notification | `chats` | uid + familyId + active membership | switch only to the matching Family; otherwise show an unavailable message |
| Call notification | `calls` | uid + familyId + active call/session | validate account, family and call session before opening |
| Budget notification | `insights` | uid; Personal | reject another account; switch to Personal |
| Reminder / alert | `alerts` | uid + source scope; familyId when shared | derive scope from the stored source, not the current toggle |
| Home widget | `shopping`, `alerts`, configured routes | widget uid + optional familyId | reject stale account/family widget state |
| Safety work | `safety` and arrival route | uid + journey/family when present | emergency shell remains reachable; scoped journey data still validates |
| SOS shortcut / tile | `sos` | account shell | remain reachable without exposing a record |
| Morning brief | `home` | current authenticated account | open the shell; no stale record id |
| Push worker | server-provided route | authenticated uid plus explicit scope/entity | allowlisted route only; unknown or malformed input denies |
| Launcher/e2e/explicit intent | arbitrary `open_route` extra | untrusted input | parse with the same allowlist; unknown input denies |

The Activity is externally reachable as the launcher, so an `open_route` extra must be treated as
untrusted even when most production producers are internal immutable `PendingIntent` instances.

## Required route intent

Replace the raw string contract at external/delayed boundaries with one parsed value:

- canonical route id;
- origin: in-app, notification, widget, shortcut, share or push;
- intended space: Personal, Family, Either or Account shell;
- expected uid for account-bound work;
- expected familyId for family-bound work;
- optional entity type/id for dynamic records;
- creation time and a single-use/replay-safe identifier where an action, rather than navigation, follows.

Do not persist authorization in this object. At open time, compare it with the current authenticated
account, current membership/permissions and the freshly loaded target record. A stale notification may
navigate only after these checks. It must never silently retarget to another account or family.

## Policy layers

1. **Parse:** canonicalize retained aliases; reject unknown static routes and unknown prefixes.
2. **Classify:** direct routes use `RouteScopeRegistry`; dynamic prefixes inherit a canonical parent.
3. **Bind:** compare expected uid/family with the live session. Account shell routes do not receive data access.
4. **Authorize record:** for `txn:`, `acct:`, `ccard:`, `loan:`, `inv:`, `chat:`,
   `memory:` and `trip:`, locate the entity in the freshly scoped collection and verify owner/family,
   ACTIVE membership, section permission and any Health consent. A prefix alone never authorizes access.
5. **Navigate:** switch Personal/Family only when the bound intent explicitly and validly requests it.
6. **Fallback:** clear the pending route, stay on a safe shell and show a short “This item is no longer
   available in this account or family” message. Never loop or leave an empty protected screen.

`browser:`, `webagent:`, `cab:`, `agent_hub:` and `tool:` are Personal-only until their
payload validation is separately reviewed. URL-bearing routes must also pass the existing URL policy.

## Compatibility

Retain the existing string `open_route` extra for released notifications and shortcuts, but parse it
as a legacy intent with no trusted binding. Legacy static account-shell routes may open conservatively.
Legacy record routes and routes that require a family must fail closed unless current fresh state proves
the exact target. Do not infer a family from the currently selected toggle.

Legacy aliases (`more`, `money_features`, `home_hub`, `life_hub`, `reminders_hub`,
`apps_hub`, tab aliases) continue to resolve to their reviewed canonical shell and do not bypass
classification.

## Acceptance matrix

- all 93 direct routes in Personal and Family (186 decisions);
- every retained alias and every dynamic prefix;
- signed out, wrong account, account switch while notification is pending;
- family A notification after switching to B;
- removed/pending member; Finance/Health permission revoked after notification creation;
- record deleted, moved Personal↔Family or recreated under the same id;
- cold start, warm `onNewIntent`, process recreation, Back and repeated tap;
- stale widget and notification after sign-out;
- unknown/malformed route, overlong id/URL and encoded separator;
- health records with and without explicit sharing consent;
- SOS/account-shell availability without protected-record leakage;
- Demo/e2e routes use the same parser, with no production-only bypass.

Required gates: pure parser/policy tests, source coverage audit, Android compile, exact-head unit/rules
jobs, notification/deep-link emulator scenarios, all route shards, rendered Personal/Family previews,
accessibility/Back checks and independent exact-head review.

## Lifecycle

`RouteScopeRegistry` discovery coverage is developed and source-tested on the base branch.
`NAV-SCOPE-2` runtime enforcement is **specified only**. It is not developed, tested, integrated,
released, physically accepted or closed.
