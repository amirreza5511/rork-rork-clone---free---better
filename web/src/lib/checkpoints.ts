/**
 * Checkpoint & Rollback v1 (Phase 3).
 *
 * Extends the existing version history with proper checkpoints:
 *  - a checkpoint BEFORE every build and AFTER every successful one
 *  - changed files stored as line DIFFS against the previous checkpoint
 *    (keyframes every few checkpoints so reconstruction stays cheap and
 *    corruption never cascades) — not duplicate full copies
 *  - metadata: build id, queue item, prompt, provider, test result, and the
 *    project-memory version tied to that moment
 *  - capped, quota-safe history; the latest STABLE-labelled checkpoint is
 *    never deleted
 *  - rollback restores files (and the tied memory version) as a NEW
 *    checkpoint — history is never destroyed
 *
 * Pure engine + storage; all UI/workspace behavior (blocking during builds,
 * pausing the queue, confirmation, smoke test) lives at the call sites and is
 * pinned by checkpoints.test.ts.
 */

import { diffLines } from "@/lib/diff";
import type { ProjectFile } from "@/lib/types";

export type CheckpointKind = "pre-build" | "post-build" | "rollback";

/** Compact line-edit ops transforming the previous version of one file into this one. */
export type LineOp = { k: number } | { d: number } | { i: string[] };

export type FilePatch =
  | { path: string; op: "add"; content: string }
  | { path: string; op: "del" }
  | { path: string; op: "patch"; ops: LineOp[] };

export interface Checkpoint {
  id: string;
  /** Monotonic sequence — reconstruction identity. */
  seq: number;
  kind: CheckpointKind;
  label: string;
  buildId?: string;
  queueItemId?: string;
  prompt?: string;
  provider?: string;
  testResult?: string;
  /** Project-memory version at the moment of this checkpoint. */
  memoryVersion?: number;
  /** AUN2 Phase 1 (Section 16, Checkpoint & Resume): the tracked runtimeCoordinator
   * run this checkpoint belongs to, when one was active — lets a resume/audit flow
   * correlate a save-point with its exact place in the ten-stage pipeline trace. */
  runtimeRunId?: string;
  stable: boolean;
  /** keyframe = full file copy; delta = patches against the PREVIOUS checkpoint. */
  base: "keyframe" | "delta";
  files?: ProjectFile[];
  patches?: FilePatch[];
  fileCount: number;
  createdAt: number;
}

export interface CheckpointStore {
  projectId: string;
  seqCounter: number;
  checkpoints: Checkpoint[];
}

const KEY_PREFIX = "aun.checkpoints.v1.";
const MAX_CHECKPOINTS = 30;
const KEYFRAME_EVERY = 8;

let idCounter = 0;
function makeId(): string {
  idCounter += 1;
  return `cp_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export function emptyCheckpointStore(projectId: string): CheckpointStore {
  return { projectId, seqCounter: 0, checkpoints: [] };
}

/* ------------------------------------------ */
/* Line patches (real diffs, exact round-trip) */
/* ------------------------------------------ */

/** Builds compact ops from the existing LCS diff — keep/delete runs + inserted lines. */
export function computeLinePatch(oldText: string, newText: string): LineOp[] {
  const ops: LineOp[] = [];
  for (const line of diffLines(oldText, newText)) {
    const last = ops[ops.length - 1];
    if (line.type === "same") {
      if (last && "k" in last) last.k += 1;
      else ops.push({ k: 1 });
    } else if (line.type === "removed") {
      if (last && "d" in last) last.d += 1;
      else ops.push({ d: 1 });
    } else {
      if (last && "i" in last) last.i.push(line.text);
      else ops.push({ i: [line.text] });
    }
  }
  return ops;
}

/** Applies ops; throws on corruption (op counts must consume the old text exactly). */
export function applyLinePatch(oldText: string, ops: LineOp[]): string {
  const old = oldText.split("\n");
  const out: string[] = [];
  let pos = 0;
  for (const op of ops) {
    if ("k" in op) {
      if (pos + op.k > old.length) throw new Error("patch corrupt: keep past end");
      for (let n = 0; n < op.k; n++) out.push(old[pos++]);
    } else if ("d" in op) {
      if (pos + op.d > old.length) throw new Error("patch corrupt: delete past end");
      pos += op.d;
    } else {
      out.push(...op.i);
    }
  }
  if (pos !== old.length) throw new Error("patch corrupt: old text not fully consumed");
  return out.join("\n");
}

/** File-set diff: adds, deletes, and per-file line patches for changed files. */
export function computeFilePatches(prev: ProjectFile[], next: ProjectFile[]): FilePatch[] {
  const prevMap = new Map(prev.map((f) => [f.path, f.content]));
  const nextMap = new Map(next.map((f) => [f.path, f.content]));
  const patches: FilePatch[] = [];
  for (const [path, content] of nextMap) {
    const old = prevMap.get(path);
    if (old === undefined) patches.push({ path, op: "add", content });
    else if (old !== content) patches.push({ path, op: "patch", ops: computeLinePatch(old, content) });
  }
  for (const path of prevMap.keys()) {
    if (!nextMap.has(path)) patches.push({ path, op: "del" });
  }
  return patches;
}

export function applyFilePatches(prev: ProjectFile[], patches: FilePatch[]): ProjectFile[] {
  const map = new Map(prev.map((f) => [f.path, f.content]));
  for (const p of patches) {
    if (p.op === "add") map.set(p.path, p.content);
    else if (p.op === "del") map.delete(p.path);
    else {
      const old = map.get(p.path);
      if (old === undefined) throw new Error(`patch corrupt: unknown file ${p.path}`);
      map.set(p.path, applyLinePatch(old, p.ops));
    }
  }
  return [...map.entries()].map(([path, content]) => ({ path, content }));
}

/* ---------------------------- */
/* Record / reconstruct / prune */
/* ---------------------------- */

function sameFiles(a: ProjectFile[], b: ProjectFile[]): boolean {
  if (a.length !== b.length) return false;
  const map = new Map(a.map((f) => [f.path, f.content]));
  return b.every((f) => map.get(f.path) === f.content);
}

export interface CheckpointMeta {
  kind: CheckpointKind;
  label: string;
  buildId?: string;
  queueItemId?: string;
  prompt?: string;
  provider?: string;
  testResult?: string;
  memoryVersion?: number;
  /** AUN2 Phase 1 (Section 16): correlates this checkpoint with its runtimeCoordinator run, if any. */
  runtimeRunId?: string;
}

/**
 * Records a checkpoint of `files`. Identical to the previous checkpoint's
 * state → returns the SAME store (the state is already checkpointed; no noise,
 * no wasted quota). Deltas are stored as diffs; keyframes (full copies) taken
 * on the first checkpoint, every KEYFRAME_EVERY-th, or when the diff would be
 * bigger than the copy.
 */
export function recordCheckpoint(store: CheckpointStore, files: ProjectFile[], meta: CheckpointMeta): CheckpointStore {
  const last = store.checkpoints[store.checkpoints.length - 1];
  const lastFiles = last ? reconstructFiles(store, last.seq) : null;
  if (last && lastFiles && sameFiles(lastFiles, files)) return store;

  const seq = store.seqCounter + 1;
  let base: "keyframe" | "delta" = "keyframe";
  let patches: FilePatch[] | undefined;
  if (lastFiles && seq % KEYFRAME_EVERY !== 1) {
    const computed = computeFilePatches(lastFiles, files);
    if (JSON.stringify(computed).length < JSON.stringify(files).length) {
      base = "delta";
      patches = computed;
    }
  }
  const checkpoint: Checkpoint = {
    id: makeId(),
    seq,
    kind: meta.kind,
    label: meta.label.slice(0, 140),
    buildId: meta.buildId,
    queueItemId: meta.queueItemId,
    prompt: meta.prompt?.slice(0, 200),
    provider: meta.provider,
    testResult: meta.testResult?.slice(0, 200),
    memoryVersion: meta.memoryVersion,
    runtimeRunId: meta.runtimeRunId,
    stable: false,
    base,
    files: base === "keyframe" ? files : undefined,
    patches,
    fileCount: files.length,
    createdAt: Date.now(),
  };
  const next: CheckpointStore = { ...store, seqCounter: seq, checkpoints: [...store.checkpoints, checkpoint] };
  return next.checkpoints.length > MAX_CHECKPOINTS ? pruneCheckpoints(next, MAX_CHECKPOINTS) : next;
}

/**
 * Reconstructs the full file set at a checkpoint: walk back to the nearest
 * keyframe, apply deltas forward. Returns null (never throws) on corruption —
 * callers report honestly instead of pretending.
 */
export function reconstructFiles(store: CheckpointStore, seq: number): ProjectFile[] | null {
  const idx = store.checkpoints.findIndex((c) => c.seq === seq);
  if (idx === -1) return null;
  let start = idx;
  while (start >= 0 && store.checkpoints[start].base !== "keyframe") start--;
  if (start < 0) return null;
  try {
    let files: ProjectFile[] = store.checkpoints[start].files ?? [];
    for (let i = start + 1; i <= idx; i++) {
      files = applyFilePatches(files, store.checkpoints[i].patches ?? []);
    }
    return files;
  } catch {
    return null;
  }
}

/** Latest stable-labelled checkpoint (highest seq), if any. */
export function latestStable(store: CheckpointStore): Checkpoint | null {
  for (let i = store.checkpoints.length - 1; i >= 0; i--) {
    if (store.checkpoints[i].stable) return store.checkpoints[i];
  }
  return null;
}

/**
 * Prunes to ~`keep` checkpoints. The latest STABLE checkpoint is NEVER deleted;
 * every survivor whose delta chain got cut is materialized into a keyframe
 * first, so reconstruction keeps working after the prune.
 */
export function pruneCheckpoints(store: CheckpointStore, keep: number): CheckpointStore {
  if (store.checkpoints.length <= keep) return store;
  const keepSeqs = new Set(store.checkpoints.slice(-keep).map((c) => c.seq));
  const stable = latestStable(store);
  if (stable) keepSeqs.add(stable.seq);
  const survivors: Checkpoint[] = [];
  let prevKept: Checkpoint | null = null;
  for (const cp of store.checkpoints) {
    if (!keepSeqs.has(cp.seq)) continue;
    const chainBroken = cp.base === "delta" && (prevKept === null || !isDirectPredecessor(store, prevKept, cp));
    if (chainBroken) {
      const files = reconstructFiles(store, cp.seq);
      survivors.push(
        files
          ? { ...cp, base: "keyframe", files, patches: undefined }
          : { ...cp, base: "keyframe", files: [], patches: undefined, testResult: "UNRECOVERABLE — patch chain was corrupt at prune time" },
      );
    } else {
      survivors.push(cp);
    }
    prevKept = cp;
  }
  return { ...store, checkpoints: survivors };
}

function isDirectPredecessor(store: CheckpointStore, a: Checkpoint, b: Checkpoint): boolean {
  const idx = store.checkpoints.findIndex((c) => c.seq === b.seq);
  return idx > 0 && store.checkpoints[idx - 1].seq === a.seq;
}

/** Toggles the stable label on one checkpoint. */
export function toggleStable(store: CheckpointStore, seq: number): CheckpointStore {
  return {
    ...store,
    checkpoints: store.checkpoints.map((c) => (c.seq === seq ? { ...c, stable: !c.stable } : c)),
  };
}

/* ------------------- */
/* Compare & preview    */
/* ------------------- */

export interface FileChange {
  path: string;
  status: "added" | "removed" | "modified";
  addedLines: number;
  removedLines: number;
}

/** Per-file change summary between two file sets (checkpoint preview / compare). */
export function compareFileSets(from: ProjectFile[], to: ProjectFile[]): FileChange[] {
  const fromMap = new Map(from.map((f) => [f.path, f.content]));
  const toMap = new Map(to.map((f) => [f.path, f.content]));
  const changes: FileChange[] = [];
  for (const [path, content] of toMap) {
    const old = fromMap.get(path);
    if (old === undefined) {
      changes.push({ path, status: "added", addedLines: content.split("\n").length, removedLines: 0 });
    } else if (old !== content) {
      let addedLines = 0;
      let removedLines = 0;
      for (const l of diffLines(old, content)) {
        if (l.type === "added") addedLines++;
        else if (l.type === "removed") removedLines++;
      }
      changes.push({ path, status: "modified", addedLines, removedLines });
    }
  }
  for (const [path, content] of fromMap) {
    if (!toMap.has(path)) changes.push({ path, status: "removed", addedLines: 0, removedLines: content.split("\n").length });
  }
  return changes.sort((a, b) => a.path.localeCompare(b.path));
}

/* ------------------------------------------------ */
/* Rollback decision rules (pinned by tests)         */
/* ------------------------------------------------ */

/**
 * Whether a rollback may start right now. Blocked while a build/chat owns the
 * workspace — never mid-build.
 */
export function canRollback(building: boolean, chatting: boolean): { ok: boolean; reason?: string } {
  if (building) return { ok: false, reason: "blocked — a build is running; stop it or wait for it to finish" };
  if (chatting) return { ok: false, reason: "blocked — the chat brain is running" };
  return { ok: true };
}

/**
 * Executes a rollback INSIDE the store: reconstructs the target, then records
 * the restored state as a NEW checkpoint (history never destroyed). Returns
 * null when the target cannot be reconstructed — callers must report honestly
 * and change nothing.
 */
export function rollbackToCheckpoint(
  store: CheckpointStore,
  seq: number,
): { store: CheckpointStore; files: ProjectFile[]; memoryVersion?: number } | null {
  const target = store.checkpoints.find((c) => c.seq === seq);
  if (!target) return null;
  const files = reconstructFiles(store, seq);
  if (!files) return null;
  const next = recordCheckpoint(store, files, {
    kind: "rollback",
    label: `Rollback to #${seq}: ${target.label}`,
    buildId: target.buildId,
    prompt: target.prompt,
    memoryVersion: target.memoryVersion,
  });
  return { store: next, files, memoryVersion: target.memoryVersion };
}

/** Restores ONE file from a checkpoint into the current file set. */
export function restoreSingleFile(
  store: CheckpointStore,
  seq: number,
  path: string,
  currentFiles: ProjectFile[],
): { files: ProjectFile[]; content: string } | null {
  const snapshot = reconstructFiles(store, seq);
  if (!snapshot) return null;
  const file = snapshot.find((f) => f.path === path);
  if (!file) return null;
  const exists = currentFiles.some((f) => f.path === path);
  const files = exists
    ? currentFiles.map((f) => (f.path === path ? { ...f, content: file.content } : f))
    : [...currentFiles, { path, content: file.content }];
  return { files, content: file.content };
}

/* -------- */
/* Storage  */
/* -------- */

const memoryFallback = new Map<string, string>();

export function loadCheckpoints(projectId: string): CheckpointStore {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY_PREFIX + projectId);
  } catch {
    raw = memoryFallback.get(KEY_PREFIX + projectId) ?? null;
  }
  if (!raw) return emptyCheckpointStore(projectId);
  try {
    const parsed = JSON.parse(raw) as CheckpointStore;
    if (!parsed || !Array.isArray(parsed.checkpoints)) return emptyCheckpointStore(projectId);
    return parsed;
  } catch {
    return emptyCheckpointStore(projectId);
  }
}

/**
 * Quota-safe persistence: the in-memory copy ALWAYS keeps the full store;
 * only the localStorage copy is progressively pruned (latest stable always
 * survives) until it fits.
 */
export function saveCheckpoints(store: CheckpointStore): void {
  memoryFallback.set(KEY_PREFIX + store.projectId, JSON.stringify(store));
  const levels = [MAX_CHECKPOINTS, 16, 8, 4, 2];
  for (const keep of levels) {
    const candidate = pruneCheckpoints(store, keep);
    try {
      localStorage.setItem(KEY_PREFIX + store.projectId, JSON.stringify(candidate));
      return;
    } catch {
      if (keep === 2) console.error("[checkpoints] persist failed even at maximum pruning — in-memory copy kept");
    }
  }
}
