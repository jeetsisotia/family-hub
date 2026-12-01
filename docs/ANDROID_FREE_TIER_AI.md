# Android free-tier AI configuration

Android keeps the existing Gemini, Groq and OpenRouter adapters and their approved-model allowlists. Remote AI requires the signed-in person to save a key and explicitly confirm its account configuration. The local assistant remains available when no provider is eligible.

## Setup

1. Save a key in AI settings or AI providers. This only writes to the existing encrypted on-device vault; it makes no provider request.
2. Confirm the account configuration for that saved key:
   - Gemini: its project uses the Free tier and has billing disabled.
   - Groq: its organization uses the Free tier with no paid usage enabled.
   - OpenRouter: its account is free and unbilled, with no paid default plugins or external provider BYOK credentials.
3. Use **Test saved key** if desired. The test and ordinary inference both require the saved key's confirmation.

The confirmation is the person's statement about account configuration. It is not an automated billing check or a guarantee of a zero bill. Turn it off before enabling billing or paid account features. Provider quotas, availability and terms still apply.

## Credential lifetime

Confirmation is stored in the same encrypted, backup-excluded vault as the key, under the full account UID and provider. A versioned SHA-256 fingerprint also binds the statement to the exact saved key. No global confirmation or raw key is written to ordinary settings.

Existing keys and supported migrated keys with verified full-account ownership are retained but start inactive because they have no confirmation. Unsupported older credentials without trustworthy owner metadata, including legacy short-hash Gemini slots, are not loaded or assigned to an account. Their legacy bytes remain on the device, and one-time key re-entry plus confirmation is required; supported full-owner encrypted records remain readable. Saving a replacement or removing a key clears its confirmation; restoring identical key bytes does not restore the old statement. Revoking confirmation keeps the encrypted key saved.

Confirmation writes and removals require an acknowledged synchronous vault commit. A key replacement or removal first requires that durable confirmation removal to succeed; key encryption/storage otherwise stays unchanged. If storage refuses or throws during a confirmation update, the UI reports failure and keeps that UID/provider blocked in the current process. Signing out and back in cannot clear this pending failure. **Retry saving paused state** retries the durable revocation without deleting the saved key; a later successful explicit confirmation can also resolve the block.

This failure block is an in-memory safeguard, not a claim that a failed disk write succeeded. If persistent storage cannot be updated, durable revocation across a process restart cannot be promised; the error asks the person to retry the change before restarting. The app never reports a failed confirmation mutation as saved.

All remote entry points require eligibility: direct inference, streaming, provider/model fallback, model listing and key testing. Tests accept a session lease rather than an arbitrary raw key. A credential or confirmation change advances the active account's session generation, so queued operations and in-flight replies cannot resume after a same-key revoke/reconfirm cycle. A request already sent to a provider cannot be recalled by this local gate.

## OpenRouter request restrictions

The app sends `openrouter/free`, no model fallback list, `provider.allow_fallbacks: false`, and zero `provider.max_price` values for prompt, completion, request and image prices. Web and file-parser plugins are explicitly disabled in the request. No server tools or PDF parser inputs are added by this adapter.

These controls restrict model routing; they are not an account-wide spending cap. OpenRouter account defaults can enforce plugins that requests cannot disable. That is why the account confirmation also excludes paid default plugins and external BYOK billing.

## Official provider contracts

- [OpenRouter Free Models Router](https://openrouter.ai/docs/guides/routing/routers/free-router)
- [OpenRouter provider price filters and provider fallbacks](https://openrouter.ai/docs/guides/routing/provider-selection)
- [OpenRouter model fallbacks and billing](https://openrouter.ai/docs/guides/routing/model-fallbacks)
- [OpenRouter default plugins and override restrictions](https://openrouter.ai/docs/guides/features/plugins)
- [Gemini billing and tiers](https://aistudio.google.com/docs/billing)
- [Google Cloud project billing information and OAuth requirements](https://docs.cloud.google.com/billing/docs/reference/rest/v1/projects/getBillingInfo)
- [Groq billing and Free/Developer tiers](https://console.groq.com/docs/billing-faqs)

An ordinary Gemini key does not supply the OAuth/IAM authorization needed to inspect its project's billing configuration. Groq's public API does not document an ordinary-key free-tier attestation endpoint. This release therefore makes the explicit configuration prerequisite visible rather than claiming to verify billing automatically.

Run the synthetic offline regression suite with `bash tools/ai-test/run-free-tier.sh`; it never uses real keys or calls an AI provider.
