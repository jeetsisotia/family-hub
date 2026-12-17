# Acceptance tests prepared: Health Intelligence 2.3 (QA-owned; synthetic data; nothing here is enabled early)

Principle from the roadmap: **no invented measurements, no diagnosis, no unsupported medical certainty.** Every check asserts the
value shown comes from a persisted record or a stated source, and that missing data is shown as missing, never as 0 or an estimate.
State: Ready = runs today (local unit); Gated = activate when the feature ships; Device = needs the owner's phone.

| Area | Acceptance check | Type | State |
|---|---|---|---|
| Medicine doses | One stock deduction per dose slot across Health, notification and SARAH; Undo restores exactly one; never below zero; adherence agrees with the same slot identity | Kotlin (`QaHealthIntegrityTest`) | Ready, passing |
| Medicine doses | Same flow through three entry points on the emulator; persisted `taken.<slot>`, `stockUsed.<slot>`, `stock` asserted; reboot, offline, revoked permission, account switch | e2e persisted | Gated (needs an agreed CI window) |
| Refills | Refill reminder fires from stock/remaining doses only when stock is tracked; none when not tracked | Kotlin | Gated 2.3 |
| Missed-dose history | Missed = due and older than the 60-minute grace and not taken; history keeps past doses after edits | Kotlin (adherence ready) | Partly ready |
| Workouts | One record per session (id `gym_<start>`): second tap and retry-after-failure update the same record; draft survives rotation/process recreation; exactly one `items` doc after N taps | e2e persisted | Gated (needs window); logic in #264 reviewed, no defect found |
| Workouts | Individual set correction recalculates totals/volume/personal records exactly; deleting a set changes nothing else | Kotlin | Gated 2.3 (set logger) |
| Workouts | Unfinished-session recovery after process death restores sets in order with exact weight/reps | e2e | Gated |
| Period editing | Overlap, future start, end-before-start, edit-self, ongoing-period rules; past period edit persists exact dates and leaves others unchanged | Kotlin (ready) + e2e | Kotlin ready, passing |
| Steps and Health Connect | Source dedupe: two sources for the same hour counted once; source shown; nothing shown when permission is denied | Kotlin (`DailyStepsTest` exists) + Device | Partly ready; Device for real sensors |
| Sleep / recovery | Only supported stages shown; estimates labelled "estimate" with inputs; no value when data is absent | Kotlin | Gated 2.3 |
| Food / hydration | Totals exact; entries without calories are counted separately, never as 0 kcal (exists: `foodSummary`); drinks sum exactly | Kotlin (food ready) | Partly ready |
| Vitals / BMI | BMI only from stored height and weight; no result when either is missing; unit conversion exact | Kotlin | Gated 2.3 |
| Prescriptions → reminders | Approved prescription creates reminders only after explicit approval; no duplicates on re-approval | e2e persisted | Gated |
| Emergency card / family summary | Only configured fields; consented access only; revocation removes access at once; Personal records never leak | Rules (pattern from `qa-personal-family`) + e2e | Gated |
| Exports | Export contains exactly the selected records; scope disclosed; no secrets | Kotlin + e2e | Gated |
| Notifications | Notification actions (taken/snooze) are idempotent and survive reboot | e2e + Device | Gated; Device |

Device-only (owner): real sensor and Health Connect data, notification delivery on OnePlus, GPS workouts, reboot behaviour.

## Source review of medicine notifications and dose writes (Build 351 main, offline; none reproduced on a device)
| # | Observation | Classification | Milestone |
|---|---|---|---|
| H1 | `AlarmScheduler`/`AlarmReceiver.show` builds medicine and reminder notifications on channel `timed_reminders` with no explicit visibility or public version (finance SMS notifications set both, with a user setting). Whether a medicine name and dose appear on the lock screen therefore depends on the phone's lock-screen privacy setting | suspected privacy risk awaiting device check; the owner's notification-privacy checklist item is already pending | 2.1/A02, 2.7 |
| H2 | `ACTION_TAKEN`: the notification is cancelled (`nm.cancel`) before the dose write; a write that fails for any reason other than "unavailable" (permission revoked, document missing, bad slot) is only logged, so the notification disappears while the dose is not recorded and the person is not told | suspected data-integrity risk; acceptance: failed Taken keeps or re-posts the notification and shows a failure | 2.7/A09 (failed notification actions and retry) |
| H3 | Repeating-reminder `ACTION_DONE` stores only `lastDoneSlot`, so completed occurrences are not kept as history | planned (recurring edit and history requirement, 2.7); not a defect today | 2.7/A09 |
| H4 | Medicine Taken offline relies on this phone's cached copy; two phones offline can each deduct once (documented limit in `MedicineDoses.kt`) | known documented limit | 2.3 |
Acceptance tests prepared (gated, need a CI window or device): H2 e2e: revoke the write permission, tap Taken from the notification, assert the persisted `taken.<slot>` is false and the person is told; H1 device checklist: lock screen with "show all" and "hide sensitive" settings.
