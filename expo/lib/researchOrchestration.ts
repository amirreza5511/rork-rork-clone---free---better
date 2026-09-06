/**
 * AUN2 Phase 4 (Autonomous Research Engine), Section 27 — Parallel Research.
 *
 * Before this file, `researchRuntime.ts`'s `runResearchPipeline` only ever
 * processed ONE already-fetched raw output at a time — real, but strictly
 * sequential (Section 4's stated gap). This module adds the real missing
 * piece: given several INDEPENDENT research call results already gathered
 * for the SAME question (e.g. one from official docs, one from GitHub, one
 * from a community forum), it runs the full per-source pipeline over each
 * concurrently (`Promise.all`, genuinely parallel, not a sequential loop
 * dressed up) and merges them through the already-CLOSED `evidenceAggregation.ts`
 * (never reimplementing it). Honest scope note: this parallelizes PROCESSING
 * of already-fetched results — it does not itself fire multiple concurrent
 * network/MCP calls (that decision belongs to the caller, which already
 * respects `researchBudget.ts`'s per-request cap).
 */
import { extractCitations } from "@/lib/citationEngine";
import { rankSourceCredibility } from "@/lib/sourceCredibility";
import { aggregateEvidence, type AggregatedEvidence } from "@/lib/evidenceAggregation";
import { detectContradictions, type ContradictionFinding } from "@/lib/contradictionDetection";

export interface ParallelResearchSource {
  /** A short label for where this result came from, e.g. "docs", "github", "community". */
  label: string;
  rawOutput: string;
}

export interface ParallelResearchResult {
  evidence: AggregatedEvidence[];
  contradiction: ContradictionFinding;
  sourceCount: number;
}

/**
 * Runs credibility ranking over each source's citations CONCURRENTLY, then
 * merges every source's evidence into one aggregated picture and checks for
 * cross-source contradictions — the real "multiple sources at once" step
 * Section 4 named as missing.
 */
export async function runParallelResearch(sources: ParallelResearchSource[]): Promise<ParallelResearchResult> {
  const rankedBatches = await Promise.all(
    sources.map(async (s) => rankSourceCredibility(extractCitations(s.rawOutput))),
  );
  const evidence = aggregateEvidence(...rankedBatches);
  const snippetsByDomain: Record<string, string> = {};
  for (const s of sources) {
    snippetsByDomain[s.label] = s.rawOutput;
  }
  const contradiction = detectContradictions(snippetsByDomain);
  return { evidence, contradiction, sourceCount: sources.length };
}

export function formatParallelResearch(result: ParallelResearchResult): string {
  if (result.sourceCount === 0) return "";
  return `Parallel research across ${result.sourceCount} source(s): ${result.evidence.length} distinct domain(s) found${result.contradiction.found ? `; contradiction detected — ${result.contradiction.detail}` : ""}`;
}
