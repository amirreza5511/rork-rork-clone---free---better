/**
 * AUN2 Phase 4 (Autonomous Research Engine), Section 1 — Research Runtime.
 * See expo/lib for the full header — logic is byte-identical aside from the
 * ExternalDependency import path.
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
    const prior = findPriorResearch(input.projectId, input.query);
    priorNote = formatPriorResearchNote(prior);
    recordResearch(input.projectId, input.query, input.rawOutput);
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
