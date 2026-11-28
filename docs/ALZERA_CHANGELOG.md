# ALZÉRA changelog

## 29 Nov 2026: Phases E–J (bundle p99)
- E: AI memory, model lab (second opinion).
- F: plugin registry with switches enforced in agents, connectors, the browser agent, automations and AI providers.
- G: multi-agent trip planner.
- H: family command centre, family inbox, decision board.
- I: projects, flashcards with study.
- J: knowledge vault, research studio, universal capture.
- Rules: new types mapped to sections (project, flashcard → Tasks; knowledge → Documents; decision → Family). Rules-test setup fix.
- Tests: platform-test 63, agent-test 58.

## 29 Nov 2026: Phases B–G (bundle p98)
- B: renamed to ALZÉRA (FamilyHub by ALZÉRA); new bottom navigation Home · Spaces · AI · App Hub · Automations · Profile.
- C: Personal-to-Family sharing (family copies), children and guardians, family approvals. **Rules prepared and tested, not published.**
- D: permission engine, action gateway, event bus, audit log, emergency stop, Privacy centre, Approvals centre.
- E: OpenAI and Anthropic adapters with your own keys, router, price estimates, consent for family data.
- F: connector registry, Google Calendar and Drive write (confirmed one by one), Microsoft 365 read-only (PKCE).
- G: automation builder and engine with templates.
- Backup privacy fix; new item types mapped to sections (Tasks, Home).
- Tests: platform-test (56 checks); rules tests for sharing, children and approvals.

## 28 Nov 2026: Phase A (audit)
- Audit at `68eba7d` (build-126): feature inventory, architecture, roadmap, security, data model, migration, API, plugin, AI and automation architecture, test plan, limitations and cost model.
- No code changes.

## Before ALZÉRA (FamilyHub)
- p94–p96: super-app layer (browser, services, AI agent, cab and job agents, gym, planner, utilities, shopping), build-126.
- See `PROGRESS.md` for the full history.
