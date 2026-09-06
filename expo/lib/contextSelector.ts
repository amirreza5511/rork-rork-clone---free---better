/**
 * Phase 8 (mobile mirror) — pick only the relevant context for a request
 * instead of always dumping every file. Same approach as web's
 * lib/contextSelector.ts: rank files by keyword overlap with the Phase 7
 * index (purpose/exports), pull in direct dependencies of top matches, and
 * fall back to sending everything for small projects or when nothing
 * scores above zero — so nothing critical is ever silently dropped.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import type { FileIndexEntry, ProjectIndex } from "@/lib/projectIndex";
import { classifyFileRole, ROLE_LABEL_EXPORT } from "@/lib/architectureModel";

export interface ContextSelection {
  primary: ProjectFile[];
  omittedSummary: string;
  narrowed: boolean;
  /** Phase 2 (Smarter Context, mobile mirror) — why each primary file was picked. */
  reasons: Record<string, string>;
}

const SMALL_PROJECT_THRESHOLD = 14;

function tokenize(query: string): string[] {
  return Array.from(new Set(query.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2)));
}

function scoreEntry(terms: string[], entry: FileIndexEntry): number {
  if (terms.length === 0) return 0;
  const path = entry.path.toLowerCase();
  const hay = `${entry.purpose} ${entry.exports.join(" ")}`.toLowerCase();
  let score = 0;
  for (const t of terms) {
    if (path.includes(t)) score += 3;
    else if (hay.includes(t)) score += 1;
  }
  return score;
}

const lastSelection = new Map<string, ContextSelection>();

/**
 * Ranks and selects the files most relevant to `query`, plus their
 * detected local relations. Falls back to sending everything for small
 * projects, a missing index, or when nothing scores above zero.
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
  const scored = files
    .map((f) => ({ file: f, score: scoreEntry(terms, index.files[f.path] ?? { path: f.path, hash: "", purpose: "", exports: [], dependsOn: [], updatedAt: 0 }) }))
    .sort((a, b) => b.score - a.score);

  const top = scored.filter((s) => s.score > 0).slice(0, maxFiles);
  if (top.length === 0) {
    const fallback: ContextSelection = { primary: files, omittedSummary: "", narrowed: false, reasons: {} };
    lastSelection.set(cacheKey, fallback);
    return fallback;
  }

  // Phase 2 (mobile mirror): plain-language reason each file was pulled in.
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
      if (files.some((f) => f.path === dep) && !selectedPaths.has(dep)) {
        selectedPaths.add(dep);
        reasons[dep] = `pulled in because ${s.file.path} depends on it`;
      }
    }
  }

  // CT-2 (Phase 2 gap, mobile mirror): surface which related APIs/database pieces
  // are involved, not just filename/dependency matches — mirrors web's contextSelector.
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
      const depRole = selectedPaths.has(dep) ? roleByPath.get(dep) : undefined;
      if (depRole === "database" || depRole === "backend" || depRole === "external") {
        const label = ROLE_LABEL_EXPORT[depRole as keyof typeof ROLE_LABEL_EXPORT] ?? depRole;
        reasons[dep] = `${reasons[dep] ?? "pulled in as a dependency"} — the ${label} piece ${s.file.path} relies on`;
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
  if (lastSelection.size > 40) {
    const firstKey = lastSelection.keys().next().value;
    if (firstKey) lastSelection.delete(firstKey);
  }
  return result;
}
