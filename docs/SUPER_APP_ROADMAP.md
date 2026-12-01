# SARAH AI super-app roadmap

SARAH AI already runs as a native Android app and a GitHub Pages PWA. This work extends the existing Kotlin/Compose, web and Firebase code, alongside the current Google sign-in, Android package identity, and family data. New features use existing records when their access and sync models fit. Shared and private data continue to use their existing Firestore paths.

## First delivery

- **App Hub** groups the existing Android destinations and web views by purpose and lets users search them from Home. The Android view applies the current family section permissions. The web hub links to views available in the PWA.
- **Private notes on web** support creation, editing and deletion in the existing account-owned notes collection. They appear as **Only me** in Android Family Notes. They are independent of the active family and are excluded from web AI context. Android still supports both shared and private notes.

- **Web trip planner** lets family members with Travel edit access create and edit itinerary, budget and packing details using the same records as Android. Losing Travel access hides retained details and closes and clears an open editor.

- **Web saved products** lets users manage their private Android wishlist from the PWA, with manual seen and target prices and user-opened HTTPS store links.

- **Web Memories** shows family and private albums, with pictures loaded on demand under the same Firebase access rules as Android.

- **Web gym logger** saves private workout sets and shows estimated strength history from the same records as Android Gym History.

- **Web statement import** previews supported INR CSVs locally and saves selected transactions to **Only me** without bank credentials. Possible duplicates, including matches to Android imports, require review. Legitimate repeated payments remain selectable; retrying the same file does not overwrite already imported records. A current online account snapshot is required before saving.

The [web guide](WEB-AND-DESKTOP.md) explains supported formats, permissions and the remaining differences between Android and web. The release adds no paid API, dependency or new database collection. The original `SUPER_APP_FREE_BLUEPRINT.md` attachment is not present in this repository; this table records the recovered roadmap and does not claim that all original blueprint requirements are complete.

## Blueprint coverage and gaps

The web parity integration also adds portable record editors, finance actions, manual health workflows, decisions/study, family administration and native-compatible backup/restore. It was merged in [PR #53](https://github.com/jeetsisotia/family-hub/pull/53) on 1 December 2026 and published as PWA v193 by [Deploy web app #71](https://github.com/jeetsisotia/family-hub/actions/runs/46657477326), from main commit `0b70dcdf`. Publication of this scoped integration does not complete every blueprint phase; the nine-area gaps below remain. [WEB_APP_PARITY.md](WEB_APP_PARITY.md) separates record editors from specialist workflows and platform-dependent features.

| Area | Already in SARAH AI | Next improvement |
| --- | --- | --- |
| Communication | Family chat, attachments, voice notes and calls on Android and web. Android also has additional chat screens. | Add cross-platform encrypted message storage with a reviewed key/device recovery model, and check call behavior on restrictive networks. |
| AI and productivity | Assistant, tasks, reminders, documents and private notes on web. The parity integration adds meeting/project/knowledge editors, decisions and graded flashcard study. | Add local-only document OCR and searchable text, then expand planner recurrence and capture/research workflows. |
| Embedded browser | Android browser, service links and a private wishlist on Android and web. | Add shared wishlist parity using the Home section permissions. Validate Android session isolation and media controls against WebView/website support. |
| Finance | Transactions, accounts, cards, budgeting and statement tools. Android offers broader import and reconciliation tools. Web imports supported INR CSVs with duplicate review. | Expand browser-local statement formats and reconciliation. |
| Navigation | Android trip planning, saved places and map handoffs. Web edits synced trips and itineraries. A new, opt-in PWA activity tool records filtered GPS fixes in memory and exports GeoJSON locally; it stops on page exit and never sends positions to Firebase. | MapLibre/OpenStreetMap turn-by-turn routing and Android/background activity remain separate work. |
| Media | Android memories, photos and local capture. Web can browse synced albums. A private PWA Photo Studio now offers center-crop, rotation, mirror, brightness/contrast, undo/redo and local PNG export. Originals are unchanged; editor contents are discarded on session change. | Non-destructive cloud edit stacks, free local video editing, smart tagging and native parity remain separate tasks. |
| Fitness and health | Android Health Connect, gym logs with estimated 1RM, and private fitness coach on Android and web. | Add workout editing and progression charts across both platforms. Health Connect stays Android-local. |
| Family, home and safety | Family permissions, tasks, shopping, calendars, Android safety tools, themes and utilities. The web parity integration adds family setup/roles/access/budget and portable home record editors. | Extend supported safety controls beyond the native app. Evaluate opt-in local MQTT/Matter separately from vendor-app shortcuts. |
| Plugins and connectors | Android connected apps and declarative plugins. | Expand the permission-scoped catalog and review a host-controlled, per-call-approved MCP client. OAuth secrets and executable extensions need a dedicated trusted host. |

The first delivery requires no new dependency, service or paid API. Future work should fit the existing Firebase Spark limits and prefer on-device or self-hosted open-source tools where a free tier cannot support the feature. Device permissions, provider quotas and release prerequisites are tracked in [the completion checklist](SARAH_AI_COMPLETION_PLAN.md).
