/**
 * Efficiency plugins (Phase 15) — Claude Code-style built-in tools:
 * context compressor, token/usage meter, smart context picker.
 * Settings + usage stats live in localStorage.
 */

const SETTINGS_KEY = "aun.plugins.v1";
const USAGE_KEY = "aun.usage.v1";
const MAX_USAGE_RECORDS = 300;

export interface PluginSettings {
  /** Auto-summarize old conversation turns instead of dropping them */
  contextCompressor: boolean;
  /** Record tokens in/out per build and show stats */
  tokenMeter: boolean;
  /** Send only files relevant to the request instead of the whole project */
  smartContext: boolean;
}

const DEFAULT_SETTINGS: PluginSettings = {
  contextCompressor: true,
  tokenMeter: true,
  smartContext: true,
};

export function loadPluginSettings(): PluginSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<PluginSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function savePluginSettings(settings: PluginSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error("[plugins] persist failed", err);
  }
}

export interface UsageRecord {
  ts: number;
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  /** Files actually sent vs total project files (smart context effect) */
  filesSent: number;
  filesTotal: number;
}

/** Rough token estimate: ~4 characters per token (good enough for a meter). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function loadUsage(): UsageRecord[] {
  try {
    const raw = localStorage.getItem(USAGE_KEY);
    return raw ? (JSON.parse(raw) as UsageRecord[]) : [];
  } catch {
    return [];
  }
}

export function recordUsage(record: UsageRecord): void {
  try {
    const all = [...loadUsage(), record].slice(-MAX_USAGE_RECORDS);
    localStorage.setItem(USAGE_KEY, JSON.stringify(all));
  } catch (err) {
    console.error("[plugins] usage persist failed", err);
  }
}

export function clearUsage(): void {
  try {
    localStorage.removeItem(USAGE_KEY);
  } catch {
    // ignore
  }
}

export interface UsageTotals {
  builds: number;
  tokensIn: number;
  tokensOut: number;
  /** Rough $ estimate for paid providers only (openai/anthropic/nvidia at generic rates) */
  estCostUsd: number;
  /** Tokens saved by smart context (estimated from files omitted) */
  filesTrimmedBuilds: number;
  /** Builds that used a paid key (openai/anthropic) vs free providers */
  paidBuilds: number;
  freeBuilds: number;
}

/** Aggregate stats across all recorded builds. */
export function usageTotals(records: UsageRecord[]): UsageTotals {
  let tokensIn = 0;
  let tokensOut = 0;
  let estCostUsd = 0;
  let filesTrimmedBuilds = 0;
  let paidBuilds = 0;
  for (const r of records) {
    tokensIn += r.tokensIn;
    tokensOut += r.tokensOut;
    if (r.provider === "openai" || r.provider === "anthropic") {
      paidBuilds++;
      // Generic rough rate: $3/M input, $15/M output.
      estCostUsd += (r.tokensIn / 1_000_000) * 3 + (r.tokensOut / 1_000_000) * 15;
    }
    if (r.filesSent < r.filesTotal) filesTrimmedBuilds++;
  }
  return {
    builds: records.length,
    tokensIn,
    tokensOut,
    estCostUsd,
    filesTrimmedBuilds,
    paidBuilds,
    freeBuilds: records.length - paidBuilds,
  };
}

export interface ModelUsage {
  provider: string;
  model: string;
  builds: number;
  tokensIn: number;
  tokensOut: number;
  estCostUsd: number;
}

/** CodeBurn-style breakdown: usage grouped per provider+model, biggest first. */
export function usageByModel(records: UsageRecord[]): ModelUsage[] {
  const map = new Map<string, ModelUsage>();
  for (const r of records) {
    const key = `${r.provider}·${r.model}`;
    const entry = map.get(key) ?? { provider: r.provider, model: r.model, builds: 0, tokensIn: 0, tokensOut: 0, estCostUsd: 0 };
    entry.builds++;
    entry.tokensIn += r.tokensIn;
    entry.tokensOut += r.tokensOut;
    if (r.provider === "openai" || r.provider === "anthropic") {
      entry.estCostUsd += (r.tokensIn / 1_000_000) * 3 + (r.tokensOut / 1_000_000) * 15;
    }
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => b.tokensIn + b.tokensOut - (a.tokensIn + a.tokensOut));
}
