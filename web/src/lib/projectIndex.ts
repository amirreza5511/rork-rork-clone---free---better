/**
 * Phase 7 — a living structural map of a project, built and maintained
 * incrementally instead of the assistant only ever seeing raw file contents.
 *
 * For each file this extracts: a one-line purpose guess, what it exports
 * (components/functions/routes), and what it imports/depends on. Only files
 * whose content actually changed (by hash) are re-parsed on each call — the
 * rest are carried over from the previous index untouched.
 *
 * This is intentionally regex-based (no real AST/TS compiler) so it stays
 * fast enough to run after every build without slowing builds down, at the
 * cost of missing some edge cases — acceptable for a "map", not a compiler.
 */
import type { ProjectFile } from "@/lib/types";

export interface FileIndexEntry {
  path: string;
  /** Cheap content hash — used to detect "did this file change" without diffing. */
  hash: string;
  /** Best-effort one-line description of what this file provides. */
  purpose: string;
  /** Exported components/functions/types found in this file. */
  exports: string[];
  /** Local project files this file imports from (resolved as best-effort relative paths). */
  dependsOn: string[];
  /** Route paths this file appears to define, if any (React Router / Expo Router style). */
  routes: string[];
  updatedAt: number;
}

export interface ProjectIndex {
  projectId: string;
  files: Record<string, FileIndexEntry>;
  updatedAt: number;
}

function hashContent(content: string): string {
  // FNV-1a — fast, dependency-free, good enough to detect real changes.
  let h = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    h ^= content.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function guessPurpose(path: string, content: string): string {
  const lower = path.toLowerCase();
  const firstComment = content.match(/^\s*\/\*\*?([\s\S]{0,160}?)\*\//)?.[1]?.replace(/\n\s*\*?/g, " ").trim();
  if (firstComment) return firstComment.slice(0, 140);
  if (lower.includes("test")) return "Test file";
  if (/\.(css|scss)$/.test(lower)) return "Stylesheet";
  if (lower.endsWith(".json")) return "Configuration/data file";
  if (/context|provider/.test(lower)) return "Shared state / context provider";
  if (/service|api|client/.test(lower)) return "Service / API client";
  if (/hook/.test(lower) || /^use[A-Z]/.test(path.split("/").pop() ?? "")) return "Reusable hook";
  if (/page|screen|view/.test(lower)) return "Screen/page component";
  if (/component/.test(lower)) return "UI component";
  return "Project file";
}

function extractExports(content: string): string[] {
  const found = new Set<string>();
  const patterns = [
    /export\s+(?:default\s+)?function\s+([A-Za-z0-9_]+)/g,
    /export\s+(?:default\s+)?class\s+([A-Za-z0-9_]+)/g,
    /export\s+const\s+([A-Za-z0-9_]+)/g,
    /export\s+interface\s+([A-Za-z0-9_]+)/g,
    /export\s+type\s+([A-Za-z0-9_]+)/g,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(content))) found.add(m[1]);
  }
  return Array.from(found).slice(0, 30);
}

function extractLocalImports(content: string): string[] {
  const found = new Set<string>();
  const re = /import\s+(?:[\s\S]*?)\s+from\s+["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    const spec = m[1];
    // Only local/project imports matter for a dependency map — skip node_modules packages.
    if (spec.startsWith(".") || spec.startsWith("@/")) found.add(spec);
  }
  return Array.from(found).slice(0, 40);
}

function extractRoutes(content: string): string[] {
  const found = new Set<string>();
  const re = /<Route\s[^>]*path=["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) found.add(m[1]);
  return Array.from(found);
}

/**
 * Incrementally builds/updates the index: files whose hash matches the
 * previous index are reused as-is; only changed or new files are re-parsed.
 * Removed files are dropped. Never throws — a parse failure on one file
 * just falls back to a minimal entry, it never drops the whole index.
 */
export function buildProjectIndex(projectId: string, files: ProjectFile[], previous?: ProjectIndex): ProjectIndex {
  const prevFiles = previous?.files ?? {};
  const nextFiles: Record<string, FileIndexEntry> = {};
  for (const file of files) {
    const hash = hashContent(file.content);
    const prevEntry = prevFiles[file.path];
    if (prevEntry && prevEntry.hash === hash) {
      nextFiles[file.path] = prevEntry;
      continue;
    }
    try {
      nextFiles[file.path] = {
        path: file.path,
        hash,
        purpose: guessPurpose(file.path, file.content),
        exports: extractExports(file.content),
        dependsOn: extractLocalImports(file.content),
        routes: extractRoutes(file.content),
        updatedAt: Date.now(),
      };
    } catch {
      nextFiles[file.path] = { path: file.path, hash, purpose: "Project file", exports: [], dependsOn: [], routes: [], updatedAt: Date.now() };
    }
  }
  return { projectId, files: nextFiles, updatedAt: Date.now() };
}

// Phase 21: the formatted block is rebuilt from scratch on every prompt even
// when the index hasn't changed since the last message. Cache by
// (projectId, updatedAt, maxFiles) — updatedAt only changes when a real
// re-index happened, so this is a safe, always-correct cache key.
const formattedIndexCache = new Map<string, string>();
const FORMATTED_CACHE_LIMIT = 30;

/**
 * Phase 23 — on a genuinely large project, silently slicing to `maxFiles`
 * would hide files from the model with no trace. Report exactly how many
 * files exist vs. how many are shown, honestly, whenever the index is
 * truncated — never a silent drop.
 */
export function formatProjectIndex(index: ProjectIndex, maxFiles = 60): string {
  const cacheKey = `${index.projectId}::${index.updatedAt}::${maxFiles}`;
  const cached = formattedIndexCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const allEntries = Object.values(index.files);
  const entries = allEntries.slice(0, maxFiles);
  const truncated = allEntries.length > maxFiles;
  const body =
    entries.length === 0
      ? ""
      : entries
          .map((e) => {
            const parts = [`${e.path} — ${e.purpose}`];
            if (e.exports.length > 0) parts.push(`exports: ${e.exports.slice(0, 8).join(", ")}`);
            if (e.dependsOn.length > 0) parts.push(`depends on: ${e.dependsOn.slice(0, 8).join(", ")}`);
            if (e.routes.length > 0) parts.push(`routes: ${e.routes.join(", ")}`);
            return `- ${parts.join(" | ")}`;
          })
          .join("\n");
  const result = truncated
    ? `${body}\n[project index truncated: showing ${entries.length} of ${allEntries.length} files — use search_project to find anything not listed here]`
    : body;

  if (formattedIndexCache.size >= FORMATTED_CACHE_LIMIT) {
    const firstKey = formattedIndexCache.keys().next().value;
    if (firstKey !== undefined) formattedIndexCache.delete(firstKey);
  }
  formattedIndexCache.set(cacheKey, result);
  return result;
}

/* Storage — one index per project, same localStorage pattern as projectMemory.ts. */
const KEY_PREFIX = "aun.projectIndex.v1.";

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
    // storage full/unavailable — the index is a cache, safe to skip silently
  }
}

export function loadProjectIndex(projectId: string): ProjectIndex | undefined {
  const raw = storageGet(KEY_PREFIX + projectId);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as ProjectIndex;
  } catch {
    return undefined;
  }
}

export function saveProjectIndex(index: ProjectIndex): void {
  storageSet(KEY_PREFIX + index.projectId, JSON.stringify(index));
}

/** Convenience: load previous, incrementally update, persist, return the new index. */
export function refreshProjectIndex(projectId: string, files: ProjectFile[]): ProjectIndex {
  const previous = loadProjectIndex(projectId);
  const next = buildProjectIndex(projectId, files, previous);
  saveProjectIndex(next);
  return next;
}

export interface RippleInfo {
  /** Other project files whose `dependsOn` resolves to this file (best-effort path match). */
  dependents: string[];
  /** This file's own exported names other files might reference. */
  exportedNames: string[];
  /** Whether this file looks "shared" (has dependents or exports) vs. self-contained/leaf. */
  isShared: boolean;
  /** Phase 23: true when the real dependent count exceeds what's listed (large project) — reported honestly, not hidden. */
  truncated?: boolean;
}

function resolvesToPath(spec: string, targetPath: string): boolean {
  // Best-effort: strip relative/alias prefixes and extensions, compare basenames/paths.
  const clean = spec.replace(/^\.\//, "").replace(/^@\//, "").replace(/^\.\.\//, "");
  const targetNoExt = targetPath.replace(/\.(tsx?|jsx?|css)$/, "");
  return targetPath.includes(clean) || targetNoExt.endsWith(clean) || clean.endsWith(targetNoExt.split("/").pop() ?? "\0");
}

/**
 * Phase 14 — before editing a file that's used elsewhere, find every other
 * file that depends on it (via the Phase 7 index) so a rename/structural
 * change can be applied everywhere at once instead of partially. Pure
 * lookup over the already-built index — no new AI call, never throws.
 */
const RIPPLE_DEPENDENT_CAP = 50;

export function findRippleEffects(index: ProjectIndex | undefined, path: string): RippleInfo {
  const entry = index?.files[path];
  const exportedNames = entry?.exports ?? [];
  const dependents: string[] = [];
  let truncated = false;
  if (index) {
    for (const other of Object.values(index.files)) {
      if (other.path === path) continue;
      if (other.dependsOn.some((d) => resolvesToPath(d, path))) {
        if (dependents.length >= RIPPLE_DEPENDENT_CAP) {
          truncated = true;
          break;
        }
        dependents.push(other.path);
      }
    }
  }
  // Phase 23: on a very large project a file can have huge fan-out — cap the
  // list but say so honestly instead of silently hiding how big it really is.
  return { dependents, exportedNames, isShared: dependents.length > 0 || exportedNames.length > 0, truncated };
}
