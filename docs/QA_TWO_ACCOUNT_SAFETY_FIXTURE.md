# Two-account emergency-card isolation: fixture preparation (S-ISO-1..6, emulator only)

Status: **prepared, NOT executed.** The scenario is not yet in `tools/android-qa/e2e.py`; it must not be reported as passed until it runs. Target: the non-debuggable Build 361 APK for the final proof, with the debuggable `smsE2e` build for development. Synthetic accounts only, Auth/Firestore emulators only, no real family data.

**Prerequisites.** (1) Two synthetic Auth-emulator users (A and B) in two different synthetic families, created by the e2e harness. (2) A way to switch the signed-in user on one install: the existing sign-in route of the app against the Auth emulator (as used by `sms-e2e.yml`); on the production APK the Auth emulator is unreachable (no cleartext, by design), so the two-account steps run on `smsE2e` and only the production-APK facts (non-debuggable, run-as refused, fixtures inert) are asserted on 361. (3) Fixed synthetic card: blood group "O+", allergy "QA-Penicillin", contact "QA Contact 9000000001".

**Steps and expected results (each is one PASS/FAIL line):**
1. A signs in, fills the emergency card and one contact. Expect the Safety screen to show them.
2. A signs out through the app's own sign-out. Expect: local safety preferences hold no card or contacts (S-ISO-2).
3. B signs in on the same install without restarting. Expect: Safety screen shows B's own (empty) card and no contact of A (S-ISO-1). The SOS screen shows no A contact.
4. B saves a different card. Expect: A's Firestore private record is unchanged and B's record holds only B's card (S-ISO-4, uid-guarded save).
5. B signs out, A signs in again. Expect A's own card is restored from A's private record, not B's (S-ISO-3, restore only for the same uid).
6. Switch accounts directly (no sign-out) A to B while a delayed cloud read for A is pending (Firestore emulator delay or airplane toggle). Expect B never shows A's data afterwards (S-ISO-6).
7. Kill the app during a restore. Expect contacts, card and the edited marker are consistent on next start (S-ISO-5; may remain a source-level proof if the cut cannot be made reliably).

**Evidence rule.** Report each step PASS / FAIL / BLOCKED separately; "emulator" or "physical device" is stated. A physical-device two-account check stays BLOCKED until a person runs it on a real phone.

## Prerequisite found while preparing the harness (18 Dec, source review)
`tools/android-qa/e2e.py` can sign in only the single synthetic user `demo-user` (DemoActivity `--es auth emulator`). A second account needs one debug-only addition in the app (Primary-owned, gated by `BuildConfig.DEBUG` and `store == "emulator"` like the other fixtures): an extra such as `--es auth_uid qa-user-b` that signs that synthetic user (own family, own private record) into the Auth emulator. Switching accounts is then driven through the app's own "sign out and switch account" screen, not through the fixture. Until that extra exists the two-account fixture is **BLOCKED by a missing prerequisite**; no step has been executed. The harness side (two users and families in the Firestore emulator, per-step database reads) is written only after the extra is available, so it can be dry-run against the real flag.


## Status after PR #283 (18 Dec): partly prepared, still NOT executed
`fixture_two_account_safety` is now registered in `tools/android-qa/e2e.py` (`--fixtures`, area Safety). It seeds two synthetic private safety records (A = demo-user, B = qa-user-b), opens the real Family safety screen as A on a cleared app and asserts: A's own card/contact restore, none of B's data is visible, B's record is unchanged. `--es auth_uid qa-user-b` signs B into the Auth emulator.

**Residual prerequisite (found by reading DemoActivity, Primary-owned):** `auth_uid` only changes the Auth-emulator sign-in. `DemoData.env()` still builds the screen environment with `uid = "demo-user"`, and `SafetyStore.setIdentity/restoreFromCloud/saveToCloud` are keyed on `env.uid`, so the Safety screen cannot be opened AS B and steps S-ISO-1, 3, 4 (B side) and 6 stay **BLOCKED**. Request to Primary: let `DemoData.env(...)` take `testUid()` (same debug+emulator gate) for `uid`, `userDoc`/`profile.uid`, and a family id derived from it.
