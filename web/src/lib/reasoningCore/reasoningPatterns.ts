/**
 * AUN1 Section 18 — Long-Term Learning (Reusable Reasoning Patterns).
 * Calibration (Phase 6) only tunes thresholds; this stores actual reusable
 * knowledge — successful, unambiguous outcomes become retrievable patterns
 * that prime (not skip) the full pipeline for structurally similar future
 * requests.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 18.
 */
import type { UnderstandingResult } from "./types";

export interface ReasoningPattern {
  id: string;
  signature: string;
  understandingTemplate: Pick<UnderstandingResult, "requestedDeliverables" | "explicitConstraints" | "likelyProjectAreas">;
  planOutline: unknown;
  criticFindingsAvoided: string[];
  successCount: number;
  lastUsedAt: number;
  createdFromRequestId: string;
}

export interface PatternStore {
  patterns: Record<string, ReasoningPattern>;
  version: number;
}

const PATTERN_STORE_VERSION = 1;

export function createEmptyPatternStore(): PatternStore {
  return { patterns: {}, version: PATTERN_STORE_VERSION };
}

/** Deterministic signature: normalized primaryGoal + sorted likelyProjectAreas, never a fuzzy hash. */
export function buildSignature(understanding: Pick<UnderstandingResult, "primaryGoal" | "likelyProjectAreas">): string {
  const normalizedGoal = understanding.primaryGoal.toLowerCase().trim().replace(/\s+/g, " ");
  const areas = [...understanding.likelyProjectAreas].map((a) => a.toLowerCase()).sort();
  return `${normalizedGoal}::${areas.join(",")}`;
}

export function findPattern(store: PatternStore, signature: string): ReasoningPattern | undefined {
  return store.patterns[signature];
}

/**
 * Only stores a pattern when the request reached verified status with ZERO
 * unresolved critic findings and ZERO user correction — a guess never
 * becomes a pattern. Bumps successCount when the exact same signature
 * succeeds again, rather than overwriting with a fresh id each time.
 */
export function storePatternOnSuccess(
  store: PatternStore,
  params: {
    signature: string;
    understanding: Pick<UnderstandingResult, "requestedDeliverables" | "explicitConstraints" | "likelyProjectAreas">;
    planOutline: unknown;
    criticFindingsAvoided: string[];
    createdFromRequestId: string;
    acceptanceOverall: "accepted" | "partially_accepted" | "rejected";
    unresolvedCriticFindingCount: number;
    userCorrected: boolean;
  },
): PatternStore {
  if (params.acceptanceOverall !== "accepted" || params.unresolvedCriticFindingCount > 0 || params.userCorrected) {
    // Not a genuinely clean success — never stored, per the module's own invariant.
    return store;
  }
  const existing = store.patterns[params.signature];
  const pattern: ReasoningPattern = existing
    ? { ...existing, successCount: existing.successCount + 1, lastUsedAt: Date.now(), planOutline: params.planOutline, criticFindingsAvoided: params.criticFindingsAvoided }
    : {
        id: `pattern_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        signature: params.signature,
        understandingTemplate: params.understanding,
        planOutline: params.planOutline,
        criticFindingsAvoided: params.criticFindingsAvoided,
        successCount: 1,
        lastUsedAt: Date.now(),
        createdFromRequestId: params.createdFromRequestId,
      };
  return { ...store, patterns: { ...store.patterns, [params.signature]: pattern } };
}

/** One-line note for the compact/detailed view when a match primes the pipeline. */
export function summarizePatternMatch(pattern: ReasoningPattern): string {
  return `Reusing a reasoning pattern from ${pattern.successCount} prior successful, unambiguous run(s) of a similar request as a starting draft — full checklist/confidence/critic review still runs.`;
}

/*
 * Production wiring (Section 18 closure pass): a persisted, per-project pattern
 * store — same localStorage pattern as goalManager.ts — so a stored pattern
 * survives across requests/sessions/restarts and can actually prime a LATER
 * request's plan, not just live in-memory for one call.
 */
const PATTERN_STORE_KEY_PREFIX = "aun.patternStore.v1.";

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, value);
  } catch {
    // cache only — safe to skip on storage failure
  }
}

export function loadPatternStore(projectId: string): PatternStore {
  const raw = storageGet(PATTERN_STORE_KEY_PREFIX + projectId);
  if (!raw) return createEmptyPatternStore();
  try {
    return JSON.parse(raw) as PatternStore;
  } catch {
    return createEmptyPatternStore();
  }
}

export function savePatternStore(projectId: string, store: PatternStore): void {
  storageSet(PATTERN_STORE_KEY_PREFIX + projectId, JSON.stringify(store));
}
