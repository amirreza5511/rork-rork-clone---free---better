/**
 * AUN2 Phase 4 (Autonomous Research Engine), Section 18 — Evidence
 * Aggregation.
 *
 * Combines citations found across possibly multiple research calls in the
 * SAME request/project into one deduplicated list, keyed by domain, so
 * repeated mentions of the same source across rounds collapse into one
 * evidence entry instead of being reported N times.
 */
import type { RankedCitation } from "@/lib/sourceCredibility";

export interface AggregatedEvidence {
  domain: string;
  tier: RankedCitation["tier"];
  urls: string[];
  mentionCount: number;
}

/** Merges ranked citations (possibly from several calls) into one per-domain evidence list. */
export function aggregateEvidence(...batches: RankedCitation[][]): AggregatedEvidence[] {
  const byDomain = new Map<string, AggregatedEvidence>();
  for (const batch of batches) {
    for (const c of batch) {
      const existing = byDomain.get(c.domain);
      if (existing) {
        if (!existing.urls.includes(c.url)) existing.urls.push(c.url);
        existing.mentionCount += 1;
      } else {
        byDomain.set(c.domain, { domain: c.domain, tier: c.tier, urls: [c.url], mentionCount: 1 });
      }
    }
  }
  return [...byDomain.values()];
}

export function formatAggregatedEvidence(evidence: AggregatedEvidence[]): string {
  if (evidence.length === 0) return "";
  return `Evidence gathered (${evidence.length} distinct source${evidence.length === 1 ? "" : "s"}): ${evidence
    .map((e) => `${e.domain}${e.mentionCount > 1 ? ` x${e.mentionCount}` : ""}`)
    .join(", ")}`;
}
