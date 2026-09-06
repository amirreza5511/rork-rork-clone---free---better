/**
 * AUN2 Phase 4 (Autonomous Research Engine), Section 1 — Research Runtime.
 *
 * The one real execution engine every research-classified tool call is
 * routed through. Reuse-not-rebuild: this orchestrates Phase 3's
 * `toolResearch.ts` classification plus this phase's own new modules
 * (planner, citations, credibility, aggregation, contradiction detection,
 * memory, synthesis, and now the Section 6-15 source-specific extractors)
 * — it never re-implements any of them, only sequences their real outputs
 * into one note appended to the tool result.
 */
import { extractCitations } from "@/lib/citationEngine";
import { rankSourceCredibility } from "@/lib/sourceCredibility";
import { aggregateEvidence } from "@/lib/evidenceAggregation";
import { detectContradictions } from "@/lib/contradictionDetection";
import { synthesizeResearchNote } from "@/lib/knowledgeSynthesis";
import { planResearch, formatResearchPlan } from "@/lib/researchPlanner";
import { findPriorResearch, recordResearch, formatPriorResearchNote } from "@/lib/researchMemory";
import {
  extractGithubReferences, formatGithubReferences,
  extractApiBehaviorSignals, formatApiBehaviorSignals,
  extractSdkMentions, formatSdkMentions,
  scanPackageResearchSignals, formatPackageResearchSignals,
} from "@/lib/githubApiSdkPackageResearch";
import { investigateError, formatErrorInvestigation } from "@/lib/stackTraceErrorResearch";
import {
  extractCommunitySignals, formatCommunitySignals,
  extractStandardsReferences, formatStandardsReferences,
} from "@/lib/communityStandardsResearch";
import {
  parseReleaseNotes, formatReleaseNotes,
  checkVersionCompatibility, formatVersionCompatibility,
} from "@/lib/releaseVersionResearch";
import type { ExternalDependency } from "@/lib/dependencyIntelligence";

export interface ResearchRunInput {
  query: string;
  rawOutput: string;
  projectId?: string;
  /**
   * Sections 9/15 — the project's own declared dependencies (from the
   * already-CLOSED Project Brain `dependencyIntelligence.ts` model), passed
   * in by the caller when available. Optional: when omitted, the
   * package-risk and version-compatibility checks simply find nothing,
   * rather than failing.
   */
  declaredDependencies?: ExternalDependency[];
}

/**
 * Runs the full research pipeline over one real research call's output and
 * returns a compact note to append to the tool result. Never throws —
 * memory lookups are best-effort so a storage hiccup never blocks a real
 * research answer from reaching the user.
 */
export async function runResearchPipeline(input: ResearchRunInput): Promise<string> {
  const plan = planResearch(input.query);
  const citations = extractCitations(input.rawOutput);
  const ranked = rankSourceCredibility(citations);
  const evidence = aggregateEvidence(ranked);
  const contradiction = detectContradictions({ output: input.rawOutput });
  const synthesis = synthesizeResearchNote(evidence, contradiction);

  // Sections 6-15 — source-specific research extractors, all over the same
  // already-real citations/rawOutput, never a second network call.
  const domainSet = new Set(ranked.map((c) => c.domain));
  const mentionsDomain = (d: string) => [...domainSet].some((existing) => existing.includes(d));
  const githubNote = formatGithubReferences(extractGithubReferences(ranked));
  const apiNote = formatApiBehaviorSignals(extractApiBehaviorSignals(input.rawOutput));
  const sdkNote = formatSdkMentions(extractSdkMentions(input.rawOutput));
  const declared = input.declaredDependencies ?? [];
  const packageNote = formatPackageResearchSignals(scanPackageResearchSignals(input.rawOutput, declared.map((d) => d.name)));
  const errorNote = formatErrorInvestigation(investigateError(input.rawOutput));
  const communityNote = formatCommunitySignals(extractCommunitySignals(input.rawOutput, mentionsDomain));
  const officialStandardsDomains = ranked.filter((c) => c.tier === "official" && (c.domain.includes("w3.org") || c.domain.includes("ietf.org"))).map((c) => c.domain);
  const standardsNote = formatStandardsReferences(extractStandardsReferences(input.rawOutput, officialStandardsDomains));
  const releaseNote = formatReleaseNotes(parseReleaseNotes(input.rawOutput));
  const versionNote = formatVersionCompatibility(checkVersionCompatibility(input.rawOutput, declared));

  let priorNote = "";
  if (input.projectId) {
    const prior = await findPriorResearch(input.projectId, input.query);
    priorNote = formatPriorResearchNote(prior);
    await recordResearch(input.projectId, input.query, input.rawOutput);
  }

  return [
    formatResearchPlan(plan),
    synthesis,
    githubNote,
    apiNote,
    sdkNote,
    packageNote,
    errorNote,
    communityNote,
    standardsNote,
    releaseNote,
    versionNote,
    priorNote,
  ].filter(Boolean).join("\n");
}
