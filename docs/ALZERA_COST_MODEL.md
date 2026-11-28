# ALZÉRA cost model

| Item | Today | Plan |
|---|---|---|
| Firestore (Spark: 50k reads, 20k writes a day, 1 GiB) | About 6,700 reads a day for one family | Pagination and caching keep new modules within Spark; more families could approach the limits |
| Firebase Auth | Free | Free |
| AI | Your own keys; you pay the provider directly (Gemini has a free tier) | Usage and estimated cost shown in the app, with caps |
| Google APIs (Gmail, Drive, Calendar) | Free quota | Free |
| Microsoft Graph | Free | Needs an Azure app registration (free) |
| TURN for calls | Not used | Optional, about US$5–20 a month (for example Twilio or a small VPS); only with your approval |
| Cloud Storage for files | Not used | Blaze plan; only with your approval |
| Cloud Functions (secret-holding connectors, shared AI) | Not used | Blaze plan; only with your approval |

Nothing paid is turned on without your explicit approval.
