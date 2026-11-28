# ALZÉRA implementation roadmap

The roadmap follows the specification's phases A–L, ordered by dependency. Each phase ends with a stable checkpoint:
- a bundle,
- CI green (build, emulator, Android 9, unit and rules tests),
- updated docs,
- a restore tag.

**"Needs approval"** marks steps I will not start without your go-ahead.

| Phase | Scope | Depends on | Needs approval | Size |
|---|---|---|---|---|
| **A. Audit and safety** | This audit: inventory, architecture, security, data, cost, test plan, regression baseline (build-126: 152 emulator checks) | — | — | **Done** |
| **B. Brand and design** (done p98: brand and navigation) | `Brand` config object (name, tagline, sub-brand); "FamilyHub by ALZÉRA" in About and Login; shared states (empty, error, loading); approval-card and agent-activity components; consistency pass | A | **Yes:** whether to change the launcher name to ALZÉRA (trademark not cleared), and the new bottom navigation | M |
| **C. Identity and spaces** (p98: sharing, children, approvals; rules waiting) | `SpaceContext`; Personal Space screen; "Choose your family" screen; module sharing from Personal to selected families (`users/{u}/shares`, rules); child restrictions; admin transfer with acceptance | B | **Yes:** new Firestore rules, plus publishing the waiting p80+ rules | L |
| **D. Core platform services** (done p98) | `PermissionEngine` (wraps Permissions.kt; unit-tested against the rules matrix), `ActionGateway`, `EventBus`, `AuditLog`, global emergency stop | C | — | M |
| **E. Universal AI** (p98: providers and router; memory and model lab next) | `ProviderRegistry` with OpenAI and Anthropic adapters (bring your own key, Keystore), router (Auto, Preferred with fallback, Manual), usage and cost display, optional memory (local, reviewable), command bar, model lab | D | — (your own keys only) | L |
| **F. App Hub and plugins** (p98: Google write, Microsoft 365; plugin registry next) | Connector registry; Google write scopes (Calendar event, Drive save) as separate opt-ins; declarative plugin registry and permission manifest; Microsoft, Notion and Slack connectors only after you register OAuth apps | D, E | **Yes:** Google consent-screen changes; OAuth client IDs from you | L |
| **G. Agents and automation** (p98: automation builder; multi-agent orchestrator next) | Agent registry on `ActionGateway`; orchestrator for multi-step tasks; automation builder (trigger, condition, action) on the EventBus and WorkManager; templates (bill email → reminder, document expiry → reminder) | D, E | — | L |
| **H. Family and communication** | Family command centre, inbox, decision board (polls exist), availability (free/busy), care coordination; chat additions (disappearing messages, location in chat) | C | Rules for new collections | M |
| **I. Personal Life OS** | Projects and dependencies, focus sessions, vault version history, time-limited sharing, AI document extraction, learning (flashcards, courses), travel itinerary, scenario simulator | D, E | — | L |
| **J. Advanced intelligence** | Knowledge graph (local index), research studio, AI debate, decision journal, predictive suggestions | E, I | — | L |
| **K. Ecosystem** | Plugin SDK docs, wearables through Health Connect, offline AI (on-device models where available) | F | Deferred | — |
| **L. Final integration** | Full regression, performance, phone checklist, APK checksum, report | all | — | M |

## Proposed first build after approval

**B plus D.** Neither changes data or rules: brand configuration, design components, `PermissionEngine`, `ActionGateway`, `EventBus` and `AuditLog`, with existing features moved onto the gateway behind the same UI. Then **E** (multi-provider AI). C, F and H wait for the rules and OAuth decisions.

## Decisions (answered 28 Nov 23:2x)

Brand: rename to ALZÉRA now. Navigation: switch to the new tabs. Rules: prepare and test; the owner publishes. Connectors: Google write, Microsoft 365, all eligible apps.

## Original questions

1. **Brand:** keep the launcher name "Family Hub", and show ALZÉRA in About, Login and the splash screen (recommended until the trademark is checked)? Or rename to "ALZÉRA" now?
2. **Navigation:** move to Home · Spaces · AI · App Hub · Automations · Profile? Finance, Health and Chats would move into Spaces.
3. **Firestore rules:** may I prepare (not publish) the Space-sharing and child-restriction rules? Will you publish the waiting p80+ rules?
4. **Connectors:** which OAuth apps will you register: Google (consent screen exists, write scopes need updating), Microsoft (Azure), Notion, Slack?
