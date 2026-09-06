/**
 * Phase 7 (mobile mirror) — a living structural map of a project, built and
 * maintained incrementally instead of the assistant only ever seeing raw
 * file contents. Same approach as web's lib/projectIndex.ts: regex-based,
 * per-file hash so only changed files are re-parsed, never throws.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ProjectFile } from "@/lib/buildProjects";

export interface FileIndexEntry {
  path: string;
  hash: string;
  purpose: string;
  exports: string[];
  dependsOn: string[];
  updatedAt: number;
}

export interface ProjectIndex {
  projectId: string;
  files: Record<string, FileIndexEntry>;
  updatedAt: number;
}

function hashContent(content: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    h ^= content.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function guessPurpose(path: string, content: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".css")) return "Stylesheet";
  if (lower.endsWith(".json")) return "Configuration/data file";
  if (lower.endsWith(".html")) return "Markup / page structure";
  if (/service|api|client/.test(lower)) return "Service / API client";
  if (/component/.test(lower)) return "UI component";
  if (content.includes("function ") || content.includes("=>")) return "Script logic";
  return "Project file";
}

function extractExports(content: string): string[] {
  const found = new Set<string>();
  const patterns = [/function\s+([A-Za-z0-9_]+)\s*\(/g, /const\s+([A-Za-z0-9_]+)\s*=\s*\(/g, /class\s+([A-Za-z0-9_]+)/g];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(content))) found.add(m[1]);
  }
  return Array.from(found).slice(0, 30);
}

function extractDeps(path: string, content: string, allPaths: string[]): string[] {
  const found = new Set<string>();
  // HTML/JS-in-one-file projects reference other files by literal filename mentions.
  for (const other of allPaths) {
    if (other === path) continue;
    if (content.includes(other)) found.add(other);
  }
  return Array.from(found).slice(0, 20);
}

export function buildProjectIndex(projectId: string, files: ProjectFile[], previous?: ProjectIndex): ProjectIndex {
  const prevFiles = previous?.files ?? {};
  const nextFiles: Record<string, FileIndexEntry> = {};
  const allPaths = files.map((f) => f.path);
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
        dependsOn: extractDeps(file.path, file.content, allPaths),
        updatedAt: Date.now(),
      };
    } catch {
      nextFiles[file.path] = { path: file.path, hash, purpose: "Project file", exports: [], dependsOn: [], updatedAt: Date.now() };
    }
  }
  return { projectId, files: nextFiles, updatedAt: Date.now() };
}

// Phase 21 (mirror): cache the formatted block by (projectId, updatedAt,
// maxFiles) — updatedAt only changes on a real re-index, so this is always
// correct and avoids rebuilding the same string every message.
const formattedIndexCache = new Map<string, string>();
const FORMATTED_CACHE_LIMIT = 30;

// Phase 23 (mirror): report exactly how many files exist vs. how many are
// shown, honestly, whenever the index is truncated — never a silent drop.
export function formatProjectIndex(index: ProjectIndex, maxFiles = 40): string {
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
            if (e.exports.length > 0) parts.push(`defines: ${e.exports.slice(0, 8).join(", ")}`);
            if (e.dependsOn.length > 0) parts.push(`relates to: ${e.dependsOn.slice(0, 6).join(", ")}`);
            return `- ${parts.join(" | ")}`;
          })
          .join("\n");
  const result = truncated
    ? `${body}\n[project index truncated: showing ${entries.length} of ${allEntries.length} files — use search_project for anything not listed here]`
    : body;

  if (formattedIndexCache.size >= FORMATTED_CACHE_LIMIT) {
    const firstKey = formattedIndexCache.keys().next().value;
    if (firstKey !== undefined) formattedIndexCache.delete(firstKey);
  }
  formattedIndexCache.set(cacheKey, result);
  return result;
}

const KEY_PREFIX = "aun.build.projectIndex.v1.";

export async function loadProjectIndex(projectId: string): Promise<ProjectIndex | undefined> {
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + projectId);
    return raw ? (JSON.parse(raw) as ProjectIndex) : undefined;
  } catch {
    return undefined;
  }
}

export async function saveProjectIndex(index: ProjectIndex): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_PREFIX + index.projectId, JSON.stringify(index));
  } catch {
    // cache only — safe to skip on storage failure
  }
}

/** Convenience: load previous, incrementally update, persist, return the new index. */
export async function refreshProjectIndex(projectId: string, files: ProjectFile[]): Promise<ProjectIndex> {
  const previous = await loadProjectIndex(projectId);
  const next = buildProjectIndex(projectId, files, previous);
  await saveProjectIndex(next);
  return next;
}

export interface RippleInfo {
  /** Other project files whose content references this file's name, or whose `dependsOn` lists it. */
  dependents: string[];
  /** This file's own defined names other files might reference. */
  exportedNames: string[];
  /** Whether this file looks "shared" (has dependents or exports) vs. self-contained/leaf. */
  isShared: boolean;
  /** Phase 23: true when the real dependent count exceeds what's listed — reported honestly, not hidden. */
  truncated?: boolean;
}

/**
 * Phase 14 (mobile mirror) — before editing a file that's used elsewhere,
 * find every other file that depends on it (via the Phase 7 index) so a
 * rename/structural change can be applied everywhere at once instead of
 * partially. Pure lookup over the already-built index — no new AI call.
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
      if (other.dependsOn.includes(path)) {
        if (dependents.length >= RIPPLE_DEPENDENT_CAP) {
          truncated = true;
          break;
        }
        dependents.push(other.path);
      }
    }
  }
  return { dependents, exportedNames, isShared: dependents.length > 0 || exportedNames.length > 0, truncated };
}
