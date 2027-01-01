// Free AI providers for the web assistant, with the same rules as Android (Providers.kt / AiRouting):
// Gemini free models, Groq's pinned free model, and OpenRouter's "openrouter/free" router with paid fallbacks,
// prices, web search and file plugins all switched off. No paid OpenAI or Anthropic route exists here.
export const PROVIDERS = Object.freeze({
  gemini: { label: "Google Gemini (free tier)", confirm: "this saved key's Gemini project uses the Free tier and has billing disabled", keyHint: "Gemini API key" },
  groq: { label: "Groq (free plan)", confirm: "this Groq account is on the Free plan with no payment method added", keyHint: "Groq API key (gsk_…)",
    url: "https://api.groq.com/openai/v1/chat/completions", model: "qwen/qwen3.8-27b" },
  openrouter: { label: "OpenRouter (free models only)", confirm: "this OpenRouter account has no credits or payment method, so only free models can run", keyHint: "OpenRouter API key (sk-or-…)",
    url: "https://openrouter.ai/api/v1/chat/completions", model: "openrouter/free" },
});
export const providerIds = Object.keys(PROVIDERS);
export const isProvider = (id) => Object.hasOwn(PROVIDERS, id);

/**
 * OpenAI-format request body for Groq or OpenRouter. Only images can be attached (as a data URL); other files
 * need Gemini. OpenRouter is pinned to free models with fallbacks and paid features off, like the phone.
 */
export function compatBody(provider, system, turns, attachment) {
  const p = PROVIDERS[provider];
  if (!p?.url) throw new Error("Not an OpenAI-compatible free provider");
  const messages = [{ role: "system", content: system }];
  turns.forEach((m, i) => {
    const last = i === turns.length - 1;
    if (last && attachment && String(attachment.mime).startsWith("image/") && m.role === "user") {
      messages.push({ role: "user", content: [{ type: "text", text: m.text }, { type: "image_url", image_url: { url: `data:${attachment.mime};base64,${attachment.b64}` } }] });
    } else messages.push({ role: m.role, content: m.text });
  });
  const body = { model: p.model, messages, stream: true, temperature: 0.4 };
  if (provider === "openrouter") {
    body.provider = { allow_fallbacks: false, max_price: { prompt: 0, completion: 0, request: 0, image: 0 } };
    body.plugins = [{ id: "web", enabled: false }, { id: "file-parser", enabled: false }];
  }
  return body;
}

/** Text in one OpenAI-format stream chunk. */
export const compatChunkText = (j) => (j?.choices || []).map((c) => c?.delta?.content || "").join("");

/** Whether this provider can take the attached file (Gemini: images, PDF, text; others: images only). */
export const acceptsAttachment = (provider, mime) => provider === "gemini" || String(mime || "").startsWith("image/");
