/**
 * Phase 13 (mobile mirror of web/src/lib/surgicalEdits.ts) — surgical patches
 * so the phone build engine can make a small change to a large file without
 * regenerating the whole thing from scratch.
 *
 * ```patch:js/game.js
 * <<<<<<< SEARCH
 * const speed = 5;
 * =======
 * const speed = 8;
 * >>>>>>> REPLACE
 * ```
 *
 * Rules (same as web, pinned by web's surgicalEdits.test.ts):
 *  - A hunk applies only when its SEARCH text matches the current file
 *    EXACTLY ONCE (a whitespace-tolerant line match is the only fallback).
 *    Zero matches or more than one match = the hunk fails with the reason.
 *  - Per-file atomicity: if ANY hunk for a file fails, that file is left
 *    completely untouched and reported — never a half-patched file.
 *  - Full ```file: blocks always win over a patch for the same path.
 *  - Patches never create files; a patch for an unknown path fails honestly.
 */
import type { ProjectFile } from "@/lib/buildProjects";

export interface PatchHunk {
  search: string;
  replace: string;
}

export interface SurgicalPatch {
  path: string;
  hunks: PatchHunk[];
}

export interface PatchFailure {
  path: string;
  reason: string;
}

export interface PatchResult {
  files: ProjectFile[];
  hunksApplied: number;
  failures: PatchFailure[];
}

const SEARCH_MARK = "<<<<<<< SEARCH";
const DIVIDER_MARK = "=======";
const REPLACE_MARK = ">>>>>>> REPLACE";

export function parseSurgicalPatches(raw: string): SurgicalPatch[] {
  const patches: SurgicalPatch[] = [];
  const fenceRe = /```patch:([^\n`]+)\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fenceRe.exec(raw)) !== null) {
    const path = match[1].trim().replace(/^\.\//, "");
    const hunks = parseHunks(match[2]);
    if (path && hunks.length > 0) {
      const existing = patches.find((p) => p.path === path);
      if (existing) existing.hunks.push(...hunks);
      else patches.push({ path, hunks });
    }
  }
  return patches;
}

function parseHunks(body: string): PatchHunk[] {
  const hunks: PatchHunk[] = [];
  const lines = body.split("\n");
  let mode: "outside" | "search" | "replace" = "outside";
  let search: string[] = [];
  let replace: string[] = [];
  for (const line of lines) {
    const t = line.trimEnd();
    if (t === SEARCH_MARK) {
      mode = "search";
      search = [];
      replace = [];
    } else if (t === DIVIDER_MARK && mode === "search") {
      mode = "replace";
    } else if (t === REPLACE_MARK && mode === "replace") {
      if (search.length > 0) hunks.push({ search: search.join("\n"), replace: replace.join("\n") });
      mode = "outside";
    } else if (mode === "search") {
      search.push(line);
    } else if (mode === "replace") {
      replace.push(line);
    }
  }
  return hunks;
}

export interface HunkOutcome {
  ok: boolean;
  content: string;
  reason: string;
}

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  let count = 0;
  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    count += 1;
    idx = haystack.indexOf(needle, idx + needle.length);
  }
  return count;
}

export function applyHunk(content: string, hunk: PatchHunk): HunkOutcome {
  const exact = countOccurrences(content, hunk.search);
  if (exact === 1) {
    return { ok: true, content: content.replace(hunk.search, hunk.replace), reason: "" };
  }
  if (exact > 1) {
    return { ok: false, content, reason: `SEARCH text matches ${exact} places — ambiguous, add more surrounding lines` };
  }
  const contentLines = content.split("\n");
  const searchLines = hunk.search.split("\n").map((l) => l.trimEnd());
  if (searchLines.length === 0) return { ok: false, content, reason: "empty SEARCH text" };
  const matches: number[] = [];
  for (let i = 0; i + searchLines.length <= contentLines.length; i++) {
    let hit = true;
    for (let j = 0; j < searchLines.length; j++) {
      if (contentLines[i + j].trimEnd() !== searchLines[j]) {
        hit = false;
        break;
      }
    }
    if (hit) matches.push(i);
  }
  if (matches.length === 1) {
    const start = matches[0];
    const updated = [...contentLines.slice(0, start), ...hunk.replace.split("\n"), ...contentLines.slice(start + searchLines.length)];
    return { ok: true, content: updated.join("\n"), reason: "" };
  }
  if (matches.length > 1) {
    return { ok: false, content, reason: `SEARCH text matches ${matches.length} places (whitespace-tolerant) — ambiguous` };
  }
  return { ok: false, content, reason: "SEARCH text not found in the current file — the file may have changed" };
}

export function applySurgicalPatches(existingFiles: ProjectFile[], patches: SurgicalPatch[]): PatchResult {
  const files: ProjectFile[] = [];
  const failures: PatchFailure[] = [];
  let hunksApplied = 0;
  for (const patch of patches) {
    const existing = existingFiles.find((f) => f.path === patch.path);
    if (!existing) {
      failures.push({ path: patch.path, reason: "file does not exist — patches never create files (use a full file block)" });
      continue;
    }
    let content = existing.content;
    let failed: string | null = null;
    let applied = 0;
    for (const hunk of patch.hunks) {
      const outcome = applyHunk(content, hunk);
      if (!outcome.ok) {
        failed = `hunk ${applied + 1}/${patch.hunks.length}: ${outcome.reason}`;
        break;
      }
      content = outcome.content;
      applied += 1;
    }
    if (failed) {
      failures.push({ path: patch.path, reason: failed });
    } else {
      files.push({ path: patch.path, content });
      hunksApplied += applied;
    }
  }
  return { files, hunksApplied, failures };
}

export interface PatchReport {
  patchedPaths: string[];
  hunksApplied: number;
  failures: PatchFailure[];
}

/**
 * Merges parsed full-file blocks with surgical patches into one commit list.
 * Full ```file: blocks always win: a patch for the same path is ignored.
 */
/**
 * Detects a REAL, VISIBLE ```file: or ```patch: fence that was opened but never
 * closed — the exact production failure this fixes: a background/streamed reply
 * gets cut off mid-block (network drop, token-limit truncation), so the
 * complete-block regexes above find nothing and the caller wrongly reports
 * "no complete file blocks — nothing was written" even though real, recoverable
 * content is sitting right there. Never a false positive: only fires when a
 * genuine \`\`\`file:/\`\`\`patch: fence opener exists with no matching closer
 * anywhere after it.
 */
export function detectIncompleteBlock(raw: string): { incomplete: boolean; kind: "file" | "patch" | null; path: string | null } {
  const openers = [...raw.matchAll(/```(file|patch):([^\n`]+)\n/g)];
  if (openers.length === 0) return { incomplete: false, kind: null, path: null };
  const last = openers[openers.length - 1];
  const afterOpener = raw.slice((last.index ?? 0) + last[0].length);
  const hasCloser = afterOpener.includes("```");
  if (hasCloser) return { incomplete: false, kind: null, path: null };
  return { incomplete: true, kind: last[1] as "file" | "patch", path: last[2].trim() };
}

/**
 * Parses complete ```file:path fenced blocks. Byte-identical rule to web's
 * `parseBuildOutput` — a block only counts once its closing fence exists.
 */
export function parseFileBlocks(raw: string): ProjectFile[] {
  const files: ProjectFile[] = [];
  const re = /```file:([^\n]+)\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    files.push({ path: m[1].trim().replace(/^\.\//, ""), content: m[2].replace(/\n$/, "") });
  }
  return files;
}

/**
 * CANONICAL build-output resolver (mobile). Structural mirror of web's
 * `resolveBuildFiles` in aiEngine.ts — the ONE ordered parse pipeline
 * (full file blocks -> surgical patches -> merge), so neither platform can
 * drift into a second, divergent parser.
 */
export function resolveBuildFiles(
  raw: string,
  existingFiles: ProjectFile[],
): { files: ProjectFile[] | null; patchReport: PatchReport | null } {
  const fullFiles = parseFileBlocks(raw);
  const patches = parseSurgicalPatches(raw);
  const { files, report } = mergePatchedFiles(fullFiles, existingFiles, patches);
  return { files: files.length > 0 ? files : null, patchReport: report };
}

export function mergePatchedFiles(
  fullFiles: ProjectFile[],
  existingFiles: ProjectFile[],
  patches: SurgicalPatch[],
): { files: ProjectFile[]; report: PatchReport | null } {
  if (patches.length === 0) return { files: fullFiles, report: null };
  const fullPaths = new Set(fullFiles.map((f) => f.path));
  const applicable = patches.filter((p) => !fullPaths.has(p.path));
  const result = applySurgicalPatches(existingFiles, applicable);
  const merged = [...fullFiles, ...result.files];
  return {
    files: merged,
    report: {
      patchedPaths: result.files.map((f) => f.path),
      hunksApplied: result.hunksApplied,
      failures: result.failures,
    },
  };
}
