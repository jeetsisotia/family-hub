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


## Setup (owner)

**Google (write).** In Google Cloud Console → APIs & Services → OAuth consent screen (the same project as the read-only setup):
1. Add the scopes `https://www.googleapis.com/auth/calendar.events` and `https://www.googleapis.com/auth/drive.file`.
2. Enable the Google Calendar API and the Google Drive API.
3. While the app is in Testing, add yourself as a test user.

**Microsoft 365.** Go to portal.azure.com → Microsoft Entra ID → App registrations → New registration:
1. Supported account types: "Accounts in any organizational directory and personal Microsoft accounts".
2. Under Authentication → Add a platform → **Mobile and desktop applications**, add the custom redirect URI `com.familyhub.app://oauth/microsoft`.
3. Under API permissions (Microsoft Graph, delegated), add `User.Read`, `Mail.Read`, `Calendars.Read`, `Files.Read` and `offline_access`.
4. Copy the **Application (client) ID** into ALZÉRA → Profile → Connected apps → Microsoft 365. No client secret is needed; do not create one.

**OpenAI and Anthropic.** Create an API key at platform.openai.com or console.anthropic.com. API use is billed by the provider and is separate from ChatGPT or Claude app subscriptions. Paste the key in Profile → AI providers.
