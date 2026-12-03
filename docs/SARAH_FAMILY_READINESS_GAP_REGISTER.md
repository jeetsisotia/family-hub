# SARAH AI — Private Family & Relatives: Product Gap and Launch Readiness Register

**Reviewed:** 2026-12-03 IST. **Status:** proposed engineering backlog and acceptance criteria; **not implemented or released by this document**.  
**Owner goal:** private Android APK for the owner's family/relatives, optional PWA, **no Play Store**, strict ₹0/$0, preserved `com.familyhub.app`, signing identity, Firebase configuration and existing family data.  
**Roadmap parent:** [Master v9](SARAH_AI_MASTER_ROADMAP_V9.md); linked execution tracker [#68](https://github.com/jeetsisotia/family-hub/issues/68), zero-cost gate [#91](https://github.com/jeetsisotia/family-hub/issues/91), chat draft [#112](https://github.com/jeetsisotia/family-hub/pull/112).

## Scope and status boundaries

- **Already built in draft:** family-group and one-to-one private chat, media/emoji/GIF/one-time location and account-isolation work in PR #112. Its exact-head six CI workflows have passed at `d47b99aa`; that does **not** establish physical-device or paid-provider acceptance, signing compatibility of a new release, or cross-device delivery.
- **Already covered elsewhere in v9:** Journal (JRN), Vehicle (VEH), birthday/reminder and FASTag links (LINK), privacy/security (CAP-SEC), Hark features (HK), cross-module scenarios and six-category navigation. **Do not duplicate schemas, hubs or roadmap task IDs.**
- **Release blockers** are limited to real app safety/availability and independently checked ₹0 services. Planned improvements stay on separate branches so a usable first family APK is not held hostage by v9.
- The PWA's URL can be publicly reachable even with private authenticated data. **Never claim that a website is a private network or that Firestore access rules provide audited E2EE**.
- Unverified features must be labeled **Planned**, **Limited**, or **Unavailable** in UI and releases. No speculative “100% complete”, guarantee of perpetual free-tier limits or untested integrations.

## Evidence-based missing acceptance paths to prioritize

These entries describe **specific gaps or checks not conclusively established by published build 214 or current draft**, rather than assuming the entire feature does not exist. Link to the existing underlying module and implement **only if the audit confirms missing behavior**.

| ID | Priority | Gap / family-centered need | Existing component to reuse | Functional acceptance required |
| --- | --- | --- | --- | --- |
| FR-01 | P0 before APK | First-install and in-place signed upgrade without data loss | INSTALL.md, build-apk.yml, auth & family setup | Upgrade an existing build-214 phone with its own saved items; no uninstall; same app ID/signer; login and family approved state retained; recovery path documented |
| FR-02 | P0 before APK | Family/relative invitation lifecycle | Existing Family invite/approval and roles | Test owner/admin issue, expiry/revocation, reused/invalid code, pending member, banned member, rejected invite and sign-in on second phone; deny family data until server-confirmed approval |
| FR-03 | P0 before APK | Two-account private messaging delivery and isolation | ChatRepository + PWA DM + Firebase rules | Two physically distinct approved accounts exchange direct messages/photos; third user including admin cannot read DM messages, attachment parts, typing or receipts; switch family/account while reads are in flight |
| FR-04 | P0 before APK | Media degradation and phone permissions | Chat attachment picker/camera + bounded Firestore parts | Ask only when user selects camera/location/notifications/file; deny/partial grants recover; short media within measured limit sends; oversized media shows truthful fallback; cache and temporary captures clear safely |
| FR-05 | P0 before APK | Backup / restore / move to a replacement family phone | Existing backup/export and file export | Owner-selectable verified local export, checksum/schema check, wrong-account rejection, import dry run and duplicate suppression; no auto-upload, no secret export and no silent overwrite |
| FR-06 | P0 before APK | Free quota exhaustion fail-closed UX | Cost manifest #91, Firestore/PWA/media, local AI fallback | Prove project is unbilled, use quotas and hard stops, model denial/temporary service loss and retry without duplicate writes or charges; if provider cannot be verified ₹0, disable that route |
| FR-07 | P0 before APK | Safe private distribution and install help for relatives | APK build, install guide, existing signing/cert check | Owner approves exact tag/SHA and artifact checksum; relatives receive trusted direct APK, compatible package/signature and simple install/update guide; no Play Store/AAB requirement or advice to disable Play Protect |
| FR-08 | P1 next slice | Older relatives' accessible onboarding | Family settings, navigation, existing accessibility | Large text, 320/390 px width, Hindi/English where feasible, readable permission rationale, tap targets, error recovery and an assisted-but-consent-based join flow |
| FR-09 | P1 next slice | Unread direct-chat discovery | Existing Android unread state, chat selector, reminders | Distinct group/DM unread badge, message preview privacy on lock screen, avoid badges for muted/archived chats, clear on actual read; verify account/family change |
| FR-10 | P1 next slice | Smaller ad-hoc family groups | Chat group schema/roles, existing Firestore access | Only selected members (e.g. cousins/trip) may read that group; add/remove membership, former-member history and attachment access defined explicitly; admins cannot bypass private group rule inadvertently |
| FR-11 | P1 next slice | Lost phone and family-member offboarding | Existing family member controls/auth/notification scheduling | Remove access server-side, revoke supported sessions/tokens, clear cached private data on sign-out where possible, document limits of exported files/offline copies; test device lost/replacement |
| FR-12 | P1 next slice | Reliable messaging in low connectivity | Existing local draft/cache and error UX | Display pending/failed/sent status, never claim delivery before server ack, resend idempotently, avoid duplicate expense/action records, recover drafts after offline/foreground transition |
| FR-13 | P1 next slice | Family-friendly notification controls | Existing Worker, notifications, privacy settings | Separate group/DM mute, quiet hours, privacy-safe previews, denied-notification explanation, battery/Doze delay disclosure; no promise of instant push while closed |
| FR-14 | P1 next slice | Cross-module family occasion and expense linkage | LINK-01 birthday, LINK-02 FASTag, family calendar/money | One canonical birthday produces authorized reminders/events; FASTag transactions classify only once into Vehicle + Finance; recurring edits/deletes and cross-account authorization tested |
| FR-15 | P2 after first APK | Shared family photo album and media retention | Existing Memories, documents and local media | Explicit member share scope, storage quota, deduplicated photos, thumbnail, remove/undo and export; no unverified free remote unlimited upload |
| FR-16 | P2 after first APK | Shared chores, shopping and household decision handoffs | Existing tasks, shopping, Family Inbox and approvals | Assignment, acceptance, handoff, due/reminder sync and owner-only sensitive items; offline behavior and exactly-once updates |
| FR-17 | P2 after first APK | Family emergency and elder support flows | Existing SOS, emergency contacts, safety records | Explicit authorized contacts, consented one-time location, offline/denial fallback, simple emergency guide; avoid live tracking or guaranteed delivery claims |
| FR-18 | P2 advanced research | End-to-end encrypted chat and multi-device keys | Current TLS/Firebase rules and credential vault | Design key lifecycle, account switch, membership changes, backup/recovery and third-party audit before any “E2EE” claim; may remain unavailable at ₹0 |
| FR-19 | P2 advanced research | Larger media transfer between phones | Existing chat bounded parts, phone-local storage | Measure quotas; identify legally usable, unbilled transport with recipient access and encryption; do not claim that local phone storage transmits media to relatives |
| FR-20 | P2 advanced research | Live location and background messages | Current one-time location + free Workers | Explicit opt-in/start-stop/expiry/permission checks, background OS limits and verified delivery; show Limited/Unavailable when free infrastructure cannot meet requirements |

## Six-lane parallel work plan (one repository / separate branches)

| Work lane | Independence | First next deliverable |
| --- | --- | --- |
| Messenger & Family | Auth/Firestore rules shared; closely coordinated | FR-02/03/04 + DM usability, without parallel writes to shared Web app.js |
| Life & Family | Isolated UI/data helpers | JRN prototype and LINK-01 with private-by-default tests; not release-blocking |
| Finance & Vehicle | Reuse Money ledger, avoid duplicate schemas | Vehicle expense + FASTag reconciliation tests (LINK-02/17) |
| Health & Fitness | Offline fitness and device consent | Device acceptance of existing HIIT; scoped journal/health views |
| AI & Work | Provider isolation + free-only audit | Offline useful features and safe approval UX; unverified cloud routes remain disabled |
| Studio & Tools | Standalone local processing | Photo/GIF export and small utility regression/permission QA |

**Integration owner controls** `web/app.js`, `web/index.html`, `web/sw.js`, Android shared navigation and `firebase/firestore.rules`; other lanes prepare self-contained modules and deterministic tests. Use draft PRs and CI. Merge to main or deploy the PWA/APK only with explicit owner approval.

## Launch slices and evidence standard

**Release A — Family Messenger ASAP:** exact-head 6/6 CI, signed APK and update compatibility, FR-01/02/03/04/05/06/07, physical family-device acceptance, no pending blocker in enabled services. An APK may be tested as a private artifact before main merge/publication. No Play Store.

**Release B — Daily Family Use:** FR-08 through FR-14, birthday/event sync, essential relatives' accessibility, Journal basics and one vehicle expense link. Full advanced AI and smaller optional groups are not required to ship A.

**Release C — Rich Family Life:** FR-15 through FR-17, broader Journal and Vehicle, Office/Academy/Studio utility modules, with feature-by-feature privacy, correctness and zero-cost evidence.

**Research / conditional:** FR-18 through FR-20 plus Hark-style advanced capabilities. No paid infrastructure, unsupported proprietary messaging interoperability or misleading E2EE claims.

**Definition of done per FR item:** exact file/PR and commit, feature-level positive/negative security tests, scope/account/family switching, quota, no secrets/paid provider, device testing when hardware is needed, clear disabled fallback, screenshots where UI changed and owner approval for release. A label of *Implemented* means source exists; *Verified* requires tests; *Released* requires a published approved artifact.
