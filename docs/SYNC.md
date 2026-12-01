# SARAH AI: one account, Android + web + desktop (sync architecture)

Firestore (Spark plan) is the single shared source of truth. Android and the web are two views of the same records;
there are no Android-only or web-only copies of shared data.

| Data | Path (scope) | Android | Web / Windows PWA |
|---|---|---|---|
| Transactions, income, transfers, bills | `families/{f}/expenses` (family) · `users/{uid}/expenses` (Only me) | live listener, Firestore offline cache | live listener, persistent IndexedDB cache |
| Reminders, accounts, cards, categories, documents (metadata), medicines… | `families/{f}/items` · `users/{uid}/items` | live | live |
| Calendar events | `families/{f}/events` | live | live |
| Trips and itineraries | `families/{f}/trips` (Travel access) | live, edit | live, edit; cached details and open editors cleared when access is lost |
| Private notes, saved products and gym sets | `users/{uid}/items` with existing `note`, `product` and `workout` types | live | live, edit/create where supported |
| Memories | `families/{f}/items` filtered to `type=memory`, plus private `users/{uid}/items` | live; create and browse | live album list; protected photo parts fetched on demand |
| Family chat | `families/{f}/chats/family/messages` | live | live (last 150) |
| **AI conversations** (p158) | `users/{uid}/aiChats/{id}` (owner only) | local file + live listener | live listener |
| Active family | `users/{uid}.activeFamilyId` | follows live | follows live, and switching here switches the phone (p158) |

Synced records use stable IDs and the existing Android fields. Their owner/scope is the family path or `users/{uid}` for "Only me"; timestamp fields follow each record type's existing schema.

## Offline, conflicts and duplicates
- Both platforms use Firestore's offline cache. Basic writes that support offline persistence can queue until reconnect; actions requiring fresh server reads or transactions, including web CSV imports, finance payments, health check-ins and backup/restore, require a connection. The web sync indicator aggregates pending writes and cache/server status across its listeners.
- Edits to shared records use `SyncMath.conflict/merge` on Android (another person's newer save is shown, field by field,
  never silently overwritten).
- Android imports use `Duplicates` (same amount, date window, reference) before writing. Web CSV imports compare existing account records, ask the user to review possible duplicates, and use stable import IDs in an atomic transaction so retries never overwrite existing records. Web CSV import requires an online owner-expenses snapshot and an online commit; it is not queued offline.
- AI conversations: `ChatSyncMath.plan` (newer copy wins per conversation; tombstones delete everywhere;
  messages only in the older copy are appended, never lost). Unit tested in `tools/sync-test`.

## Family switching
Changing the family on either device writes `users/{uid}.activeFamilyId`; the other device follows within seconds.
The web stops every family listener and clears its family state before listening to the new family, so records from
the previous family cannot appear. Personal ("Only me") records live under `users/{uid}` and never under a family.

## Firestore rules
No rule change was needed: `users/{userId}/{document=**}` is already owner-only (published rules, 30 Nov 2026).

## Cross-platform test matrix (status in PROGRESS.md / TESTING.md)
1 Android txn → web · 2 web edit → Android · 3 AI chat Android → web · 4 web AI message → Android · 5 web reminder →
Android · 6 Android category → web · 7 family switch → web follows · 8 personal never in family · 9 simultaneous edits ·
10 offline then reconnect · 11 no duplicate txns · 12 chat not lost · 13 attachments for authorised users ·
14 notifications not duplicated after reconnect.


## Session and family isolation (p172)
- Signing out or switching Google accounts unsubscribes the prior account's profile and data listeners, ends any active browser call, stops local call media, and clears private/family records from in-memory state.
- Switching families clears the previous family's members, calls, group calls, chat, typing and read receipts before new listeners attach. The account's personal ("Only me") records and owner-only AI conversations remain attached to the same account.
- The browser seeds its active-family listener from the profile read at sign-in. If the phone switches family between that read and the first live snapshot, the browser follows the new family instead of accepting a stale initial snapshot.
- Pure state-reset and active-family decision logic is tested in `tools/web-test/sync-state.mjs`.


## Browser call teardown (p173)
- Local media/peer connections close before awaiting the network write for a direct-call hang-up or group-call leave. Firestore updates may queue offline without leaving the browser microphone/camera active.
- Account/family transitions leave the current participant from a group call; they do not end the room for everyone. The room is ended only when explicitly requested or no other participants remain.
