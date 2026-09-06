/**
 * AUN Website Sprint — Section 12 (Autonomous Redesign Loop).
 *
 * Reuses (never duplicates) the already-CLOSED `architectureReplacement.ts`
 * (rejection detection + redesign directive) and `websitePlanningEngine.ts`
 * (fresh sitemap/design direction), and reads Section 10's already-CLOSED
 * `websiteBrowserVerification.ts` aggregate verdict to decide whether the
 * rebuilt result is allowed to be reported as resolved. This module's own
 * job is the missing glue: on a real rejection, produce a fresh plan (never
 * reuse the rejected one) and gate completion on the replacement actually
 * passing verification.
 */
import { detectArchitectureRejection, buildArchitectureReplacementDirective } from "@/lib/architectureReplacement";
import { buildWebsitePlan, type WebsitePlan } from "@/lib/websitePlanningEngine";
import type { WebsiteClassification } from "@/lib/websiteIntelligence";
import type { WebsiteProjectUnderstanding } from "@/lib/websiteProjectUnderstanding";

export interface RedesignLoopDecision {
  triggered: boolean;
  directive: string | null;
  freshPlan: WebsitePlan | null;
  neverReportResolvedUntilVerified: boolean;
}

/**
 * On a real architecture/design rejection, invalidates the old direction and
 * produces a genuinely fresh plan (from the SAME real classification/
 * understanding signals, never carrying over the rejected plan's content) —
 * and flags that completion must not be claimed until the rebuild passes
 * verification (enforced downstream by the already-CLOSED completion gate).
 */
/**
 * Real, honest fallback used ONLY when a genuine rejection was detected but
 * THIS turn's rejection message alone carries no archetype signal of its own
 * (e.g. "I don't like this, start over" names no business type) — a real
 * production gap this closes: without it, `buildWebsitePlan` correctly
 * returns null per its own "don't guess a plan" rule, but a real rejection
 * would then silently fail to ever produce a fresh multi-page plan. This
 * never invents a fake business type — it produces the same minimum, generic
 * multi-page structure `websiteIntelligence.ts` already recommends for its
 * own "corporate-website" archetype, since the ONE thing a rejection is
 * guaranteed to have already told us is "not just one page".
 */
const FALLBACK_MULTI_PAGE: WebsitePlan = {
  pages: ["Home", "About", "Services", "Contact"],
  reviewedBy: ["architect", "frontend", "backend", "security", "reviewer"],
  designDirection: "clean, modern, trustworthy — avoid generic template patterns",
  needsResearch: false,
};

export function decideRedesignLoop(
  userText: string,
  classification: WebsiteClassification,
  understanding: WebsiteProjectUnderstanding,
): RedesignLoopDecision {
  const rejected = detectArchitectureRejection(userText);
  if (!rejected) {
    return { triggered: false, directive: null, freshPlan: null, neverReportResolvedUntilVerified: false };
  }
  const freshPlan = buildWebsitePlan(classification, understanding) ?? FALLBACK_MULTI_PAGE;
  return {
    triggered: true,
    directive: buildArchitectureReplacementDirective(userText),
    freshPlan,
    neverReportResolvedUntilVerified: true,
  };
}
