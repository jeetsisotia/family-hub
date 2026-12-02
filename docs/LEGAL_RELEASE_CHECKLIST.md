# SARAH AI legal and safety release gate

Drafted 2 December 2026. Applies to Android, GitHub Pages PWA, AI, messaging, family, financial and health features.

**Do not merge or publicly deploy these draft policies until the owner and qualified counsel approve them.** The documents intentionally state that they are not yet effective. They are not a legal-compliance certificate.

## Before public publication

- [ ] Identify the legal operator / data fiduciary, address, country, and accurate developer or legal entity name. Replace the temporary project-only identification in every legal file.
- [ ] Publish and test a **private** support, privacy-rights, account-deletion, harmful-content and child-safety reporting route. Do not use public GitHub issues for personal information. Assign grievance personnel and publish contact information where law requires.
- [ ] Obtain counsel review of the **DPDP Act and staged DPDP Rules 2025 commencement** as applicable to release date, and of India's current IT intermediary rules, including the February 2026 amendments if intermediary duties apply.
- [ ] Inventory processing actually performed on Android vs PWA: Firebase/Firestore, Google authentication, Health Connect, Gmail/Calendar, AI providers, prompts, chats, calls, voice, camera, contacts, precise/foreground location, tracking, attachments, and any future advertising.
- [ ] Confirm legal basis, consent notice, processor contracts, optional-permission explanations, retention schedule, deletion/backups, data subject complaints and breach procedures.
- [ ] Ensure Android and web provide **working** in-app and external website account-deletion requests. Google Play requires both, not a statement that users can request one. Verify deletion of associated data and backup handling.
- [ ] Evaluate child account restrictions, parental controls, chat reporting/blocking, moderation and incident response before launching general messaging to minors.
- [ ] Verify cloud AI privacy disclosures, provider billing restrictions, and agent action review and consent before enabling automation.
- [ ] Verify and record full browser/device account isolation, Firestore security rules, and permission-based family access. Do not claim chat is end-to-end encrypted.
- [ ] Confirm actual product / service claims against implemented code and Play Store Data safety, Health Connect and user data declarations.
- [ ] Assign a final effective date, policy version, change notice and re-acceptance process. Current sign-in acceptance is an **unchecked UI acknowledgment**, not a durable cross-device evidence record. If audited acceptance is needed, design an authenticated, account-scoped, timestamped server-side record with authorised write rules and versioning.
- [ ] Translate notices into supported local languages if needed; test keyboard/screen-reader access, offline Android rendering, small screens and signed-out navigation.
- [ ] Remove all draft banners only after final review and signed-off publication. Keep the full documents publicly accessible at fixed paths.

## Current integration

- Website legal centre: `web/legal/index.html`. Android bundled offline copy: `app/src/main/assets/legal/index.html`.
- Website signed-out consent checkbox and Settings links: `web/index.html`, `web/app.js`.
- Android signed-out consent checkbox, offline viewer and Settings links: `LoginScreen.kt`, `LegalActivity.kt`, `FamilyScreens.kt`.
- Automated static check: `node tools/web-test/legal-policy.mjs`.

## Official reference pages

- India MeitY 2025 DPDP Rules (staged commencement): https://www.meity.gov.in/
- Ministry of Information and Broadcasting 2026 IT Rules compilation: https://www.mib.gov.in/
- Google Play User Data and account-deletion policy: https://support.google.com/googleplay/android-developer/answer/10144311
