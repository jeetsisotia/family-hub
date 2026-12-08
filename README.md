# SARAH AI

**Smart Assistant for Real-life Activities** · *Your Life. One Intelligence.*

<img src="docs/brand/sara-ai-icon-768.png" alt="SARAH AI icon: a glass circuit S" width="128">

Brand, icon assets, welcome animation and haptics: [docs/brand/BRANDING.md](docs/brand/BRANDING.md).

SARAH AI (formerly Family Hub and ALZÉRA) is an Android app and web app (PWA) for the owner's family and approved relatives, distributed by verified direct APK download rather than the Play Store. Web: https://jeetsisotia.github.io/family-hub/ . The Android application id (`com.familyhub.app`), signing key, Firebase project and data stay the same, so updates install over the old app. It covers:

- **Money:** accounts, credit and debit cards, loans and EMIs, a due calendar, expense splitting, savings challenges, and import from shared or pasted bank SMS, Gmail and statements
- **Health:** activity rings, sleep, heart rate, weight and BMI through Health Connect, your own records and a personal offline fitness coach
- **Everyday life:** reminders, shopping, tasks, documents, events, trips, memories with photos, family chat and calls, home screen widgets
- **An assistant** that works from your own data

Everyone signs in with Google. A family has a Super Admin, Family Admins and Members; admins can set per-section access (None / View only / Full) for each member.

| Document | What is in it |
|---|---|
| [docs/INSTALL.md](docs/INSTALL.md) | Download and install the APK, first start, permissions, and developer setup |
| [docs/FEATURES.md](docs/FEATURES.md) | What is built, section by section |
| [docs/SARAH_AI_COMPLETION_PLAN.md](docs/SARAH_AI_COMPLETION_PLAN.md) | Current implementation, remaining CI checks and owner-controlled release gates |
| [docs/SUPER_APP_ROADMAP.md](docs/SUPER_APP_ROADMAP.md) | App Hub, Android/web parity, and gaps across the nine super-app areas |
| [docs/TESTING.md](docs/TESTING.md) | Test results and a checklist for your phone |
| [docs/LIMITATIONS.md](docs/LIMITATIONS.md) | Known limits, and the integrations that need Google's or a partner's approval |
| [docs/PHONE_TEST_CHECKLIST.md](docs/PHONE_TEST_CHECKLIST.md) | One checklist for your phone |
| [docs/FIREBASE_SECURITY_REVIEW.md](docs/FIREBASE_SECURITY_REVIEW.md) | Rules waiting for approval, how to publish and roll back |
| [docs/PLAY_PROTECT_INVESTIGATION.md](docs/PLAY_PROTECT_INVESTIGATION.md) | Why SMS reading was removed |
| [PLAN-V2.md](PLAN-V2.md) | The v2 plan, decisions and the money rules |
| [firebase/](firebase/) | Firestore security rules, and a backup of the earlier rules |
| [tools/](tools/) | Plain-Kotlin tests for the money engine, the importers and the assistant |

**Get the latest APK:** [GitHub Releases](https://github.com/jeetsisotia/family-hub/releases/latest) → `SARAH-AI-2.1.x-sms.apk` (installs over the previous version; the app also shows updates in Settings → App updates).
