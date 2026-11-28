# ALZÉRA limitations (known up front)

- **No live data feeds:** no Account Aggregator bank sync (needs a licensed FIU partner), no live prices, rates or weather on Spark without keys.
- **Connectors that need a client secret** (Notion, Slack and most others) need a backend. The Spark plan has no Cloud Functions, so they are BLOCKED unless you approve paid infrastructure.
- **Calls** without a TURN server can fail on strict networks.
- **Files** (documents, receipts) stay on the phone; photos in memories are compressed into Firestore. Cloud Storage needs the paid plan.
- **Background automations** run when Android allows: periodic, at least 15 minutes, delayed by battery saver.
- **Plugins** are declarative only; no third-party code.
- **ALZÉRA** is not cleared as a trademark, domain or Play name.
- Everything in `docs/LIMITATIONS.md` still applies.
