# ALZÉRA API integrations

| Service | API | Scopes | Status | What it needs |
|---|---|---|---|---|
| Firebase Auth and Firestore | Firebase SDK | — | Working | — |
| Gemini | Generative Language API, your own key | — | Working | Your key |
| OpenAI | Responses or Chat Completions API, your own key | — | Planned (E) | Your key |
| Anthropic Claude | Messages API, your own key | — | Planned (E) | Your key |
| Gmail, Drive, Calendar (read) | Google REST via AuthorizationClient | `gmail.readonly`, `drive.readonly`, `calendar.readonly` | Code ready | Your Google Cloud OAuth consent screen and enabled APIs |
| Google Calendar and Drive (write) | Same | `calendar.events`, `drive.file` | Planned (F) | Consent-screen update; separate opt-in |
| Google Contacts | People API | `contacts.readonly` | Planned (F) | Same |
| Health Connect | Android SDK | Steps, distance, calories, exercise, sleep, heart rate, weight (read) | Working (phone) | — |
| Microsoft 365 (Outlook, Calendar, OneDrive) | Microsoft Graph, MSAL | `Mail.Read`, `Calendars.Read`, `Files.Read` | BLOCKED | An Azure app registration (client id, redirect URI) from you |
| Notion, Trello, Slack | OAuth2 REST | Minimal read | BLOCKED | App registrations from you. Most need a client secret, which cannot go in the APK, so a backend would be needed: not possible on Spark without Functions |
| Uber | Universal link `m.uber.com/ul` | — | Working | — |
| WebRTC | Google STUN | — | Working | A TURN server for strict networks (paid) |

Tokens: Google tokens stay in memory (AuthorizationClient). Future connector tokens go in the Keystore, never in Firestore.
