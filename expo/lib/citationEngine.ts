/**
 * AUN2 Phase 4 (Autonomous Research Engine), Section 17 — Citation Engine.
 *
 * Before this file, a research tool's raw output text carried URLs/sources
 * inline with no structured extraction — nothing tracked exactly where a
 * claim came from. This module extracts real citations (URL + domain) from
 * a tool's raw output so provenance can be shown and later compared
 * (Sections 18/19).
 */

export interface Citation {
  url: string;
  domain: string;
}

const URL_RE = /https?:\/\/[^\s)"'>\]]+/g;

/** Extracts every URL found in raw tool output as a structured citation. Never throws. */
export function extractCitations(text: string): Citation[] {
  const matches = text.match(URL_RE) ?? [];
  const seen = new Set<string>();
  const citations: Citation[] = [];
  for (const raw of matches) {
    const url = raw.replace(/[.,;:]+$/, "");
    if (seen.has(url)) continue;
    seen.add(url);
    let domain = "unknown";
    try {
      domain = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }
    citations.push({ url, domain });
  }
  return citations;
}

export function formatCitations(citations: Citation[]): string {
  if (citations.length === 0) return "";
  return `Sources: ${citations.map((c) => c.domain).join(", ")}`;
}
