/**
 * Phase 7, Section 2 — Unified Verification Pipeline.
 *
 * The single canonical, ordered object every verification domain flows
 * through. This does NOT reimplement any check — it imports and sequences
 * the exact real functions Sections 1/3-12 already built and already wired
 * live (classifyVerification, verifyFileFunctionality, verifyAllDomains,
 * evaluateCompletionClaim) plus this phase's own Section 13/29/30 ops
 * (detectRegressions, recordVerdicts) — eliminating the need for any call
 * site to hand-assemble its own ad hoc sequence of these checks.
 *
 * Order (matches this phase's own section numbering, 1 -> 12 -> 6 -> 13/30):
 *   1. Build verification (classifyVerification)
 *   2. Functional verification (verifyFileFunctionality, if files given)
 *   3. Domain verification (verifyAllDomains: ui/api/db/perf/security/a11y)
 *   4. Acceptance/completion verdict (evaluateCompletionClaim)
 *   5. Regression check against a prior domain snapshot, if supplied
 *   6. Metrics recording (recordVerdicts) — always the last step
 */
import { classifyVerification, formatVerification, type VerificationEvidence, type VerificationVerdict } from "./buildVerification";
import { verifyFileFunctionality, type FileFunctionalReport } from "./functionalVerification";
import { verifyAllDomains, formatDomainVerdicts, type DomainVerdict } from "./verificationDomains";
import { evaluateCompletionClaim, type CompletionGateVerdict } from "./completionGate";
import { detectRegressions, recordVerdicts, type RegressionFinding } from "./verificationOps";
import type { ProjectFile } from "./buildProjects";

export interface PipelineInput {
  buildEvidence: VerificationEvidence;
  files: ProjectFile[];
  filesChanged?: boolean;
  priorDomainVerdicts?: DomainVerdict[];
}

export interface PipelineResult {
  build: VerificationVerdict;
  functional: FileFunctionalReport[];
  domains: DomainVerdict[];
  completion: CompletionGateVerdict;
  regressions: RegressionFinding[];
}

/** The one real ordered pipeline every verification-consuming call site should use. */
export function runVerificationPipeline(input: PipelineInput): PipelineResult {
  const build = classifyVerification(input.buildEvidence);

  const allPaths = input.files.map((f) => f.path);
  const functional = input.files
    .filter((f) => /\.(tsx|jsx|ts|js)$/.test(f.path))
    .map((f) => verifyFileFunctionality(f.path, f.content, allPaths));

  const domains = verifyAllDomains(input.files);

  const completion = evaluateCompletionClaim({
    build,
    functional,
    filesChanged: input.filesChanged,
  });

  const regressions = input.priorDomainVerdicts ? detectRegressions(input.priorDomainVerdicts, domains) : [];

  recordVerdicts(domains);

  return { build, functional, domains, completion, regressions };
}

/** Formats the full pipeline result for inclusion in a chat/assistant message. */
export function formatPipelineResult(result: PipelineResult): string {
  const parts: string[] = [formatVerification(result.build)];
  const domainNote = formatDomainVerdicts(result.domains);
  if (domainNote) parts.push(domainNote);
  if (!result.completion.allowed) {
    parts.push(`Completion not yet earned:\n${result.completion.reasons.map((r) => `- ${r}`).join("\n")}`);
  }
  if (result.regressions.length > 0) {
    parts.push(`⚠️ Regression detected:\n${result.regressions.map((r) => `- ${r.detail}`).join("\n")}`);
  }
  return parts.join("\n\n");
}
