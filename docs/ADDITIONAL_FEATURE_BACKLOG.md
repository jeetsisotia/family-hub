# SARAH AI — additional differentiated feature backlog (2026-12-02)

**Status:** Proposed features, **not** implemented. Companion to `docs/HARK_AXIO_CRED_EXPANSION_PLAN.md` on the protected planning branch. Based on the existing nine-module blueprint gap audit and PR #48's `docs/WEB_FEATURE_COVERAGE.json`. The coverage inventory describes some capabilities as already available, partial or integration-required. Therefore this backlog targets complementary capabilities, not duplicates of existing transaction tracking, workouts, family chores, chat, or documents. Validate source-level status before calling any proposal missing.

## Highest-value additions

| ID | Capability | Acceptance criteria | Priority |
|---|---|---|---|
| X01 | **Universal capture inbox** | User-shared text/link/photo/audio lands in an account-scoped inbox, offline where possible; source attribution and explicit filing into tasks, notes or documents | P1 |
| X02 | **Household inventory + consumables** | Barcode/manual pantry, medicine and household stock levels; expiry warnings, replenishment forecasts and shared shopping suggestions | P1 |
| X03 | **Privacy-aware family calendar coordination** | Conflict detection, optional availability-only sharing, invite/change history and per-member visibility rules | P1 |
| X04 | **Travel disruption and checklist assistant** | Trip timeline from user-provided tickets, offline itinerary/packing documents, check-in reminders; do not claim live flight data without trusted access | P1 |
| X05 | **Local duplicate document/photo finder** | Opt-in on-device hashing, user-reviewed groups and recoverable deletion; never remove files automatically | P1 |
| X06 | **Emergency readiness kit** | Offline emergency contacts/medical instructions where consented, household evacuation checklist, check-in drills and expiry review; no silent SMS/audio or false SOS promises | P1 |
| X07 | **Device-to-device encrypted export/import** | Versioned encrypted export, manifest/checksums, restore preview, key recovery flow and account-owner verification; no copying another member's private data | P1 |
| X08 | **Accessibility and localization audit** | Screen reader labels, dynamic type, reduced motion, high contrast, Hindi/English localization parity and full keyboard navigation | P1 |
| X09 | **Notification digest and quiet hours** | Consolidate eligible reminders per account, priority/quiet-hour controls, OS-permission-aware delivery, opt-in digest | P1 |
| X10 | **Data retention and right-to-delete controls** | Per-module export, retention and erasure review including Firebase cache and account-switch invalidation with auditable receipts | P1 |

## Next wave: practical personal-operating-system features

| ID | Capability | Acceptance criteria | Priority |
|---|---|---|---|
| X11 | **Home maintenance planner** | Seasonal maintenance, equipment history, receipt/warranty links, recurring service reminders and user-approved vendor handoffs | P2 |
| X12 | **Vehicle ownership companion** | Mileage/expense/fuel log, insurance/PUC/service renewal and trip cost estimates; no unverified vehicle registry scraping | P2 |
| X13 | **Learning and study assistant** | Import notes locally, generate review cards from user-owned materials, spaced review history and source-linked explanations | P2 |
| X14 | **Meal and pantry planner** | Recipes from owned pantry, customizable allergies/restrictions set by the user, meal plan and grocery proposal without medical claims | P2 |
| X15 | **Pet care companion** | Vaccination reminders, vet visits, feeding and medication history, pet expenses and caregiver permissions | P2 |
| X16 | **Time-use and focus journal** | Opt-in timeboxing, interruption notes, device-local focus analytics and weekly reflection; no covert app/activity surveillance | P2 |
| X17 | **Donation and shared expense receipts** | Track donations, charitable receipts, household shared-expense allocation and export; no tax or legal filing guarantee | P2 |
| X18 | **Energy and utilities dashboard** | Manual meter reading, water/electricity trends, bill anomaly estimates and opt-in integrations with authenticated local meters | P2 |
| X19 | **Community borrowing/library** | Family-approved catalog of borrowed tools/books, due dates and audit trail; never reveal private account items by default | P3 |
| X20 | **Offline neighborhood reference pack** | User-selected offline emergency/service directory and maps where licenses permit, explicit freshness indicator | P3 |
| X21 | **Email-to-task assistant** | User-authorized email extraction of receipts, dates and action candidates; draft-first with provenance and revocation | P2 |
| X22 | **Personal digital legacy preparation** | User-controlled emergency access instructions and export list, explicit consent and separate recovery trust; never bypass authentication | P3 |
| X23 | **Wellness trend notebook** | User-entered symptoms, sleep/energy patterns and appointment preparation with source timestamps; no diagnosis | P2 |
| X24 | **Travel expense settlement** | Multiple-currency expense logs with explicitly dated FX rates if available, settlement summary, manual payment completion | P2 |

## Integration approach

- **No source change until G0 closes:** PR #48 conflict resolution and exact-head Android, unit, Firestore, CodeQL, browser/isolation gates. Existing draft PR #61 and #64 must be reviewed and reconciled before porting overlapping work.
- Prioritize X07/X08/X09/X10 as safety, reliability and inclusion enablers. Build X01-X06 in small independently testable modules behind **disabled-by-default flags**, then X11+ after user acceptance.
- New Firestore collections or permission scopes require a reviewed migration/rules design, local emulator denials for cross-account reads/writes, compatibility and rollback plan before deployment.
- A single combined test candidate may include multiple small independently verified commits, not an unreviewable all-at-once source rewrite.
- No paid dependencies, production Firebase writes, live payments, SMS egress, background GPS, published APK, merge to `main` or automatic release.
- Definition of done: implementation + real user paths + privacy review + tests on **exact integration head**; any device-only functionality additionally verified on physical devices.

## Avoid duplicate work

Current feature inventory already lists available or partial cards, budgets, dues, health/gym, chores, document records, decision votes, chat, import tools and agent handoffs. Existing roadmap includes universal account-safe search, warranty vault, goals, finance insights and explainable action logging. The proposals above intentionally extend to capture, secure portability, accessibility, family availability, inventory, emergency readiness and deeper lifecycle management.
