# ALZÉRA AI architecture

**Existing:**
- `AiProvider` interface, with `GeminiClient` as the only adapter: chat, streaming, model list, key test.
- `GeminiErrors` gives each error its own message (tested).
- `AiSession`: model choice and fallback across Gemini models, per-uid limits (`AiLimiter`).
- `AiContext` and `FamilyAiAssistant`: family data context, Hinglish matching.
- `AiActions`: confirm-before-save, Undo of the last created record, `AiAudit` history.

**Target (Phase E):**
- `ProviderRegistry`: Gemini, OpenAI and Anthropic adapters behind `AiProvider`. Keys are per provider in `KeyVault` slots (`ai:<provider>:<uid>`).
- Router:
  - Auto: the cheapest capable connected model.
  - Preferred with fallback: only to providers you allowed.
  - Manual.
  - Never switches silently to a paid model; shows which provider and model answered.
- `UsageManager`: tokens and estimated cost from each provider's published prices (editable, since prices change), with a daily cap.
- `ToolRegistry`: the existing actions become tools with schemas; every tool call goes through `ActionGateway`.
- Context: permission-aware. Only the sections the person can see, and health or finance data only after consent (the same consent switch for every provider).
- Memory: optional, on the phone by default, with review, edit, pause, delete and export, kept separate for Personal and each family.
- Second opinion: the same question sent to two connected providers after you approve, with the answers compared side by side.
- Never sent to any provider: passwords, OTPs, card numbers, keys.
