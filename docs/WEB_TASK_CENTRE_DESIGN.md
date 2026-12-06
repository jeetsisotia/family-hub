# Web task centre: privacy design (decided 6 Dec 2026)

AI tasks live only on the phone, encrypted per account (`AgentStore`, `KeyVault`). Nothing is in Firestore.

**Decision:** a read-only web task centre fed by an **opt-in encrypted summary**. Plain Firestore task records are not used, because task titles and notes would be readable on Firebase.

## Design
- Off by default. The owner turns it on in the phone's AI Tasks screen and chooses a passphrase (at least 10 characters). It is never sent anywhere; the phone keeps it in its own encrypted store (same as the tasks) so changes can upload on their own.
- The phone encrypts the task list (id, title, status, updated time, blocked reason; at most 200 tasks and 200 KB) with AES-GCM. The key comes from the passphrase through PBKDF2-SHA-256 (310,000 rounds, random salt). The ciphertext is bound to the owner's uid.
- It uploads one blob to `users/{uid}/private/taskSummary`. The existing owner-only rules cover it, and the family cannot read it.
- The web asks for the passphrase, decrypts in the browser, shows the 10 statuses with filters, and keeps the plain text only in memory. Turning the feature off on the phone deletes the blob.
- The web never writes tasks. The phone stays the source of truth.

## Done
- `core/agent/TaskSummaryCrypto.kt` (phone seal/open, no Android dependency) with `tools/tasksummary-test`. It reads an envelope made by the web module and the other way round (a fixed test vector).
- `web/task-summary.mjs` (seal/open) with `tools/web-test/task-summary.mjs`.

## Remaining
1. (done in this slice) Phone: opt-in switch on AI tasks, upload 3 s after any change, delete when off. The passphrase is kept in the phone's encrypted store so uploads can happen without asking again; Firebase never gets it.
2. (done) Firestore rules test for `users/{uid}/private/taskSummary` (owner only).
3. (done) Web: Assistant page task centre that asks for the passphrase and renders the list read-only (`web/task-centre.mjs`).
4. (done) What's new entry id 8.
