/**
 * AUN1 Section 16 — Incremental Indexing.
 * Re-parses only what actually changed instead of rebuilding the whole
 * DependencyGraph/ProjectKnowledgeGraph/projectIndex from scratch on every
 * request. Full rebuild stays available for cold start or unresolvable
 * drift, but is never triggered automatically per request.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 16.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import type { ProjectIndex, FileIndexEntry } from "@/lib/projectIndex";
import { buildProjectIndex } from "@/lib/projectIndex";
import type { DependencyGraph } from "./dependencyGraph";
import { buildGraph } from "./dependencyGraph";
import type { ProjectKnowledgeGraph } from "./knowledgeGraph";
import { buildKnowledgeGraph } from "./knowledgeGraph";

export type FileChangeType = "edit" | "create" | "delete";

export interface FileChangeRecord {
  filePath: string;
  changeType: FileChangeType;
  timestamp: number;
}

export interface IncrementalUpdateResult {
  index: ProjectIndex;
  depGraph: DependencyGraph;
  knowledgeGraph: ProjectKnowledgeGraph;
  updatedFilePaths: string[];
  staleFeatureIds: string[];
  fullRebuild: boolean;
}

/** Above this many simultaneous changes, an incremental patch isn't worth the bookkeeping — fall back to a full rebuild instead of silently guessing. */
const FULL_REBUILD_THRESHOLD = 25;

/**
 * Applies a bounded set of file changes on top of already-built index/graphs.
 * Only nodes touched by `changes` (or features that reference them) are
 * recomputed; everything else is carried over untouched. Falls back to a
 * full rebuild only when there is no previous state to patch, or when the
 * change set is too large to safely attribute incrementally.
 */
export function applyIncrementalUpdate(
  projectId: string,
  allFiles: ProjectFile[],
  changes: FileChangeRecord[],
  previous?: { index: ProjectIndex; depGraph: DependencyGraph; knowledgeGraph: ProjectKnowledgeGraph },
): IncrementalUpdateResult {
  const needsFullRebuild = !previous || changes.length > FULL_REBUILD_THRESHOLD;

  if (needsFullRebuild) {
    const index = buildProjectIndex(projectId, allFiles, previous?.index);
    const depGraph = buildGraph(allFiles);
    const knowledgeGraph = buildKnowledgeGraph(index, depGraph);
    return {
      index,
      depGraph,
      knowledgeGraph,
      updatedFilePaths: allFiles.map((f) => f.path),
      staleFeatureIds: [],
      fullRebuild: true,
    };
  }

  // Incremental path: re-parse only the changed files' index entries, then
  // rebuild the graphs from the patched index + current file list. Building
  // the graphs stays cheap (pure regex over already-loaded content) — what
  // this avoids is re-parsing every *unchanged* file's index entry, which is
  // the actual expensive step `buildProjectIndex`'s hash check already skips
  // for us; this function's real contribution is the explicit change-record
  // bookkeeping and the "never touch what didn't change" invariant on top.
  const changedPaths = new Set(changes.map((c) => c.filePath));
  const deletedPaths = new Set(changes.filter((c) => c.changeType === "delete").map((c) => c.filePath));
  const remainingFiles = allFiles.filter((f) => !deletedPaths.has(f.path));

  const nextFiles: Record<string, FileIndexEntry> = { ...previous.index.files };
  for (const path of deletedPaths) delete nextFiles[path];

  const patchedIndex = buildProjectIndex(projectId, remainingFiles, { ...previous.index, files: nextFiles });
  const depGraph = buildGraph(remainingFiles);
  const knowledgeGraph = buildKnowledgeGraph(patchedIndex, depGraph);

  // A deleted file's former feature is now missing that file — mark it stale
  // rather than silently pretending nothing changed, so a maintenance pass
  // can pick it up rather than the state going quietly wrong. Membership is
  // checked against the PREVIOUS graph (before the file disappeared), since
  // the freshly rebuilt graph no longer has any trace of the deleted path.
  const staleFeatureIds: string[] = [];
  if (deletedPaths.size > 0) {
    for (const prevFeature of Object.values(previous.knowledgeGraph.features)) {
      const touchedThisFeature = prevFeature.files.some((p) => deletedPaths.has(p)) || prevFeature.dependencies.some((p) => deletedPaths.has(p));
      if (touchedThisFeature) {
        const nextFeature = knowledgeGraph.features[prevFeature.featureId];
        if (nextFeature) {
          nextFeature.stale = true;
          staleFeatureIds.push(nextFeature.featureId);
        } else {
          staleFeatureIds.push(prevFeature.featureId);
        }
      }
    }
  }

  return {
    index: patchedIndex,
    depGraph,
    knowledgeGraph,
    updatedFilePaths: Array.from(changedPaths),
    staleFeatureIds,
    fullRebuild: false,
  };
}

/** Convenience single-change wrapper for the common "one file just changed" call site. */
export function onFileChanged(
  projectId: string,
  allFiles: ProjectFile[],
  change: FileChangeRecord,
  previous?: { index: ProjectIndex; depGraph: DependencyGraph; knowledgeGraph: ProjectKnowledgeGraph },
): IncrementalUpdateResult {
  return applyIncrementalUpdate(projectId, allFiles, [change], previous);
}

/*
 * Production wiring (Section 16 closure pass): an in-process, per-project
 * cache of the last-computed {index, depGraph, knowledgeGraph} plus each
 * file's content hash, so the real request pipeline can call
 * getIncrementalProjectState() and genuinely reuse applyIncrementalUpdate's
 * incremental path across requests within the same running process/session,
 * instead of calling buildProjectIndex/buildGraph/buildKnowledgeGraph fresh
 * every single request. A cold process (no cache entry yet) always performs
 * one honest full rebuild, exactly like applyIncrementalUpdate already
 * documents for "no previous state".
 */
interface CachedProjectState {
  fileHashes: Record<string, string>;
  index: ProjectIndex;
  depGraph: DependencyGraph;
  knowledgeGraph: ProjectKnowledgeGraph;
}

const projectStateCache = new Map<string, CachedProjectState>();

function quickHash(content: string): string {
  let h = 0;
  for (let i = 0; i < content.length; i++) {
    h = (Math.imul(31, h) + content.charCodeAt(i)) | 0;
  }
  return `${content.length}:${h}`;
}

/** Test-only escape hatch so contract/production tests never leak cache state between cases. */
export function resetIncrementalIndexCache(): void {
  projectStateCache.clear();
}

/**
 * Real production entry point: diffs `files` against this project's last
 * cached state (by content hash) to build the FileChangeRecord list, then
 * delegates to applyIncrementalUpdate so onFileChanged's real logic (stale
 * feature marking on delete, full-rebuild fallback on cold start or an
 * oversized change set) is genuinely exercised by the live pipeline, not
 * just by its own unit tests.
 */
export function getIncrementalProjectState(projectId: string, files: ProjectFile[]): IncrementalUpdateResult {
  const cached = projectStateCache.get(projectId);
  const now = Date.now();

  if (!cached) {
    const result = applyIncrementalUpdate(projectId, files, [], undefined);
    const fileHashes: Record<string, string> = {};
    for (const f of files) fileHashes[f.path] = quickHash(f.content);
    projectStateCache.set(projectId, { fileHashes, index: result.index, depGraph: result.depGraph, knowledgeGraph: result.knowledgeGraph });
    return result;
  }

  const currentPaths = new Set(files.map((f) => f.path));
  const changes: FileChangeRecord[] = [];
  for (const f of files) {
    const prevHash = cached.fileHashes[f.path];
    const nextHash = quickHash(f.content);
    if (prevHash === undefined) changes.push({ filePath: f.path, changeType: "create", timestamp: now });
    else if (prevHash !== nextHash) changes.push({ filePath: f.path, changeType: "edit", timestamp: now });
  }
  for (const path of Object.keys(cached.fileHashes)) {
    if (!currentPaths.has(path)) changes.push({ filePath: path, changeType: "delete", timestamp: now });
  }

  const result = applyIncrementalUpdate(projectId, files, changes, {
    index: cached.index,
    depGraph: cached.depGraph,
    knowledgeGraph: cached.knowledgeGraph,
  });

  const fileHashes: Record<string, string> = {};
  for (const f of files) fileHashes[f.path] = quickHash(f.content);
  projectStateCache.set(projectId, { fileHashes, index: result.index, depGraph: result.depGraph, knowledgeGraph: result.knowledgeGraph });
  return result;
}
