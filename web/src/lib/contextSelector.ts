/**
 * Phase 8 — pick only the relevant context for a request instead of always
 * dumping every file or blindly truncating. Built on top of the Phase 7
 * project index: ranks files by keyword overlap with the request against
 * each file's purpose/exports/path, pulls in direct dependencies of the
 * top matches (so referenced code isn't silently missing), and falls back
 * to sending everything when the project is small or nothing scores above
 * zero — so nothing critical is ever silently dropped.
 *
 * The full file list (names only) is always available to the caller
 * separately; this only decides which files get FULL CONTENT sent.
 */
import type { ProjectFile } from "@/lib/types";
import type { FileIndexEntry, ProjectIndex } from "@/lib/projectIndex";
import { classifyFileRole, ROLE_LABEL_EXPORT } from "@/lib/architectureModel";

export interface ContextSelection {
  /** Files whose full content should be sent this turn. */
  primary: ProjectFile[];
  /** One line per omitted file (path + purpose) — so the model still knows they exist. */
  omittedSummary: string;
  /** Whether selection actually narrowed the set (false = everything was sent, no ranking needed). */
  narrowed: boolean;
  /**
   * Phase 2 (Smarter Context) — plain-language reason each primary file was
   * picked: keyword relevance to the request, or pulled in as a direct
   * dependency of a keyword match. Empty when narrowed is false (everything
   * was sent, no ranking happened so there's nothing to explain).
   */
  reasons: Record<string, string>;
}

/** Below this file count, sending everything is already cheap — skip ranking overhead entirely. */
const SMALL_PROJECT_THRESHOLD = 14;

function tokenize(query: string): string[] {
  return Array.from(new Set(query.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2)));
}

function scoreEntry(terms: string[], entry: FileIndexEntry): number {
  if (terms.length === 0) return 0;
  const path = entry.path.toLowerCase();
  const hay = `${entry.purpose} ${entry.exports.join(" ")} ${entry.routes.join(" ")}`.toLowerCase();
  let score = 0;
  for (const t of terms) {
    if (path.includes(t)) score += 3;
    else if (hay.includes(t)) score += 1;
  }
  return score;
}

/** Best-effort match from an import specifier ("./Foo", "@/lib/bar") to a real project path. */
function resolveDep(spec: string, allPaths: string[]): string | undefined {
  const cleaned = spec.replace(/^\.\.?\//, "").replace(/^@\//, "");
  return allPaths.find((p) => {
    const noExt = p.replace(/\.(tsx?|jsx?|css)$/, "");
    return p.endsWith(cleaned) || noExt.endsWith(cleaned) || p.includes(`/${cleaned}`) || p === cleaned;
  });
}

/* Tiny in-memory memo — avoids recomputing the same (project, index version,
 * query) selection twice in a row (e.g. a retry of the same message). Not
 * persisted; it's a same-session speed-up, not a correctness requirement. */
const lastSelection = new Map<string, ContextSelection>();

/**
 * Ranks and selects the files most relevant to `query`, plus their direct
 * local dependencies. Falls back to sending everything when the project is
 * small, the index is missing, or nothing scores above zero (safer than
 * risking a false negative on a real request).
 */
export function selectRelevantContext(
  files: ProjectFile[],
  index: ProjectIndex | undefined,
  query: string,
  projectId: string,
  maxFiles = 18,
): ContextSelection {
  if (!index || files.length <= SMALL_PROJECT_THRESHOLD) {
    return { primary: files, omittedSummary: "", narrowed: false, reasons: {} };
  }
  const cacheKey = `${projectId}::${index.updatedAt}::${query.trim().toLowerCase()}::${files.length}`;
  const cached = lastSelection.get(cacheKey);
  if (cached) return cached;

  const terms = tokenize(query);
  const allPaths = files.map((f) => f.path);
  const scored = files
    .map((f) => ({ file: f, score: scoreEntry(terms, index.files[f.path] ?? { path: f.path, hash: "", purpose: "", exports: [], dependsOn: [], routes: [], updatedAt: 0 }) }))
    .sort((a, b) => b.score - a.score);

  const top = scored.filter((s) => s.score > 0).slice(0, maxFiles);
  if (top.length === 0) {
    const fallback: ContextSelection = { primary: files, omittedSummary: "", narrowed: false, reasons: {} };
    lastSelection.set(cacheKey, fallback);
    return fallback;
  }

  // Phase 2: record WHY each file was pulled in — a direct keyword match on
  // its path/purpose/exports/routes, vs. only pulled in because a match
  // depends on it. Plain-language, not just "the filename matched".
  const reasons: Record<string, string> = {};
  for (const s of top) {
    const matchedTerms = terms.filter((t) => s.file.path.toLowerCase().includes(t));
    reasons[s.file.path] = matchedTerms.length > 0
      ? `matches "${matchedTerms.join(", ")}" in this request`
      : "relevant by purpose/exports to this request";
  }

  const selectedPaths = new Set(top.map((s) => s.file.path));
  for (const s of top) {
    const entry = index.files[s.file.path];
    if (!entry) continue;
    for (const dep of entry.dependsOn) {
      if (selectedPaths.size >= maxFiles + 10) break;
      const resolved = resolveDep(dep, allPaths);
      if (resolved && !selectedPaths.has(resolved)) {
        selectedPaths.add(resolved);
        reasons[resolved] = `pulled in because ${s.file.path} depends on it`;
      }
    }
  }

  // CT-2 (Phase 2 gap): the plan explicitly promises reasons cover "which related
  // APIs or database pieces are involved", not just filename/dependency matches.
  // Surface that directly: any selected file classified as backend/database/external
  // gets that called out, and other selected files that DEPEND ON one get an explicit
  // cross-reference instead of only the generic "depends on it" reason above.
  const roleByPath = new Map<string, string>();
  for (const f of files) {
    roleByPath.set(f.path, classifyFileRole(f.path, index.files[f.path]));
  }
  for (const s of top) {
    const role = roleByPath.get(s.file.path);
    if (role === "database" || role === "backend" || role === "external") {
      const label = ROLE_LABEL_EXPORT[role as keyof typeof ROLE_LABEL_EXPORT] ?? role;
      reasons[s.file.path] = `${reasons[s.file.path] ?? "relevant to this request"} — also a ${label} piece involved in this change`;
    }
    const entry = index.files[s.file.path];
    for (const dep of entry?.dependsOn ?? []) {
      const resolved = resolveDep(dep, allPaths);
      const depRole = resolved ? roleByPath.get(resolved) : undefined;
      if (resolved && selectedPaths.has(resolved) && (depRole === "database" || depRole === "backend" || depRole === "external")) {
        const label = ROLE_LABEL_EXPORT[depRole as keyof typeof ROLE_LABEL_EXPORT] ?? depRole;
        reasons[resolved] = `${reasons[resolved] ?? "pulled in as a dependency"} — the ${label} piece ${s.file.path} relies on`;
      }
    }
  }

  const primary = files.filter((f) => selectedPaths.has(f.path));
  const omitted = files.filter((f) => !selectedPaths.has(f.path));
  const omittedSummary =
    omitted.length > 0
      ? omitted
          .map((f) => {
            const e = index.files[f.path];
            return `- ${f.path}${e ? ` — ${e.purpose}` : ""}`;
          })
          .join("\n")
      : "";
  const result: ContextSelection = { primary, omittedSummary, narrowed: true, reasons };
  lastSelection.set(cacheKey, result);
  // Keep the memo small — this is a per-session speed-up, not a store.
  if (lastSelection.size > 40) {
    const firstKey = lastSelection.keys().next().value;
    if (firstKey) lastSelection.delete(firstKey);
  }
  return result;
}
