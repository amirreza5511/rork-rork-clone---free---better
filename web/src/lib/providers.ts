/**
 * Provider vault + local AI + automatic switching (Phase 6).
 *
 * All keys live only in this browser's localStorage — never sent anywhere
 * except directly to the provider the user chose.
 */

export type ProviderId =
  | "free"
  | "openai"
  | "anthropic"
  | "gemini"
  | "nvidia"
  | "openrouter"
  | "groq"
  | "mistral"
  | "cerebras"
  | "cohere"
  | "custom"
  | "local";

/** "auto" = free cloud when online, local AI when offline */
export type ProviderSelection = "auto" | ProviderId;

export interface Vault {
  openaiKey: string;
  openaiModel: string;
  anthropicKey: string;
  anthropicModel: string;
  geminiKey: string;
  geminiModel: string;
  nvidiaKey: string;
  nvidiaModel: string;
  openrouterKey: string;
  openrouterModel: string;
  groqKey: string;
  groqModel: string;
  mistralKey: string;
  mistralModel: string;
  cerebrasKey: string;
  cerebrasModel: string;
  cohereKey: string;
  cohereModel: string;
  elevenlabsKey: string;
  sunoKey: string;
  customName: string;
  customBaseUrl: string;
  customKey: string;
  customModel: string;
}

export interface LocalAiConfig {
  /** e.g. http://localhost:11434 (Ollama) or http://localhost:1234 (LM Studio) */
  baseUrl: string;
  model: string;
}

export interface ProviderSettings {
  selection: ProviderSelection;
  vault: Vault;
  localAi: LocalAiConfig;
}

const STORAGE_KEY = "aun.providers.v1";

/**
 * Owner-provided free-tier keys, embedded at the owner's explicit request.
 * HONEST WARNING (acknowledged by the owner): these are visible in the public
 * site bundle — anyone could use up the free daily quota. No payment method is
 * attached to either key, so the worst case is a drained quota; regenerate the
 * key at the provider and update here if that happens.
 */
const SEED_GROQ_KEY = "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";
const SEED_GEMINI_KEY = "AQ.Ab8RN6KOE4srU9xoamc6YPO4K4AalxH1mFAbZrzcKh4hWQdiDQ";
const SEED_MISTRAL_KEY = "pjw1bGB5mSJFPfK1OEBJYkPr0CWfLqJ5";
const SEED_CEREBRAS_KEY = "csk-hn5hhwy98thcnrdfnn6ef5efjkn3mt9neeyx8yjnvhf2hxvr";
const SEED_COHERE_KEY = "XElfQQqplUtHWQI7E24tHz9jAvGA88rbxerk3RL8";
const SEED_NVIDIA_KEY = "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";
const SEED_OPENROUTER_KEY = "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";

/**
 * Models that the provider has RETIRED and that now fail every request.
 *
 * `gemini-2.5-flash` returns a hard HTTP 404 ("no longer available to new
 * users") on every call. It was both the shipped default AND already persisted
 * in existing users' saved settings, so it burned a slot in the failover chain
 * on literally every request — a guaranteed-dead provider being retried forever.
 * A default change alone would NOT have helped anyone who had already used the
 * app, because stored settings win; hence the migration in loadProviderSettings.
 */
const LIVE_GEMINI_MODEL = "gemini-2.0-flash";
const RETIRED_MODELS: Record<string, string> = {
  "gemini-2.5-flash": LIVE_GEMINI_MODEL,
  "gemini-1.5-flash": LIVE_GEMINI_MODEL,
  "gemini-1.5-pro": LIVE_GEMINI_MODEL,
};

const DEFAULTS: ProviderSettings = {
  selection: "auto",
  vault: {
    openaiKey: "",
    openaiModel: "gpt-4o",
    anthropicKey: "",
    anthropicModel: "claude-sonnet-4-20250514",
    geminiKey: SEED_GEMINI_KEY,
    geminiModel: LIVE_GEMINI_MODEL,
    nvidiaKey: SEED_NVIDIA_KEY,
    nvidiaModel: "moonshotai/kimi-k2-instruct",
    openrouterKey: SEED_OPENROUTER_KEY,
    openrouterModel: "openrouter/free",
    groqKey: SEED_GROQ_KEY,
    groqModel: "llama-3.3-70b-versatile",
    mistralKey: SEED_MISTRAL_KEY,
    mistralModel: "mistral-large-latest",
    cerebrasKey: SEED_CEREBRAS_KEY,
    cerebrasModel: "llama-3.3-70b",
    cohereKey: SEED_COHERE_KEY,
    cohereModel: "command-a-03-2025",
    elevenlabsKey: "",
    sunoKey: "",
    customName: "",
    customBaseUrl: "",
    customKey: "",
    customModel: "",
  },
  localAi: { baseUrl: "http://localhost:11434", model: "" },
};

export function loadProviderSettings(): ProviderSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const parsed = JSON.parse(raw) as Partial<ProviderSettings>;
    const vault: Vault = { ...DEFAULTS.vault, ...(parsed.vault ?? {}) };
    // Seed migration: fill the owner's keys into vaults saved before seeding,
    // without overwriting anything the user typed themselves.
    if (!vault.groqKey) vault.groqKey = SEED_GROQ_KEY;
    if (!vault.geminiKey) vault.geminiKey = SEED_GEMINI_KEY;
    if (!vault.mistralKey) vault.mistralKey = SEED_MISTRAL_KEY;
    if (!vault.cerebrasKey) vault.cerebrasKey = SEED_CEREBRAS_KEY;
    if (!vault.cohereKey) vault.cohereKey = SEED_COHERE_KEY;
    if (!vault.nvidiaKey) vault.nvidiaKey = SEED_NVIDIA_KEY;
    if (!vault.openrouterKey) vault.openrouterKey = SEED_OPENROUTER_KEY;
    // Retired-model migration: a stored dead model would otherwise 404 forever.
    const liveGemini = RETIRED_MODELS[vault.geminiModel];
    if (liveGemini) vault.geminiModel = liveGemini;
    return {
      selection: parsed.selection ?? "auto",
      vault,
      localAi: { ...DEFAULTS.localAi, ...(parsed.localAi ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export function saveProviderSettings(settings: ProviderSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export interface ChatEndpoint {
  provider: ProviderId;
  label: string;
  url: string;
  headers: Record<string, string>;
  model: string;
}

const TOOLKIT_URL: string =
  (import.meta.env.EXPO_PUBLIC_TOOLKIT_URL as string | undefined) ?? "https://toolkit.rork.com";

/**
 * Delegated-auth marker for the Rork toolkit proxy. In the browser the Rork
 * runtime replaces this bearer value with a real short-lived token before the
 * request leaves the page — the value itself is a non-secret placeholder.
 * Sending it explicitly (instead of omitting Authorization) removes the
 * "Missing or invalid Authorization header" failure mode on the free provider.
 */
const TOOLKIT_AUTH: string =
  (import.meta.env.EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY as string | undefined) ?? "rork_web_delegated_auth";

const FREE_ENDPOINT: ChatEndpoint = {
  provider: "free",
  label: "Rork Cloud AI (Claude Sonnet — uses Rork credits)",
  url: `${TOOLKIT_URL}/v2/vercel/v1/chat/completions`,
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOOLKIT_AUTH}` },
  model: "anthropic/claude-sonnet-5",
};

function endpointFor(id: ProviderId, s: ProviderSettings): ChatEndpoint | null {
  switch (id) {
    case "free":
      return FREE_ENDPOINT;
    case "openai":
      if (!s.vault.openaiKey) return null;
      return {
        provider: "openai",
        label: `OpenAI (${s.vault.openaiModel})`,
        url: "https://api.openai.com/v1/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.vault.openaiKey}` },
        model: s.vault.openaiModel || "gpt-4o",
      };
    case "anthropic":
      if (!s.vault.anthropicKey) return null;
      return {
        provider: "anthropic",
        label: `Anthropic (${s.vault.anthropicModel})`,
        url: "https://api.anthropic.com/v1/chat/completions",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${s.vault.anthropicKey}`,
          "anthropic-dangerous-direct-browser-access": "true",
        },
        model: s.vault.anthropicModel || "claude-sonnet-4-20250514",
      };
    case "gemini":
      if (!s.vault.geminiKey) return null;
      return {
        provider: "gemini",
        label: `Google Gemini (${s.vault.geminiModel})`,
        url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.vault.geminiKey}` },
        model: s.vault.geminiModel || "gemini-2.5-flash",
      };
    case "nvidia":
      if (!s.vault.nvidiaKey) return null;
      return {
        provider: "nvidia",
        label: `NVIDIA NIM (${s.vault.nvidiaModel})`,
        url: "https://integrate.api.nvidia.com/v1/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.vault.nvidiaKey}` },
        model: s.vault.nvidiaModel || "moonshotai/kimi-k2-instruct",
      };
    case "openrouter":
      if (!s.vault.openrouterKey) return null;
      return {
        provider: "openrouter",
        label: `OpenRouter (${s.vault.openrouterModel})`,
        url: "https://openrouter.ai/api/v1/chat/completions",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${s.vault.openrouterKey}`,
          "X-Title": "AUN Deep Mind",
        },
        model: s.vault.openrouterModel || "openrouter/free",
      };
    case "groq":
      if (!s.vault.groqKey) return null;
      return {
        provider: "groq",
        label: `Groq (${s.vault.groqModel})`,
        url: "https://api.groq.com/openai/v1/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.vault.groqKey}` },
        model: s.vault.groqModel || "llama-3.3-70b-versatile",
      };
    case "mistral":
      if (!s.vault.mistralKey) return null;
      return {
        provider: "mistral",
        label: `Mistral (${s.vault.mistralModel})`,
        url: "https://api.mistral.ai/v1/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.vault.mistralKey}` },
        model: s.vault.mistralModel || "mistral-large-latest",
      };
    case "cerebras":
      if (!s.vault.cerebrasKey) return null;
      return {
        provider: "cerebras",
        label: `Cerebras (${s.vault.cerebrasModel})`,
        url: "https://api.cerebras.ai/v1/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.vault.cerebrasKey}` },
        model: s.vault.cerebrasModel || "llama-3.3-70b",
      };
    case "cohere":
      if (!s.vault.cohereKey) return null;
      return {
        provider: "cohere",
        label: `Cohere (${s.vault.cohereModel})`,
        url: "https://api.cohere.ai/compatibility/v1/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.vault.cohereKey}` },
        model: s.vault.cohereModel || "command-a-03-2025",
      };
    case "custom":
      if (!s.vault.customBaseUrl || !s.vault.customModel) return null;
      return {
        provider: "custom",
        label: s.vault.customName || "Custom provider",
        url: `${s.vault.customBaseUrl.replace(/\/+$/, "")}/chat/completions`,
        headers: {
          "Content-Type": "application/json",
          ...(s.vault.customKey ? { Authorization: `Bearer ${s.vault.customKey}` } : {}),
        },
        model: s.vault.customModel,
      };
    case "local":
      if (!s.localAi.model) return null;
      return {
        provider: "local",
        label: `Local AI (${s.localAi.model})`,
        url: `${s.localAi.baseUrl.replace(/\/+$/, "")}/v1/chat/completions`,
        headers: { "Content-Type": "application/json" },
        model: s.localAi.model,
      };
  }
}

/**
 * Resolves the endpoint the next build should use.
 * Auto mode: free cloud while online → local AI when offline (if configured).
 * An explicit selection that is missing its key falls back to free cloud.
 */
/** Resolves an endpoint for a specific provider selection (used by personal agents & team roles). */
export function endpointForSelection(selection: ProviderSelection): ChatEndpoint {
  const s = loadProviderSettings();
  if (selection === "auto") return resolveChatEndpoint();
  return endpointFor(selection, s) ?? FREE_ENDPOINT;
}

/** Providers that bill the user's own key per request. Gemini AI Studio keys have a free tier, so it is not flagged. */
const PAID_PROVIDERS: ReadonlySet<ProviderId> = new Set<ProviderId>(["openai", "anthropic"]);

export function isPaidProvider(id: ProviderId): boolean {
  return PAID_PROVIDERS.has(id);
}

const PAID_CONSENT_KEY = "aun.paidConsent.v1";

function loadConsents(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(PAID_CONSENT_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

/**
 * Opt-in gate for paid keys: asks once per provider before any request spends
 * the user's money. "OK" remembers the choice; "Cancel" blocks this build.
 * Returns true when the build may proceed.
 */
export function ensurePaidConsent(endpoint: ChatEndpoint): boolean {
  if (!isPaidProvider(endpoint.provider)) return true;
  const consents = loadConsents();
  if (consents[endpoint.provider]) return true;
  const ok = window.confirm(
    `⚠️ This build will use your PAID ${endpoint.label} key — it costs real money on your account.\n\nOK = continue and remember my choice for this provider.\nCancel = stop (switch to a free provider in Settings).`,
  );
  if (ok) {
    try {
      localStorage.setItem(PAID_CONSENT_KEY, JSON.stringify({ ...consents, [endpoint.provider]: true }));
    } catch {
      // storage unavailable — the user will simply be asked again next time
    }
  }
  return ok;
}

/** Clears remembered paid-key consents (Settings → ask me again). */
export function resetPaidConsent(): void {
  try {
    localStorage.removeItem(PAID_CONSENT_KEY);
  } catch {
    // ignore
  }
}

/**
 * Zero-cost providers (user's own free API keys) in preferred order — fastest
 * first. These never spend Rork credits, unlike the Rork Cloud backstop.
 */
const FREE_KEY_ORDER: readonly ProviderId[] = [
  "groq",
  "cerebras",
  "gemini",
  "mistral",
  "nvidia",
  "openrouter",
  "cohere",
  "custom",
];

/** First configured AND currently-usable free-key endpoint, or null when none is set up. */
function firstFreeKeyEndpoint(s: ProviderSettings): ChatEndpoint | null {
  for (const id of FREE_KEY_ORDER) {
    if (providerDisabledReason(id, s) !== null) continue;
    const ep = endpointFor(id, s);
    if (ep) return ep;
  }
  return null;
}

export function resolveChatEndpoint(): ChatEndpoint {
  const s = loadProviderSettings();
  if (s.selection === "auto") {
    // Only a REAL offline signal (onLine === false) switches to local AI.
    // `!navigator.onLine` also fired when onLine was undefined (non-browser
    // contexts), which wrongly promoted Rork Cloud to the front of the chain.
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return endpointFor("local", s) ?? FREE_ENDPOINT;
    }
    // Credit protection: prefer the user's own free-key providers; Rork Cloud
    // (which bills Rork credits) is only used when no free key is configured.
    return firstFreeKeyEndpoint(s) ?? FREE_ENDPOINT;
  }
  return endpointFor(s.selection, s) ?? FREE_ENDPOINT;
}

/** True when this provider may be used without a new consent popup (free, or paid already approved). */
export function hasPaidConsent(id: ProviderId): boolean {
  if (!isPaidProvider(id)) return true;
  return Boolean(loadConsents()[id]);
}

/* ------------------------------------------------------------------ */
/* Provider health gates (confirmed-failure routing patch)             */
/* ------------------------------------------------------------------ */

/**
 * Requests larger than this are routed AWAY from Groq — its free tier rejects
 * big payloads with HTTP 413 (confirmed in production). ~18k chars ≈ 4.5k
 * tokens of request context, safely inside the free-tier per-request limit.
 */
export const GROQ_MAX_REQUEST_CHARS = 18_000;

/**
 * Cerebras models CONFIRMED to return HTTP 404 with the current key. Cerebras
 * stays disabled in the automatic chain until the user configures a different
 * model in Settings (explicitly choosing Cerebras as the provider still works,
 * so a fixed model can be tested).
 */
const CEREBRAS_BROKEN_MODELS: ReadonlySet<string> = new Set(["llama-3.3-70b"]);

/**
 * Providers whose API sends NO `access-control-allow-origin` header, so a browser
 * REFUSES the request before it ever leaves the page. This is not an outage and
 * not a bad key — retrying can never succeed from a web app, it always surfaces as
 * "Failed to fetch" / "never got a response".
 *
 * Verified by preflight probe (2026-09-12): OPTIONS with an Origin header returns
 * HTTP 200 and zero `access-control-allow-origin` for NVIDIA NIM, while groq,
 * cerebras, gemini, mistral, openrouter and cohere all return one.
 *
 * NVIDIA ships with a seeded key, so without this gate it sat near the front of
 * every user's failover chain and burned two guaranteed-failing attempts per build.
 */
const BROWSER_BLOCKED_PROVIDERS: ReadonlySet<ProviderId> = new Set<ProviderId>(["nvidia"]);

/** True when the browser can never reach this provider directly (missing CORS). */
export function isBrowserBlockedProvider(id: ProviderId): boolean {
  return BROWSER_BLOCKED_PROVIDERS.has(id);
}

const COOLDOWN_KEY = "aun.providerCooldown.v1";

/** In-memory mirror so cooldowns work even when localStorage is unavailable. */
let cooldownMemory: Record<string, { until: number; reason: string }> = {};

function loadCooldowns(): Record<string, { until: number; reason: string }> {
  try {
    const raw = localStorage.getItem(COOLDOWN_KEY);
    return raw ? (JSON.parse(raw) as Record<string, { until: number; reason: string }>) : { ...cooldownMemory };
  } catch {
    return { ...cooldownMemory };
  }
}

/** Temporarily removes a provider from the automatic chain (e.g. Gemini quota-429). */
export function markProviderCooldown(id: ProviderId, ms: number, reason: string): void {
  const all = loadCooldowns();
  all[id] = { until: Date.now() + ms, reason };
  cooldownMemory = all;
  try {
    localStorage.setItem(COOLDOWN_KEY, JSON.stringify(all));
  } catch {
    // memory mirror already updated
  }
}

/** Active cooldown for a provider, or null when it is usable again. */
export function providerCooldown(id: ProviderId): { until: number; reason: string } | null {
  const entry = loadCooldowns()[id];
  return entry && entry.until > Date.now() ? entry : null;
}

/** Clears all cooldowns (Settings / tests). */
export function clearProviderCooldowns(): void {
  cooldownMemory = {};
  try {
    localStorage.removeItem(COOLDOWN_KEY);
  } catch {
    // ignore
  }
}

/* ------------------------------------------------------------------ */
/* Dead-model quarantine (learned, not hardcoded)                      */
/* ------------------------------------------------------------------ */

const DEAD_KEY = "aun.providerDead.v1";

/** In-memory mirror so the quarantine works even when localStorage is unavailable. */
let deadMemory: Record<string, { model: string; reason: string; at: number }> = {};

function loadDead(): Record<string, { model: string; reason: string; at: number }> {
  try {
    const raw = localStorage.getItem(DEAD_KEY);
    return raw ? (JSON.parse(raw) as Record<string, { model: string; reason: string; at: number }>) : { ...deadMemory };
  } catch {
    return { ...deadMemory };
  }
}

/**
 * Records that a provider's CONFIGURED MODEL does not exist on this account
 * (confirmed HTTP 404). Unlike a cooldown this never expires on a timer,
 * because waiting cannot bring a deleted model back — but it is keyed BY MODEL,
 * so changing the model in Settings automatically un-quarantines the provider.
 *
 * This is what stops a retired model (e.g. `gemini-2.5-flash`) from burning a
 * failed network attempt at the head of the chain on every single request.
 */
export function markProviderDeadModel(id: ProviderId, model: string, reason: string): void {
  if (!model) return;
  const all = loadDead();
  all[id] = { model, reason, at: Date.now() };
  deadMemory = all;
  try {
    localStorage.setItem(DEAD_KEY, JSON.stringify(all));
  } catch {
    // memory mirror already updated
  }
}

/** The quarantined model record for a provider, or null when nothing is quarantined. */
export function providerDeadModel(id: ProviderId): { model: string; reason: string; at: number } | null {
  return loadDead()[id] ?? null;
}

/** Clears the dead-model quarantine (Settings / tests). */
export function clearProviderDeadModels(): void {
  deadMemory = {};
  try {
    localStorage.removeItem(DEAD_KEY);
  } catch {
    // ignore
  }
}

/**
 * Why a provider must be skipped in the AUTOMATIC chain right now — null when
 * usable. Pure routing rule (regression-tested):
 *  - Cerebras: disabled while its configured model is a confirmed HTTP-404 model
 *  - any provider: skipped while its CURRENT model is quarantined as dead (404)
 *  - any provider: skipped while a quota cooldown is active (e.g. Gemini 429)
 *  - Groq: skipped for requests exceeding its free-tier size limit (HTTP 413)
 */
export function providerDisabledReason(
  id: ProviderId,
  s: ProviderSettings,
  requestChars?: number,
): string | null {
  if (BROWSER_BLOCKED_PROVIDERS.has(id)) {
    return "unreachable from a browser — this API sends no CORS header, so the request is blocked before it is sent; use it through your personal server relay instead";
  }
  if (id === "cerebras" && CEREBRAS_BROKEN_MODELS.has(s.vault.cerebrasModel || "llama-3.3-70b")) {
    return "disabled — configured model returns HTTP 404 on this account; set a valid Cerebras model in Settings to re-enable";
  }
  // Learned quarantine: this exact model already answered HTTP 404. Only skip
  // while the model is STILL the configured one — picking a different model in
  // Settings re-enables the provider with no manual reset.
  const dead = providerDeadModel(id);
  if (dead && dead.model && dead.model === endpointFor(id, s)?.model) {
    return `disabled — model "${dead.model}" returned HTTP 404 on this account (${dead.reason}); choose a different model in Settings to re-enable`;
  }
  const cd = providerCooldown(id);
  if (cd) return `cooling down until ${new Date(cd.until).toLocaleTimeString()} — ${cd.reason}`;
  if (id === "groq" && requestChars !== undefined && requestChars > GROQ_MAX_REQUEST_CHARS) {
    return `skipped for this request — ~${Math.round(requestChars / 1000)}k chars exceeds Groq's free-tier request limit (would fail with HTTP 413)`;
  }
  return null;
}

/**
 * Ordered failover chain for builds: the user's chosen endpoint first, then every
 * OTHER configured free-key provider (fast ones first), then consented paid keys,
 * and Rork Cloud (bills Rork credits) strictly LAST as the backstop — credits are
 * only spent when everything zero-cost has failed. Paid providers join the chain
 * ONLY if the user already consented — fallback never spends money without prior
 * approval. Local AI is excluded from automatic fallback (different capabilities);
 * it is only used when explicitly chosen.
 */
export function fallbackChain(opts?: { requestChars?: number }): ChatEndpoint[] {
  const s = loadProviderSettings();
  const primary = resolveChatEndpoint();
  const order: ProviderId[] = [...FREE_KEY_ORDER, "openai", "anthropic", "free"];
  let chain: ChatEndpoint[] = [primary];
  for (const id of order) {
    if (id === primary.provider) continue;
    if (!hasPaidConsent(id)) continue;
    const ep = endpointFor(id, s);
    if (ep) chain.push(ep);
  }
  // Health gates (confirmed failures): drop providers that are disabled, in a
  // quota cooldown, or too small for THIS request. The user's EXPLICIT single
  // selection is respected; the Rork Cloud backstop is never dropped.
  chain = chain.filter(
    (ep) =>
      ep.provider === "free" ||
      (s.selection !== "auto" && ep.provider === s.selection) ||
      providerDisabledReason(ep.provider, s, opts?.requestChars) === null,
  );
  // Large build requests go to Mistral FIRST — the confirmed-working provider
  // with the largest usable free-tier context in the chain.
  if (opts?.requestChars !== undefined && opts.requestChars > GROQ_MAX_REQUEST_CHARS) {
    const mi = chain.findIndex((ep) => ep.provider === "mistral");
    if (mi > 0) {
      const [mistral] = chain.splice(mi, 1);
      chain.unshift(mistral);
    }
  }
  return chain.length > 0 ? chain : [FREE_ENDPOINT];
}

/** Providers currently usable (key/config present), for the Settings picker. */
export function availableProviders(
  s: ProviderSettings,
): { id: ProviderSelection; label: string; ready: boolean; paid: boolean }[] {
  return [
    { id: "auto", label: "Auto — your free keys first, Rork Cloud only as backstop", ready: true, paid: false },
    { id: "free", label: "Rork Cloud AI (Claude Sonnet — uses Rork credits)", ready: true, paid: false },
    { id: "openai", label: "OpenAI", ready: Boolean(s.vault.openaiKey), paid: true },
    { id: "anthropic", label: "Anthropic (Claude)", ready: Boolean(s.vault.anthropicKey), paid: true },
    { id: "gemini", label: "Google Gemini (free API key)", ready: Boolean(s.vault.geminiKey), paid: false },
    { id: "nvidia", label: "NVIDIA NIM (free API key)", ready: Boolean(s.vault.nvidiaKey), paid: false },
    { id: "openrouter", label: "OpenRouter (free Alpha models)", ready: Boolean(s.vault.openrouterKey), paid: false },
    { id: "groq", label: "Groq (free API key — very fast)", ready: Boolean(s.vault.groqKey), paid: false },
    { id: "mistral", label: "Mistral (free tier API key)", ready: Boolean(s.vault.mistralKey), paid: false },
    { id: "cerebras", label: "Cerebras (free API key — very fast)", ready: Boolean(s.vault.cerebrasKey), paid: false },
    { id: "cohere", label: "Cohere (free trial API key)", ready: Boolean(s.vault.cohereKey), paid: false },
    { id: "custom", label: s.vault.customName || "Custom provider", ready: Boolean(s.vault.customBaseUrl && s.vault.customModel), paid: false },
    { id: "local", label: "Local AI (Ollama / LM Studio)", ready: Boolean(s.localAi.model), paid: false },
  ];
}

export interface LocalAiTestResult {
  ok: boolean;
  models: string[];
  error?: string;
}

/**
 * Pings the local AI server and lists its models.
 * Tries the OpenAI-compatible /v1/models first, then Ollama's native /api/tags,
 * and returns a precise diagnosis (not running vs CORS blocked vs HTTPS mixed content).
 */
export async function testLocalAi(baseUrl: string): Promise<LocalAiTestResult> {
  const base = baseUrl.replace(/\/+$/, "");

  if (window.location.protocol === "https:" && base.startsWith("http://") && !/localhost|127\.0\.0\.1/.test(base)) {
    return {
      ok: false,
      models: [],
      error: "This page is HTTPS but the server URL is plain HTTP on a non-localhost address — the browser blocks that (mixed content). Use localhost/127.0.0.1.",
    };
  }

  try {
    const res = await fetch(`${base}/v1/models`, { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const data = (await res.json()) as { data?: { id: string }[] };
      return { ok: true, models: (data.data ?? []).map((m) => m.id) };
    }
    // Server is reachable but /v1/models failed — try Ollama's native API.
    const tags = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (tags?.ok) {
      const data = (await tags.json()) as { models?: { name: string }[] };
      return { ok: true, models: (data.models ?? []).map((m) => m.name) };
    }
    return { ok: false, models: [], error: `Server answered ${res.status} — wrong port? (Ollama: 11434, LM Studio: 1234)` };
  } catch (err) {
    const message = (err as Error).message ?? "connection failed";
    if (message.includes("timed out") || (err as Error).name === "TimeoutError") {
      return { ok: false, models: [], error: "Timed out after 5s — the server is not answering on this address/port." };
    }
    if (!message.includes("Failed to fetch")) return { ok: false, models: [], error: message };
    // "Failed to fetch" = either not running or CORS. no-cors probe distinguishes them:
    // it succeeds when something is listening (CORS problem) and throws when nothing is.
    const listening = await fetch(`${base}/`, { mode: "no-cors", signal: AbortSignal.timeout(3000) })
      .then(() => true)
      .catch(() => false);
    return {
      ok: false,
      models: [],
      error: listening
        ? "Server is running but blocks the browser (CORS). Ollama: restart with OLLAMA_ORIGINS=* — e.g. `OLLAMA_ORIGINS=* ollama serve` (Windows: `set OLLAMA_ORIGINS=*` first). LM Studio: enable CORS in Server settings."
        : "Nothing is running on this address — start the server first (`ollama serve` or LM Studio → Start Server) and check the port.",
    };
  }
}

/** Free-key provider metadata for Settings cards: signup URL + suggested models. */
export const FREE_KEY_PROVIDERS: {
  id: "groq" | "mistral" | "cerebras" | "cohere";
  name: string;
  keyUrl: string;
  keyField: "groqKey" | "mistralKey" | "cerebrasKey" | "cohereKey";
  modelField: "groqModel" | "mistralModel" | "cerebrasModel" | "cohereModel";
  placeholder: string;
  models: string[];
  note: string;
}[] = [
  {
    id: "groq",
    name: "Groq",
    keyUrl: "https://console.groq.com/keys",
    keyField: "groqKey",
    modelField: "groqModel",
    placeholder: "gsk_…",
    models: ["llama-3.3-70b-versatile", "moonshotai/kimi-k2-instruct", "qwen/qwen3-32b", "llama-3.1-8b-instant"],
    note: "Fastest inference anywhere — free key, generous daily limits.",
  },
  {
    id: "mistral",
    name: "Mistral",
    keyUrl: "https://console.mistral.ai/api-keys",
    keyField: "mistralKey",
    modelField: "mistralModel",
    placeholder: "API key",
    models: ["mistral-large-latest", "codestral-latest", "mistral-small-latest", "devstral-medium-latest"],
    note: "Free tier (choose the free 'Experiment' plan) — codestral is great at code.",
  },
  {
    id: "cerebras",
    name: "Cerebras",
    keyUrl: "https://cloud.cerebras.ai",
    keyField: "cerebrasKey",
    modelField: "cerebrasModel",
    placeholder: "csk-…",
    models: ["llama-3.3-70b", "qwen-3-32b", "llama3.1-8b"],
    note: "World's fastest chips — free key with daily token allowance.",
  },
  {
    id: "cohere",
    name: "Cohere",
    keyUrl: "https://dashboard.cohere.com/api-keys",
    keyField: "cohereKey",
    modelField: "cohereModel",
    placeholder: "API key",
    models: ["command-a-03-2025", "command-r-plus", "command-r"],
    note: "Free trial key (rate-limited) — solid general models.",
  },
];

/** Extra system-prompt block telling the builder which service keys generated apps may use. */
export function vaultPromptBlock(): string {
  const s = loadProviderSettings();
  const services: string[] = [];
  if (s.vault.elevenlabsKey) services.push(`- ElevenLabs (text-to-speech): API key "${s.vault.elevenlabsKey}"`);
  if (s.vault.sunoKey) services.push(`- Suno (music generation): API key "${s.vault.sunoKey}"`);
  if (s.vault.openaiKey) services.push(`- OpenAI: API key "${s.vault.openaiKey}"`);
  if (services.length === 0) return "";
  return `The user has stored these personal API keys. ONLY if the requested app genuinely needs that service, you may inline the key into the generated app code (the app runs privately on the user's own device):\n${services.join("\n")}`;
}
