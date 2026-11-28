# ALZÉRA test plan

**Regression baseline (build-126, run 46163527695):**
- emulator: 152 checks PASS, 0 FAIL, no crash
- Android 9 PASS
- unit suites: ledger, import, health, reminder, safety, sync, search, split, chat, call, memory, perms, update, ai, agent and phase1–4, all PASS
- rules: 79+ emulator tests

**Every phase adds:**
- **Unit tests** for its pure logic (tools/*-test; plain Kotlin run in CI).
- **Rules tests** for any rule change: Personal and Family isolation, "Only me" overrides, shares, children, admin transfer.
- **Emulator checks** (DemoActivity routes plus CHECK lines) for every new screen, light and dark, 360 dp with 1.3× text.
- **PermissionEngine matrix test:** for every (role, section level, child, action), the client decision equals the rules decision.
- **Gateway tests:** a sensitive action never runs without approval; a changed action needs a new approval; the emergency stop blocks it; Undo works.
- **AI routing tests:** no silent switch to a paid model; consent is required for health and finance context.
- **Automation tests:** no duplicates, no loops, rate limit respected.

Emulator results are never reported as phone results. The physical-phone checklist is collected in the final report.
