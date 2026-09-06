/**
 * Brain Config (Phase 6) — AUN's live-tunable behavior knobs.
 *
 * Two-track honesty rule: this module holds ONLY values that are REALLY wired
 * into the running engines (debugger gate, memory retrieval depth, queue
 * recovery re-check pacing, observer thresholds). Promoting a candidate config
 * here genuinely changes live behavior — no pretending.
 *
 * Stable is protected by IMMUTABLE snapshots: every promotion first snapshots
 * the current stable config. Snapshots are never modified, merged, compacted
 * or auto-deleted — only restore / compare / label / duplicate are allowed.
 */

export interface BrainConfig {
  /** Debugger: below this confidence it never patches (selfDebug gate). */
  debugConfidenceThreshold: number;
  /** Debugger: hard stop on automatic debug rounds per session. */
  debugMaxRounds: number;
  /** Memory retrieval: max entries injected into a build prompt. */
  memoryMaxEntries: number;
  /** Memory retrieval: max characters injected into a build prompt. */
  memoryMaxChars: number;
  /** Queue recovery: ms between server re-checks for unreachable verdicts. */
  queueRecheckMs: number;
  /** Observer: a build/chat slower than this is recorded as slow-response. */
  slowResponseMs: number;
}

/** Matches the constants the engines shipped with — zero behavior change until a promotion. */
export const DEFAULT_BRAIN_CONFIG: BrainConfig = {
  debugConfidenceThreshold: 0.55,
  debugMaxRounds: 3,
  memoryMaxEntries: 14,
  memoryMaxChars: 1800,
  queueRecheckMs: 5000,
  slowResponseMs: 120_000,
};

/** Hard safety bounds — a candidate outside these is rejected, never clamped silently. */
export const BRAIN_BOUNDS: Record<keyof BrainConfig, { min: number; max: number }> = {
  debugConfidenceThreshold: { min: 0.3, max: 0.9 },
  debugMaxRounds: { min: 1, max: 5 },
  memoryMaxEntries: { min: 4, max: 30 },
  memoryMaxChars: { min: 600, max: 6000 },
  queueRecheckMs: { min: 2000, max: 30_000 },
  slowResponseMs: { min: 30_000, max: 600_000 },
};

export const BRAIN_KEY_LABELS: Record<keyof BrainConfig, string> = {
  debugConfidenceThreshold: "Debugger confidence gate",
  debugMaxRounds: "Max auto-debug rounds",
  memoryMaxEntries: "Memory entries per prompt",
  memoryMaxChars: "Memory chars per prompt",
  queueRecheckMs: "Queue recovery re-check (ms)",
  slowResponseMs: "Slow-response threshold (ms)",
};

export interface BrainState {
  /** Monotonic stable version — bumped on every promotion/restore. */
  version: number;
  config: BrainConfig;
  updatedAt: number;
}

export interface StableSnapshot {
  id: string;
  /** Stable version this snapshot captured. */
  version: number;
  label: string;
  config: BrainConfig;
  createdAt: number;
  /** True when created by `duplicateSnapshot`. */
  duplicateOf?: string;
}

/* ------------------------------------------------------------------ */
/* Validation                                                           */
/* ------------------------------------------------------------------ */

export const BRAIN_KEYS = Object.keys(DEFAULT_BRAIN_CONFIG) as (keyof BrainConfig)[];

/** Returns human-readable errors; empty array = patch is safe to apply. */
export function validateConfigPatch(patch: Partial<BrainConfig>): string[] {
  const errors: string[] = [];
  for (const [k, v] of Object.entries(patch)) {
    const key = k as keyof BrainConfig;
    if (!BRAIN_KEYS.includes(key)) {
      errors.push(`unknown key "${k}"`);
      continue;
    }
    if (typeof v !== "number" || !Number.isFinite(v)) {
      errors.push(`${k} must be a finite number`);
      continue;
    }
    const b = BRAIN_BOUNDS[key];
    if (v < b.min || v > b.max) errors.push(`${k}=${v} outside safe bounds [${b.min}..${b.max}]`);
  }
  return errors;
}

export function applyConfigPatch(base: BrainConfig, patch: Partial<BrainConfig>): BrainConfig {
  const next = { ...base };
  for (const key of BRAIN_KEYS) {
    const v = patch[key];
    if (typeof v === "number" && Number.isFinite(v)) next[key] = v;
  }
  return next;
}

/** Key-by-key diff between two configs (for compare + approval reports). */
export function diffConfigs(a: BrainConfig, b: BrainConfig): { key: keyof BrainConfig; from: number; to: number }[] {
  return BRAIN_KEYS.filter((k) => a[k] !== b[k]).map((k) => ({ key: k, from: a[k], to: b[k] }));
}

/* ------------------------------------------------------------------ */
/* Storage (localStorage + in-memory fallback, app-wide — not per project) */
/* ------------------------------------------------------------------ */

const STATE_KEY = "aun.brain.v1";
const SNAPSHOTS_KEY = "aun.brain.snapshots.v1";
const memFallback = new Map<string, string>();

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memFallback.get(key) ?? null;
  } catch {
    return memFallback.get(key) ?? null;
  }
}

function writeRaw(key: string, value: string): void {
  memFallback.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // quota overflow must never crash — fallback keeps this session alive
  }
}

function sanitizeConfig(raw: unknown): BrainConfig {
  const cfg = { ...DEFAULT_BRAIN_CONFIG };
  if (raw && typeof raw === "object") {
    for (const key of BRAIN_KEYS) {
      const v = (raw as Record<string, unknown>)[key];
      if (typeof v === "number" && Number.isFinite(v) && v >= BRAIN_BOUNDS[key].min && v <= BRAIN_BOUNDS[key].max) {
        cfg[key] = v;
      }
    }
  }
  return cfg;
}

export function loadBrainState(): BrainState {
  const raw = readRaw(STATE_KEY);
  if (!raw) return { version: 1, config: { ...DEFAULT_BRAIN_CONFIG }, updatedAt: 0 };
  try {
    const parsed = JSON.parse(raw) as Partial<BrainState>;
    return {
      version: typeof parsed.version === "number" && parsed.version >= 1 ? Math.floor(parsed.version) : 1,
      config: sanitizeConfig(parsed.config),
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
    };
  } catch {
    return { version: 1, config: { ...DEFAULT_BRAIN_CONFIG }, updatedAt: 0 };
  }
}

function saveBrainState(state: BrainState): void {
  writeRaw(STATE_KEY, JSON.stringify(state));
}

/** The live config every engine reads. Always safe (sanitized + bounded). */
export function activeBrainConfig(): BrainConfig {
  return loadBrainState().config;
}

export function loadSnapshots(): StableSnapshot[] {
  const raw = readRaw(SNAPSHOTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s): s is StableSnapshot => Boolean(s && typeof s === "object" && typeof (s as StableSnapshot).id === "string"))
      .map((s) => ({ ...s, config: sanitizeConfig(s.config) }));
  } catch {
    return [];
  }
}

function saveSnapshots(list: StableSnapshot[]): void {
  writeRaw(SNAPSHOTS_KEY, JSON.stringify(list));
}

let idCounter = 0;
function makeId(): string {
  idCounter += 1;
  return `snap_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/* ------------------------------------------------------------------ */
/* Promotion / rollback — the ONLY paths that change stable             */
/* ------------------------------------------------------------------ */

/**
 * Promotes a candidate config to stable. ALWAYS snapshots the current stable
 * first (immutable). Rejects invalid patches — never clamps silently.
 * Returns the new state, or the list of validation errors.
 */
export function promoteConfig(patch: Partial<BrainConfig>, label: string): { ok: true; state: BrainState; snapshot: StableSnapshot } | { ok: false; errors: string[] } {
  const errors = validateConfigPatch(patch);
  if (errors.length > 0) return { ok: false, errors };
  const current = loadBrainState();
  const snapshot: StableSnapshot = {
    id: makeId(),
    version: current.version,
    label: label || `Stable v${current.version}`,
    config: { ...current.config },
    createdAt: Date.now(),
  };
  saveSnapshots([...loadSnapshots(), snapshot]);
  const state: BrainState = {
    version: current.version + 1,
    config: applyConfigPatch(current.config, patch),
    updatedAt: Date.now(),
  };
  saveBrainState(state);
  return { ok: true, state, snapshot };
}

/**
 * Restores a snapshot as the NEW stable (forward-rolling restore: the current
 * stable is itself snapshotted first, so nothing is ever lost).
 */
export function restoreSnapshot(snapshotId: string): { ok: true; state: BrainState } | { ok: false; error: string } {
  const snap = loadSnapshots().find((s) => s.id === snapshotId);
  if (!snap) return { ok: false, error: "snapshot not found" };
  const current = loadBrainState();
  const preRestore: StableSnapshot = {
    id: makeId(),
    version: current.version,
    label: `Before restore of "${snap.label}"`,
    config: { ...current.config },
    createdAt: Date.now(),
  };
  saveSnapshots([...loadSnapshots(), preRestore]);
  const state: BrainState = { version: current.version + 1, config: { ...snap.config }, updatedAt: Date.now() };
  saveBrainState(state);
  return { ok: true, state };
}

/** Allowed snapshot operation #3: label (rename) — config content stays immutable. */
export function labelSnapshot(snapshotId: string, label: string): boolean {
  const list = loadSnapshots();
  const idx = list.findIndex((s) => s.id === snapshotId);
  if (idx < 0 || !label.trim()) return false;
  list[idx] = { ...list[idx], label: label.trim().slice(0, 80) };
  saveSnapshots(list);
  return true;
}

/**
 * Companion v4 sync adoption — replaces local brain state + snapshots with a
 * NEWER synced copy (same sanitizing rules as loading). Snapshots stay
 * immutable: adoption only ever replaces the whole list with a newer one.
 */
export function adoptBrainState(state: BrainState, snapshots: StableSnapshot[]): void {
  saveBrainState({
    version: typeof state.version === "number" && state.version >= 1 ? Math.floor(state.version) : 1,
    config: sanitizeConfig(state.config),
    updatedAt: typeof state.updatedAt === "number" ? state.updatedAt : Date.now(),
  });
  if (Array.isArray(snapshots)) {
    saveSnapshots(snapshots.filter((s) => Boolean(s && typeof s === "object" && typeof s.id === "string")).map((s) => ({ ...s, config: sanitizeConfig(s.config) })));
  }
}

/** Allowed snapshot operation #4: duplicate — a new snapshot with identical config. */
export function duplicateSnapshot(snapshotId: string): StableSnapshot | null {
  const list = loadSnapshots();
  const snap = list.find((s) => s.id === snapshotId);
  if (!snap) return null;
  const copy: StableSnapshot = {
    id: makeId(),
    version: snap.version,
    label: `${snap.label} (copy)`,
    config: { ...snap.config },
    createdAt: Date.now(),
    duplicateOf: snap.id,
  };
  saveSnapshots([...list, copy]);
  return copy;
}
