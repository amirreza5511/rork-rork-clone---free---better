/**
 * AUN2 Phase 4 (Autonomous Research Engine), Section 21 — Knowledge
 * Synthesis.
 *
 * The final step of the research pipeline: turns the real outputs of
 * Sections 16-19 (credibility, citations, aggregated evidence,
 * contradiction findings) into one compact, human-readable block appended
 * to a research tool's result — never inventing a conclusion, only
 * summarizing what was actually found.
 */
import type { AggregatedEvidence } from "@/lib/evidenceAggregation";
import type { ContradictionFinding } from "@/lib/contradictionDetection";

export function synthesizeResearchNote(evidence: AggregatedEvidence[], contradiction: ContradictionFinding): string {
  const lines: string[] = [];
  if (evidence.length > 0) {
    const topTier = evidence.some((e) => e.tier === "official") ? "official" : evidence.some((e) => e.tier === "hosting") ? "hosting/registry" : "community";
    lines.push(`[research synthesis: ${evidence.length} source(s) checked, highest tier reached: ${topTier}]`);
  }
  if (contradiction.found) lines.push(`⚠ ${contradiction.detail}`);
  return lines.join("\n");
}
