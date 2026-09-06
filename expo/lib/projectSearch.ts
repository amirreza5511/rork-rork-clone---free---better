/**
 * Phase 9 (mobile mirror) — real project search as a callable tool, built on
 * the Phase 7 index and running through the same tool-call mechanism as MCP
 * and agent delegation. Matches filenames, index metadata (purpose/exports),
 * and raw file text.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import type { ProjectIndex } from "@/lib/projectIndex";
import { semanticBonus } from "@/lib/semanticMatch";

export interface SearchHit {
  path: string;
  reason: string;
  snippet?: string;
}

function findSnippet(content: string, query: string): string | undefined {
  const idx = content.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return undefined;
  const start = Math.max(0, idx - 60);
  const end = Math.min(content.length, idx + query.length + 60);
  return `${start > 0 ? "…" : ""}${content.slice(start, end).replace(/\s+/g, " ").trim()}${end < content.length ? "…" : ""}`;
}

/**
 * Searches filenames, index metadata, and raw file content for `query`.
 * Never throws.
 *
 * AUN2 Phase 3, Sections 24/25/26 (Semantic Documentation/Code/Repository
 * Search) — before this, `semanticMatch.ts`'s meaning-based scoring
 * (concept groups + trigram similarity) was only wired into memory recall,
 * NOT into this project search, a real stated gap from the first audit
 * pass. This now applies the SAME semantic bonus to files that don't
 * literally contain the query text, so a paraphrased search ("signin"
 * matching a file about "login") can surface a real semantic hit instead
 * of nothing — additive only, never replacing the literal matches above,
 * which are always tried first and are always more precise.
 */
export function searchProject(files: ProjectFile[], index: ProjectIndex | undefined, query: string, maxResults = 12): SearchHit[] {
  const q = query.trim();
  if (!q) return [];
  const ql = q.toLowerCase();
  const hits: SearchHit[] = [];
  const queryTokens = new Set(ql.split(/[^a-z0-9]+/).filter((w) => w.length >= 3));

  for (const f of files) {
    if (hits.length >= maxResults) break;
    const entry = index?.files[f.path];
    if (f.path.toLowerCase().includes(ql)) {
      hits.push({ path: f.path, reason: "filename match" });
      continue;
    }
    if (entry?.exports.some((e) => e.toLowerCase().includes(ql))) {
      hits.push({ path: f.path, reason: `exports match: ${entry.exports.filter((e) => e.toLowerCase().includes(ql)).join(", ")}` });
      continue;
    }
    if (entry?.purpose.toLowerCase().includes(ql)) {
      hits.push({ path: f.path, reason: `purpose match: ${entry.purpose}` });
      continue;
    }
    const snippet = findSnippet(f.content, q);
    if (snippet) {
      hits.push({ path: f.path, reason: "text match", snippet });
      continue;
    }
    if (entry && queryTokens.size > 0) {
      const bonus = semanticBonus(`${entry.purpose} ${entry.exports.join(" ")}`, queryTokens, ql);
      if (bonus >= 0.5) {
        hits.push({ path: f.path, reason: `semantic match (related meaning, no literal text match)` });
      }
    }
  }
  return hits;
}

/** Formats hits as a compact block for a tool result message. Honestly notes when results were capped (large project, broad query). */
export function formatSearchHits(hits: SearchHit[], query: string, maxResults = 12): string {
  if (hits.length === 0) return `No matches found in the project for "${query}".`;
  const capNote = hits.length >= maxResults ? ` (capped at ${maxResults} — there may be more; narrow the query for a fuller list)` : "";
  return `Found ${hits.length} match(es) for "${query}"${capNote}:\n${hits
    .map((h) => `- ${h.path} (${h.reason})${h.snippet ? `\n  "${h.snippet}"` : ""}`)
    .join("\n")}`;
}
