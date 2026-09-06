/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Sections 21/22/23 —
 * Documentation Engine / Documentation Index / Documentation Retrieval.
 *
 * Honest scope: this is an INTERNAL documentation engine over the project's
 * own markdown files (README.md, docs/**\/*.md) — it does not replace or
 * duplicate the curated external MCP docs servers (Context7, DeepWiki,
 * Microsoft Learn, Astro Docs) already connectable via mcp.ts, which remain
 * the real path for EXTERNAL library documentation. This closes the real,
 * previously-stated gap that the app had no queryable index of its OWN
 * project documentation.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import { semanticBonus } from "@/lib/semanticMatch";

export interface DocEntry {
  path: string;
  heading: string;
  content: string;
}

/** Splits a markdown file into heading-anchored sections. Never throws. */
function splitIntoSections(path: string, content: string): DocEntry[] {
  const lines = content.split("\n");
  const sections: DocEntry[] = [];
  let currentHeading = path;
  let buffer: string[] = [];
  const flush = () => {
    const text = buffer.join("\n").trim();
    if (text) sections.push({ path, heading: currentHeading, content: text });
    buffer = [];
  };
  for (const line of lines) {
    const match = /^#{1,6}\s+(.+)$/.exec(line);
    if (match) {
      flush();
      currentHeading = match[1].trim();
    } else {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

/** Builds a queryable index of every markdown doc in the project. Section 21/22. */
export function buildDocsIndex(files: ProjectFile[]): DocEntry[] {
  const index: DocEntry[] = [];
  for (const f of files) {
    if (!/\.mdx?$/i.test(f.path)) continue;
    index.push(...splitIntoSections(f.path, f.content));
  }
  return index;
}

export interface DocHit {
  path: string;
  heading: string;
  snippet: string;
  reason: string;
}

/** Retrieves the most relevant doc sections for a query. Section 23. Literal match first, semantic bonus as a fallback signal. */
export function queryDocs(index: DocEntry[], query: string, maxResults = 5): DocHit[] {
  const q = query.trim();
  if (!q || index.length === 0) return [];
  const ql = q.toLowerCase();
  const queryTokens = new Set(ql.split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
  const scored: { entry: DocEntry; score: number; reason: string }[] = [];
  for (const entry of index) {
    const haystack = `${entry.heading} ${entry.content}`.toLowerCase();
    if (haystack.includes(ql)) {
      scored.push({ entry, score: 10, reason: "literal match" });
      continue;
    }
    const bonus = semanticBonus(haystack, queryTokens, ql);
    if (bonus >= 0.5) scored.push({ entry, score: bonus, reason: "semantic match" });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxResults).map(({ entry, reason }) => ({
    path: entry.path,
    heading: entry.heading,
    snippet: entry.content.slice(0, 240).replace(/\s+/g, " ").trim(),
    reason,
  }));
}

/** Formats doc hits as a compact block for a tool result message. */
export function formatDocHits(hits: DocHit[], query: string): string {
  if (hits.length === 0) return `No project documentation found for "${query}".`;
  return `Found ${hits.length} doc section(s) for "${query}":\n${hits
    .map((h) => `- ${h.path} § ${h.heading} (${h.reason})\n  "${h.snippet}"`)
    .join("\n")}`;
}
