/**
 * AUN Website Sprint — Section 13 (Professional Content and Brand Direction).
 *
 * Reuses (never duplicates) the already-CLOSED `productQualityCritic.ts`'s
 * generic-content signal and `websitePlanningEngine.ts`'s real design
 * direction — this module's own job is the missing piece: a real,
 * checkable "placeholder copy blocks completion" gate, and a brand-voice
 * directive derived from the plan's own design direction, unless the user
 * explicitly asked for a prototype/placeholder/draft.
 */
import { evaluateProductQuality } from "@/lib/productQualityCritic";
import type { WebsitePlan } from "@/lib/websitePlanningEngine";
import type { WebsiteProjectUnderstanding } from "@/lib/websiteProjectUnderstanding";

const BUSINESS_TYPE_DIRECTION: Partial<Record<WebsiteProjectUnderstanding["businessType"], string>> = {
  "product-brand": "premium editorial commerce layout — real product imagery focus, not stock-photo grids",
  "software-product": "product-led SaaS layout — clear value prop above the fold, feature sections, pricing",
  "professional-services": "trust-first corporate layout — credentials, testimonials, clear contact path",
  "local-service": "trust-first corporate layout — credentials, testimonials, clear contact path",
  "creator-personal": "distinctive personal/portfolio layout — the work itself is the hero, not decoration",
};

const PROTOTYPE_ALLOWANCE_RE = /\b(prototype|placeholder (is )?(fine|ok|okay)|just a draft|rough draft|mockup only|wireframe only|don'?t need real (copy|content) yet)\b/i;

export interface ContentBrandVerdict {
  placeholderAllowed: boolean;
  hasPlaceholderContent: boolean;
  blocksCompletion: boolean;
  brandDirective: string | null;
}

/**
 * Real gate: placeholder copy blocks completion UNLESS the user explicitly
 * said a prototype/draft is fine this turn — reuses the same generic-content
 * regex `productQualityCritic.ts` already checks, never re-derived.
 */
export function evaluateContentBrandDirection(
  userText: string,
  files: { path: string; content: string }[],
  plan: WebsitePlan | null,
  understanding?: WebsiteProjectUnderstanding | null,
): ContentBrandVerdict {
  const placeholderAllowed = PROTOTYPE_ALLOWANCE_RE.test(userText);
  const verdict = evaluateProductQuality(files, null);
  const hasPlaceholderContent = verdict.signals.some((s) => s.label === "generic-content");
  const blocksCompletion = hasPlaceholderContent && !placeholderAllowed;
  // Real fallback, not a workaround: when no confident architecture classification
  // exists yet (plan is null) but Section 1's real business-type understanding DID
  // pick up a genuine signal (e.g. "sell our jewelry collection" reads as a real
  // product-brand business even though it doesn't match a specific page-count
  // archetype), a brand directive should still be issued from that real signal
  // rather than silently going null — never a fabricated business type.
  const fallbackDirection = understanding ? BUSINESS_TYPE_DIRECTION[understanding.businessType] : undefined;
  const brandDirective = plan
    ? `BRAND DIRECTION: ${plan.designDirection}. Write real, specific copy that matches this direction — never generic placeholder text.`
    : fallbackDirection
      ? `BRAND DIRECTION: ${fallbackDirection}. Write real, specific copy that matches this direction — never generic placeholder text.`
      : null;
  return { placeholderAllowed, hasPlaceholderContent, blocksCompletion, brandDirective };
}
