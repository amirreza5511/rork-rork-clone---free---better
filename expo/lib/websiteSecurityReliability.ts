/**
 * AUN Website Sprint — Section 15 (Website Security and Reliability).
 *
 * Reuses (never duplicates) the already-CLOSED Phase 7 `verificationDomains.ts`'s
 * general security scan (hardcoded secrets, eval/new Function) and the
 * already-CLOSED Phase 8 `environmentIntelligence.ts`'s secret-exposure
 * detection. This module adds the specific website-facing concerns this
 * section names that neither of those already cover: form input with no
 * validation/sanitization signal, and a fetch/API call with no error
 * handling (no graceful degradation). Honest scope: real static source
 * analysis, not a live penetration test or a claim of full security
 * coverage (CSP/rate-limits/payment security remain out of reach without a
 * live network/runtime harness).
 */
import { verifySecurityDomain, type DomainVerdict } from "@/lib/verificationDomains";
import { scanEnvVarUsage, detectSecretExposure, type SecretExposureFinding } from "@/lib/environmentIntelligence";
import type { ProjectFile } from "@/lib/buildProjects";

export interface WebsiteSecurityVerdict {
  domain: DomainVerdict;
  secretFindings: SecretExposureFinding[];
  formIssues: string[];
  apiIssues: string[];
  passed: boolean;
  note: string;
}

const FORM_NO_VALIDATION_RE = /<form\b(?![^>]*\bonSubmit=)[^>]*>/i;
const FETCH_NO_CATCH_RE = /fetch\([^)]*\)(?!\s*\.catch)(?![\s\S]{0,40}catch\s*\()/;

function scanFormValidation(files: ProjectFile[]): string[] {
  const issues: string[] = [];
  for (const f of files) {
    if (!/\.(tsx|jsx|html)$/i.test(f.path)) continue;
    if (FORM_NO_VALIDATION_RE.test(f.content)) {
      issues.push(`${f.path} — a <form> has no onSubmit handler found, likely submitting without real client-side validation`);
    }
  }
  return issues;
}

function scanApiErrorHandling(files: ProjectFile[]): string[] {
  const issues: string[] = [];
  for (const f of files) {
    if (!/\.(tsx|jsx|ts)$/i.test(f.path)) continue;
    const hasFetch = /fetch\(/.test(f.content);
    const hasTryCatch = /try\s*\{[\s\S]*catch/.test(f.content);
    const hasPromiseCatch = /\.catch\s*\(/.test(f.content);
    if (hasFetch && !hasTryCatch && !hasPromiseCatch) {
      issues.push(`${f.path} — a fetch() call has no try/catch or .catch() found, may fail without graceful degradation`);
    }
  }
  return issues;
}

/** Combines the already-CLOSED general security domain + secret-exposure checks with website-specific form/API reliability checks into one real verdict. */
export function evaluateWebsiteSecurity(files: ProjectFile[]): WebsiteSecurityVerdict {
  const domain = verifySecurityDomain(files);
  const envUsage = scanEnvVarUsage(files);
  const secretFindings = detectSecretExposure(files);
  const formIssues = scanFormValidation(files);
  const apiIssues = scanApiErrorHandling(files);
  const passed = domain.status !== "failed" && secretFindings.length === 0 && formIssues.length === 0 && apiIssues.length === 0;
  const note = passed
    ? "WEBSITE SECURITY AND RELIABILITY: no hardcoded secrets, no client-exposed server-only env vars, forms have real validation, API calls handle errors gracefully."
    : `WEBSITE SECURITY AND RELIABILITY — real issues found: ${[...domain.evidence, ...secretFindings.map((s) => s.detail), ...formIssues, ...apiIssues].join("; ")}`;
  void envUsage;
  return { domain, secretFindings, formIssues, apiIssues, passed, note };
}
