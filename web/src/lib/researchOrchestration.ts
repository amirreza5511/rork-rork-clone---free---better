/**
 * AUN2 Phase 4 (Autonomous Research Engine), Section 27 — Parallel Research.
 * See expo/lib for the full header — logic is byte-identical.
 */
import { extractCitations } from "@/lib/citationEngine";
import { rankSourceCredibility } from "@/lib/sourceCredibility";
import { aggregateEvidence, type AggregatedEvidence } from "@/lib/evidenceAggregation";
import { detectContradictions, type ContradictionFinding } from "@/lib/contradictionDetection";

export interface ParallelResearchSource {
  label: string;
  rawOutput: string;
}

export interface ParallelResearchResult {
  evidence: AggregatedEvidence[];
  contradiction: ContradictionFinding;
  sourceCount: number;
}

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
