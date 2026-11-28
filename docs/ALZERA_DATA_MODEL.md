# ALZÉRA data model

## Firestore (unchanged paths)

| Path | Holds |
|---|---|
| `users/{uid}` | Profile, familyIds, activeFamilyId |
| `users/{uid}/{collection}/{id}` | "Only me" records (items, events, expenses, tasks), step history, ID numbers |
| `invites/{code}` | familyId, familyName |
| `families/{f}` | Name, ownerUid, inviteCode, budget |
| `families/{f}/members/{uid}` | Role, isAdmin, status, perms {section: none, view or edit} |
| `families/{f}/items/{id}` | Typed records (`type`: subscription, loan, account, card, reminder, note, document, workout, place, product, order, meeting_note …) |
| `families/{f}/events`, `expenses`, `tasks`, `trips` | Calendar, money, tasks and shopping, trips |
| `families/{f}/memoryParts`, `memoryNotes` | Memory photos (compressed parts) and comments |
| `families/{f}/chats/{c}/messages`, `parts`, `typing`, `reads` | Chat |
| `families/{f}/calls`, `groupcalls` (+`signal`) | WebRTC signalling |
| `families/{f}/locations/{uid}` | Live location |
| `families/{f}/documents` | Document records (files stay on the phone) |

## On the phone only

| Store | Holds |
|---|---|
| `ai_key_vault` (Keystore) | AI keys, career profile |
| `fh_agent` | Agent tasks, mode, job tracker |
| `fh_browser` | Bookmarks, history, downloads, site permissions |
| `fh_planner`, `fh_tools` | Day focus, currency rate |
| `filesDir/tools` | Voice notes, scans |
| Room (`data/local`) | Small local cache |

## Planned additions (Phase C onwards, additive only)

| Path | Holds |
|---|---|
| `users/{uid}/shares/{shareId}` | {module, familyId, createdAt}; module-based sharing |
| `families/{f}/members/{uid}.child` and `.guardians` | Child restrictions |
| `families/{f}/approvals/{id}` | Requests from children or agents waiting for a guardian |
| `users/{uid}/aiMemory/{id}` | Optional AI memory the user can review and delete. Or on the phone only; to be decided in Phase E |
