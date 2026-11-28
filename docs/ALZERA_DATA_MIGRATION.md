# ALZÉRA data migration

**Policy:** no destructive migration. Every phase is additive.
- New fields are optional, and readers fall back to the old behaviour.
- Paths and ids stay unchanged.
- "Only me" stays in `users/{uid}`; Personal Space is simply its name.
- Each bundle gets a restore tag (`restore-*`), and Settings → Data & backup can export JSON beforehand.
- Rules changes ship with emulator tests and wait for your approval; `firebase/firestore.rules.backup-*` keeps every earlier version.

| Phase | Change | Migration |
|---|---|---|
| C | Module shares | None (new collection). Sharing is off until you turn it on |
| C | Child flag | Defaults to off. The existing CHILD role is shown as a suggestion only |
| E | AI providers | The existing Gemini key slot is kept; new slots are added per provider |
| G | Automations | New local store; nothing is converted |
