/**
 * Phase 9 — real project search as a callable tool, built on the Phase 7
 * index and running through the same multi-tool-call mechanism as MCP/web
 * search (Phase 6). Matches filenames, index metadata (purpose/exports/
 * routes), and raw file text, so the assistant can find a real symbol or
 * string across the whole project instead of guessing which file to open.
 */
import type { ProjectFile } from "@/lib/types";
import type { ProjectIndex } from "@/lib/projectIndex";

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
 * Never throws — worst case returns an empty array. Caps results so a
 * broad query can't flood the model's context.
 */
export function searchProject(files: ProjectFile[], index: ProjectIndex | undefined, query: string, maxResults = 12): SearchHit[] {
  const q = query.trim();
  if (!q) return [];
  const ql = q.toLowerCase();
  const hits: SearchHit[] = [];

  for (const f of files) {
    // Phase 23: honestly capped, not silently — formatSearchHits reports
    // when the real match count could exceed what's shown.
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
    if (entry?.routes.some((r) => r.toLowerCase().includes(ql))) {
      hits.push({ path: f.path, reason: `route match: ${entry.routes.filter((r) => r.toLowerCase().includes(ql)).join(", ")}` });
      continue;
    }
    if (entry?.purpose.toLowerCase().includes(ql)) {
      hits.push({ path: f.path, reason: `purpose match: ${entry.purpose}` });
      continue;
    }
    const snippet = findSnippet(f.content, q);
    if (snippet) {
      hits.push({ path: f.path, reason: "text match", snippet });
    }
  }
  return hits;
}

/** Formats hits as a compact block for a tool result message. Honestly notes when results were capped, since a broad query on a large project can have more real matches than are shown. */
export function formatSearchHits(hits: SearchHit[], query: string, maxResults = 12): string {
  if (hits.length === 0) return `No matches found in the project for "${query}".`;
  const capNote = hits.length >= maxResults ? ` (capped at ${maxResults} — there may be more; narrow the query for a fuller list)` : "";
  return `Found ${hits.length} match(es) for "${query}"${capNote}:\n${hits
    .map((h) => `- ${h.path} (${h.reason})${h.snippet ? `\n  "${h.snippet}"` : ""}`)
    .join("\n")}`;
}
