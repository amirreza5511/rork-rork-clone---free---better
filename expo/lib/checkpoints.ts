/**
 * Checkpoint & Rollback v1 — mobile mirror of web's checkpoints.ts (Phase 1
 * Section 16 / Phase 7 Sections 19+25), closing the real, previously-stated
 * Expo/Web parity gap: mobile had no project-file checkpoint/rollback system
 * at all before this file. Same shape, same diff/keyframe strategy, same
 * rollback-never-destroys-history rule as web — only the storage backing
 * differs (AsyncStorage here, localStorage there), the same established
 * platform convention used elsewhere in this codebase (buildMemory.ts vs
 * projectMemory.ts, researchMemory.ts, etc).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { diffLines } from "@/lib/diff";
import type { ProjectFile } from "@/lib/buildProjects";

export type CheckpointKind = "pre-build" | "post-build" | "rollback";

export type LineOp = { k: number } | { d: number } | { i: string[] };

export type FilePatch =
  | { path: string; op: "add"; content: string }
  | { path: string; op: "del" }
  | { path: string; op: "patch"; ops: LineOp[] };

export interface Checkpoint {
  id: string;
  seq: number;
  kind: CheckpointKind;
  label: string;
  buildId?: string;
  prompt?: string;
  provider?: string;
  testResult?: string;
  memoryVersion?: number;
  runtimeRunId?: string;
  stable: boolean;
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

function sameFiles(a: ProjectFile[], b: ProjectFile[]): boolean {
  if (a.length !== b.length) return false;
  const map = new Map(a.map((f) => [f.path, f.content]));
  return b.every((f) => map.get(f.path) === f.content);
}

export interface CheckpointMeta {
  kind: CheckpointKind;
  label: string;
  buildId?: string;
  prompt?: string;
  provider?: string;
  testResult?: string;
  memoryVersion?: number;
  runtimeRunId?: string;
}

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

export function latestStable(store: CheckpointStore): Checkpoint | null {
  for (let i = store.checkpoints.length - 1; i >= 0; i--) {
    if (store.checkpoints[i].stable) return store.checkpoints[i];
  }
  return null;
}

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

export function toggleStable(store: CheckpointStore, seq: number): CheckpointStore {
  return {
    ...store,
    checkpoints: store.checkpoints.map((c) => (c.seq === seq ? { ...c, stable: !c.stable } : c)),
  };
}

export interface FileChange {
  path: string;
  status: "added" | "removed" | "modified";
  addedLines: number;
  removedLines: number;
}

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

export function canRollback(building: boolean, chatting: boolean): { ok: boolean; reason?: string } {
  if (building) return { ok: false, reason: "blocked — a build is running; stop it or wait for it to finish" };
  if (chatting) return { ok: false, reason: "blocked — the chat brain is running" };
  return { ok: true };
}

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

const memoryFallback = new Map<string, string>();

/** Synchronous best-effort cache so callers that need a sync read (matching
 * web's synchronous localStorage API) get the last-loaded value; the real
 * source of truth is AsyncStorage, loaded via `loadCheckpointsAsync`. */
export function loadCheckpoints(projectId: string): CheckpointStore {
  const cached = memoryFallback.get(KEY_PREFIX + projectId);
  if (!cached) return emptyCheckpointStore(projectId);
  try {
    const parsed = JSON.parse(cached) as CheckpointStore;
    if (!parsed || !Array.isArray(parsed.checkpoints)) return emptyCheckpointStore(projectId);
    return parsed;
  } catch {
    return emptyCheckpointStore(projectId);
  }
}

export async function loadCheckpointsAsync(projectId: string): Promise<CheckpointStore> {
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + projectId);
    if (!raw) return emptyCheckpointStore(projectId);
    const parsed = JSON.parse(raw) as CheckpointStore;
    if (!parsed || !Array.isArray(parsed.checkpoints)) return emptyCheckpointStore(projectId);
    memoryFallback.set(KEY_PREFIX + projectId, raw);
    return parsed;
  } catch {
    return emptyCheckpointStore(projectId);
  }
}

export function saveCheckpoints(store: CheckpointStore): void {
  memoryFallback.set(KEY_PREFIX + store.projectId, JSON.stringify(store));
  const levels = [MAX_CHECKPOINTS, 16, 8, 4, 2];
  (async () => {
    for (const keep of levels) {
      const candidate = pruneCheckpoints(store, keep);
      try {
        await AsyncStorage.setItem(KEY_PREFIX + store.projectId, JSON.stringify(candidate));
        return;
      } catch {
        if (keep === 2) console.error("[checkpoints] persist failed even at maximum pruning — in-memory copy kept");
      }
    }
  })();
}
