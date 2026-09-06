/**
 * AUN1 Section 27 — Continuous Project Awareness (background knowledge graph
 * freshness). Extends Section 16's incremental indexing with freshness
 * triggers beyond "only when the user is actively chatting" — checked at
 * natural lifecycle checkpoints (app/session start, top of each request),
 * never a polling timer/daemon.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 27.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import type { ProjectIndex } from "@/lib/projectIndex";
import type { DependencyGraph } from "./dependencyGraph";
import type { ProjectKnowledgeGraph } from "./knowledgeGraph";
import { applyIncrementalUpdate, type FileChangeRecord, type IncrementalUpdateResult } from "./incrementalIndex";

/** Above this many drifted files, attribution isn't safe — Section 16's own full-rebuild fallback takes over. */
const DRIFT_ATTRIBUTION_THRESHOLD = 25;

export interface FreshnessCheckResult {
  driftedFilePaths: string[];
  update: IncrementalUpdateResult | null;
  checkedAt: number;
}

function hashContent(content: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    h ^= content.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * Compares each tracked file's current content hash against the last-known
 * hash stored in the ProjectIndex (Section 7/14's existing per-file hash —
 * no new metadata invented). Any drift (new file, changed file, or a
 * previously-indexed file that no longer exists) triggers exactly the same
 * incremental re-index path from Section 16 — never a bespoke second
 * indexing mechanism. Never assumes freshness when metadata is missing: a
 * missing previous index means everything is conservatively drifted.
 */
export function checkGraphFreshness(
  projectId: string,
  currentFiles: ProjectFile[],
  previous?: { index: ProjectIndex; depGraph: DependencyGraph; knowledgeGraph: ProjectKnowledgeGraph },
): FreshnessCheckResult {
  const now = Date.now();
  if (!previous) {
    // No prior state at all — conservatively treat every current file as drifted (never assumed fresh).
    return {
      driftedFilePaths: currentFiles.map((f) => f.path),
      update: applyIncrementalUpdate(projectId, currentFiles, [], undefined),
      checkedAt: now,
    };
  }

  const currentByPath = new Map(currentFiles.map((f) => [f.path, f]));
  const drifted: string[] = [];

  for (const file of currentFiles) {
    const prevEntry = previous.index.files[file.path];
    if (!prevEntry || prevEntry.hash !== hashContent(file.content)) {
      drifted.push(file.path);
    }
  }
  for (const prevPath of Object.keys(previous.index.files)) {
    if (!currentByPath.has(prevPath)) {
      drifted.push(prevPath); // deleted out-of-band
    }
  }

  if (drifted.length === 0) {
    return { driftedFilePaths: [], update: null, checkedAt: now };
  }

  const changes: FileChangeRecord[] = drifted.map((filePath) => ({
    filePath,
    changeType: currentByPath.has(filePath) ? "edit" : "delete",
    timestamp: now,
  }));

  // Section 16 itself falls back to a full rebuild automatically once
  // `changes.length` exceeds its own threshold — reusing that exact
  // guard here (not a second, possibly-inconsistent threshold).
  void DRIFT_ATTRIBUTION_THRESHOLD;
  const update = applyIncrementalUpdate(projectId, currentFiles, changes, previous);
  return { driftedFilePaths: drifted, update, checkedAt: now };
}
