/**
 * Phase 7, Section 2 — Unified Verification Pipeline. Web mirror of
 * expo/lib/verificationPipeline.ts — identical logic and ordering.
 */
import { classifyVerification, formatVerification, type VerificationEvidence, type VerificationVerdict } from "@/lib/buildVerification";
import { verifyFileFunctionality, type FileFunctionalReport } from "@/lib/functionalVerification";
import { verifyAllDomains, formatDomainVerdicts, type DomainVerdict } from "@/lib/verificationDomains";
import { evaluateCompletionClaim, type CompletionGateVerdict } from "@/lib/completionGate";
import { detectRegressions, recordVerdicts, type RegressionFinding } from "@/lib/verificationOps";
import type { ProjectFile } from "@/lib/types";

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
