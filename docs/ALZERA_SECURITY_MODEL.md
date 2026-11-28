# ALZÉRA security model

## Boundaries (as they are today)

1. **Firestore rules** (`firebase/firestore.rules`, 79+ emulator tests in `firebase/rules-test`) are the real boundary:
   - family membership and admin role
   - section access None, View or Edit (`typesFor`)
   - owner-only `users/{uid}`
   - chat and call participants
   - locations
   - invites that cannot be listed
2. **On the phone:**
   - Android Keystore AES-GCM (`KeyVault`) for AI keys and the career profile
   - app lock (biometric)
   - no secrets in the APK (CI secret and permission audit)
3. **Agent rules** (`AgentLogic`): sensitive steps always wait for the person; secret fields are never read or filled; CAPTCHA, code, sign-in and payment pages are handed over to the person.

## Target: one gateway

Every caller (UI, AI tool, agent, automation, plugin, connector, browser action, search) goes through the same path:

`PermissionEngine.can(actor, action, resource, space)` → `ActionGateway.run(action)`:
1. Check again right before the action runs (zero trust); an approval is tied to the exact action, so a changed action needs a new approval.
2. Ask for approval according to the mode: sensitive actions always ask, children's requests go to a guardian, and nobody approves their own restricted request.
3. Run the action, write an audit record, offer Undo where possible.
4. Honour the global emergency stop (pauses agents, automations and external writes).

Client checks mirror the rules for a clearer UI; the rules stay the enforcement.

## Rules not yet published (need your approval)

The rules from p80 onwards are written and tested but not published: attachments, typing, group calls, per-member access and memories. Phase C will add:
- `users/{u}/shares/{id}` (which module is shared with which family), and family-side read rules that check them
- child flags on member documents

## Never

- Passwords, OTPs or card data reaching the AI.
- Raw API keys in Firestore, logs or backups (backups exclude `KeyVault` storage: `backup_rules.xml`).
- Downloaded or executed plugin code.
- Bypassing a CAPTCHA, an OTP or a service's own confirmation.

## Audit findings to fix in Phase D

1. Android cloud backup excludes the AI keys, Google tokens and AI chats (`backup_rules.xml`, `data_extraction_rules.xml`). It does **not** exclude `fh_browser.xml` (browsing history), `fh_agent.xml` (agent tasks and job tracker) or `filesDir/tools` (voice notes and scans). These should be excluded like the AI chats. The career profile is safe: it is inside `ai_key_vault.xml`.
2. Access checks live in four places: the rules, `AccessState`, `AiActions` and `AgentLogic`. `PermissionEngine` should become the single client decision, tested against the rules.
3. New item types from p94 (place, product, order, meeting_note) are "Only me" by default. Shared copies fall outside every section, so a restricted member cannot load them. Map them to sections (Home, Tasks) when the rules are next updated.
