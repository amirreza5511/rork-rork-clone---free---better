/**
 * AUN Website Sprint — Section 18 (Completion Standard).
 *
 * The single, real, evidence-aggregating gate for a website build: reuses
 * (never duplicates) every already-CLOSED verdict this sprint has built —
 * Section 9's route verification, Section 10's browser-level static
 * aggregate (which itself folds in Sections 3/5/6/7), Section 13's
 * content/brand gate, Section 14's performance engineering, and Section 15's
 * security/reliability check — plus the already-CLOSED base
 * `completionGate.ts` from the Critical Reliability Sprint. A website build
 * may only be reported Done/Fixed/Completed/Verified when every one of these
 * real checks passes; any single failure blocks the claim with a concrete,
 * named reason.
 */
import { evaluateCompletionClaim, type CompletionEvidence, type CompletionGateVerdict } from "@/lib/completionGate";
import { verifyMultiPageRoutes, type RouteVerificationResult } from "@/lib/websiteRouteVerification";
import { verifyBrowserLevelReadiness, type AggregateBrowserVerdict } from "@/lib/websiteBrowserVerification";
import { evaluateContentBrandDirection, type ContentBrandVerdict } from "@/lib/websiteContentBrandDirection";
import { evaluateWebsitePerformance, type PerformanceEngineeringVerdict } from "@/lib/websitePerformanceEngineering";
import { evaluateWebsiteSecurity, type WebsiteSecurityVerdict } from "@/lib/websiteSecurityReliability";
import type { WebsitePlan } from "@/lib/websitePlanningEngine";
import type { WebsiteProjectUnderstanding } from "@/lib/websiteProjectUnderstanding";
import type { ProjectFile } from "@/lib/buildProjects";

export interface WebsiteCompletionVerdict {
  base: CompletionGateVerdict;
  routes: RouteVerificationResult;
  browser: AggregateBrowserVerdict;
  content: ContentBrandVerdict;
  performance: PerformanceEngineeringVerdict;
  security: WebsiteSecurityVerdict;
  allowed: boolean;
  reasons: string[];
}

/**
 * The real, single completion gate for a website build — every reason a
 * claim is blocked is concrete and traceable to one of this sprint's
 * already-CLOSED checks, never a vague "not sure yet".
 */
export function evaluateWebsiteCompletion(
  baseEvidence: CompletionEvidence,
  userText: string,
  plan: WebsitePlan | null,
  files: ProjectFile[],
  allPaths: string[],
  understanding?: WebsiteProjectUnderstanding | null,
): WebsiteCompletionVerdict {
  const base = evaluateCompletionClaim(baseEvidence);
  const routes = verifyMultiPageRoutes(plan, files, baseEvidence.functional ?? null);
  const browser = verifyBrowserLevelReadiness(files, baseEvidence.functional ?? null, allPaths);
  const content = evaluateContentBrandDirection(userText, files, plan, understanding);
  const performance = evaluateWebsitePerformance(files);
  const security = evaluateWebsiteSecurity(files);

  const reasons = [...base.reasons];
  if (!routes.passed) reasons.push(routes.note);
  if (!browser.passed) reasons.push(browser.note);
  if (content.blocksCompletion) reasons.push("placeholder/generic copy is present and was not explicitly allowed as a prototype");
  if (!performance.passed) reasons.push(performance.note);
  if (!security.passed) reasons.push(security.note);

  return { base, routes, browser, content, performance, security, allowed: reasons.length === 0, reasons };
}

/** Builds the mandatory system-prompt instruction — the website-specific escalation of the base completion gate. */
export function buildWebsiteCompletionInstruction(verdict: WebsiteCompletionVerdict): string {
  if (verdict.allowed) {
    return "WEBSITE COMPLETION STANDARD: every real check (routes, browser-level static aggregate, content/brand, performance, security) passed — a Done/Verified claim is genuinely earned, but still state exactly what evidence backs it, and hold yourself to: would a senior design and engineering team confidently deliver this to a paying client?";
  }
  return `WEBSITE COMPLETION STANDARD — DO NOT claim Done/Fixed/Completed/Verified. Real evidence blocks it:\n${verdict.reasons.map((r) => `- ${r}`).join("\n")}`;
}
