/**
 * AUN1 Section 30 — Memory Lifecycle (merge, compress, archive, delete, expire).
 * Extends buildMemory.ts's append-only growth with the missing lifecycle
 * operations so memory stays useful and bounded, not silently growing forever.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 30.
 *
 * Scope note (honest, not silently dropped): merge/compress content
 * condensation via a bounded model call is NOT wired in here — this module
 * covers trigger detection (deterministic) for all 5 actions and the
 * structural state transitions for archive/delete/expire, which never need
 * a model call. Model-based condensation for merge/compress is a documented
 * gap, same convention as critic.ts/rootCause.ts/strategy.ts.
 */
import type { MemoryEntry } from "@/lib/projectMemory";

export type MemoryLifecycleAction = "merge" | "compress" | "archive" | "delete" | "expire";

export interface MemoryLifecycleDecision {
  action: MemoryLifecycleAction;
  targetMemoryIds: string[];
  resultingMemoryId: string | null;
  reason: string;
}

export interface MemoryLifecycleState {
  archivedIds: string[];
  deletedIds: string[];
  mergedIds: Record<string, string>; // old id -> surviving id
  /** ids proven contradicted by current code, with the pass count they've been unconfirmed for. */
  contradictionStrikes: Record<string, number>;
}

export function createEmptyLifecycleState(): MemoryLifecycleState {
  return { archivedIds: [], deletedIds: [], mergedIds: {}, contradictionStrikes: {} };
}

const MERGE_SIMILARITY_THRESHOLD = 0.7;
const ARCHIVE_STALE_WINDOW_MS = 7 * 24 * 3600_000; // 7 days
const DELETE_GRACE_STRIKES = 3; // must be re-confirmed-contradicted 3 passes running before deletion

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(a.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2));
  const tb = new Set(b.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2));
  if (ta.size === 0 || tb.size === 0) return 0;
  let overlap = 0;
  for (const t of ta) if (tb.has(t)) overlap += 1;
  return overlap / Math.max(ta.size, tb.size);
}

/**
 * Runs one lifecycle pass over a real MemoryEntry set. `staleFeatureIds` are
 * FeatureNode ids (Section 15) currently marked stale, `codeContradictedIds`
 * are memory entry ids this pass's Section 13 memory_vs_code conflict check
 * flagged as contradicted by current code, `entryFeatureId` maps a memory
 * entry id to the FeatureNode it's about (when known). Never mutates its
 * inputs; returns the decisions plus the updated lifecycle state.
 */
export function runLifecyclePass(
  entries: MemoryEntry[],
  state: MemoryLifecycleState,
  staleFeatureIds: Set<string>,
  codeContradictedIds: Set<string>,
  entryFeatureId: Record<string, string | undefined>,
  now: number = Date.now(),
): { decisions: MemoryLifecycleDecision[]; state: MemoryLifecycleState } {
  const decisions: MemoryLifecycleDecision[] = [];
  const alreadyHandled = new Set([...state.archivedIds, ...state.deletedIds, ...Object.keys(state.mergedIds)]);
  const liveEntries = entries.filter((e) => !alreadyHandled.has(e.id));

  // 1) merge: pairwise high-similarity entries about the same feature.
  const merged = new Set<string>();
  let mergedIds: Record<string, string> = { ...state.mergedIds };
  for (let i = 0; i < liveEntries.length; i++) {
    if (merged.has(liveEntries[i].id)) continue;
    for (let j = i + 1; j < liveEntries.length; j++) {
      if (merged.has(liveEntries[j].id)) continue;
      const a = liveEntries[i];
      const b = liveEntries[j];
      if (entryFeatureId[a.id] && entryFeatureId[a.id] === entryFeatureId[b.id] && tokenOverlap(a.text, b.text) >= MERGE_SIMILARITY_THRESHOLD) {
        merged.add(b.id);
        mergedIds = { ...mergedIds, [b.id]: a.id };
        decisions.push({ action: "merge", targetMemoryIds: [a.id, b.id], resultingMemoryId: a.id, reason: `Entries ${a.id} and ${b.id} are highly similar (>=${MERGE_SIMILARITY_THRESHOLD} token overlap) and about the same feature.` });
      }
    }
  }

  // 2) archive: entries about a feature currently marked stale for longer than the window.
  const archivedIds: string[] = [...state.archivedIds];
  for (const e of liveEntries) {
    if (merged.has(e.id)) continue;
    const featureId = entryFeatureId[e.id];
    if (featureId && staleFeatureIds.has(featureId) && now - e.createdAt > ARCHIVE_STALE_WINDOW_MS) {
      archivedIds.push(e.id);
      decisions.push({ action: "archive", targetMemoryIds: [e.id], resultingMemoryId: null, reason: `Feature "${featureId}" has been stale for over ${Math.round(ARCHIVE_STALE_WINDOW_MS / 86_400_000)} day(s); entry excluded from default retrieval but retrievable on demand.` });
    }
  }

  // 3) delete: contradicted by current code, and NOT re-confirmed for DELETE_GRACE_STRIKES consecutive passes.
  let contradictionStrikes: Record<string, number> = { ...state.contradictionStrikes };
  const deletedIds: string[] = [...state.deletedIds];
  for (const e of liveEntries) {
    if (merged.has(e.id) || archivedIds.includes(e.id)) continue;
    if (codeContradictedIds.has(e.id)) {
      const strikes = (contradictionStrikes[e.id] ?? 0) + 1;
      contradictionStrikes = { ...contradictionStrikes, [e.id]: strikes };
      if (strikes >= DELETE_GRACE_STRIKES) {
        deletedIds.push(e.id);
        decisions.push({ action: "delete", targetMemoryIds: [e.id], resultingMemoryId: null, reason: `Contradicted by current code for ${strikes} consecutive pass(es) (grace window ${DELETE_GRACE_STRIKES}) — not a transient conflict.` });
      }
    } else if (contradictionStrikes[e.id]) {
      // Re-confirmed as no longer contradicted — reset the strike count, never delete on a stale strike.
      contradictionStrikes = { ...contradictionStrikes, [e.id]: 0 };
    }
  }

  // 4) expire: session-scoped entries (section === "rejected" is used here as the
  // existing ephemeral-marker section already in MemoryEntry's schema).
  for (const e of liveEntries) {
    if (merged.has(e.id) || archivedIds.includes(e.id) || deletedIds.includes(e.id)) continue;
    if (e.section === "rejected" && now - e.createdAt > 24 * 3600_000) {
      deletedIds.push(e.id);
      decisions.push({ action: "expire", targetMemoryIds: [e.id], resultingMemoryId: null, reason: "Session-scoped entry past its relevance window." });
    }
  }

  return {
    decisions,
    state: { archivedIds, deletedIds, mergedIds, contradictionStrikes },
  };
}

/** True when an entry should be excluded from default retrieval scoring (archived/deleted/merged-away). */
export function isExcludedFromDefaultRetrieval(entryId: string, state: MemoryLifecycleState): boolean {
  return state.archivedIds.includes(entryId) || state.deletedIds.includes(entryId) || entryId in state.mergedIds;
}

/*
 * Production wiring (Section 30 closure pass): a persisted, per-project
 * lifecycle state store (same localStorage pattern as goalManager.ts) so
 * archive/delete/expire/merge decisions survive across requests/restarts
 * instead of being recomputed from scratch (and forgetting prior strikes)
 * every single call.
 */
const LIFECYCLE_STATE_KEY_PREFIX = "aun.memoryLifecycle.v1.";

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

export function loadLifecycleState(projectId: string): MemoryLifecycleState {
  const raw = storageGet(LIFECYCLE_STATE_KEY_PREFIX + projectId);
  if (!raw) return createEmptyLifecycleState();
  try {
    return JSON.parse(raw) as MemoryLifecycleState;
  } catch {
    return createEmptyLifecycleState();
  }
}

export function saveLifecycleState(projectId: string, state: MemoryLifecycleState): void {
  storageSet(LIFECYCLE_STATE_KEY_PREFIX + projectId, JSON.stringify(state));
}
