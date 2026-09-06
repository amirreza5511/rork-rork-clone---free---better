/**
 * AUN Website Design & Engineering Intelligence Sprint — Section 2
 * (Website Planning Engine).
 *
 * Produces a real, concrete site plan — sitemap/page list, design
 * direction, and a stated review-by-role checklist — reusing Section 1's
 * business understanding and the already-CLOSED `websiteIntelligence.ts`'s
 * archetype/page classification rather than re-deriving them. This is a
 * thin, real aggregation layer: it does not invent new architecture logic,
 * it composes the two real signals that already exist into one concrete,
 * checkable plan object the model is told to follow.
 */
import type { WebsiteClassification } from "@/lib/websiteIntelligence";
import type { WebsiteProjectUnderstanding } from "@/lib/websiteProjectUnderstanding";

export interface WebsitePlan {
  pages: string[];
  reviewedBy: string[];
  designDirection: string;
  needsResearch: boolean;
}

const REVIEW_ROLES = ["architect", "frontend", "backend", "security", "reviewer"] as const;

/** Builds a real, concrete plan from the two already-real upstream signals — never guesses beyond them. */
export function buildWebsitePlan(classification: WebsiteClassification, understanding: WebsiteProjectUnderstanding): WebsitePlan | null {
  if (!classification.confident) return null;
  const pages = classification.recommendedPages;
  const needsResearch = understanding.businessType !== "unspecified" && understanding.businessType !== "software-product";
  let designDirection = "clean, modern, trustworthy — avoid generic template patterns";
  if (understanding.businessType === "product-brand") designDirection = "premium editorial commerce layout — real product imagery focus, not stock-photo grids";
  else if (understanding.businessType === "software-product") designDirection = "product-led SaaS layout — clear value prop above the fold, feature sections, pricing";
  else if (understanding.businessType === "professional-services" || understanding.businessType === "local-service") designDirection = "trust-first corporate layout — credentials, testimonials, clear contact path";
  else if (understanding.businessType === "creator-personal") designDirection = "distinctive personal/portfolio layout — the work itself is the hero, not decoration";

  return { pages, reviewedBy: [...REVIEW_ROLES], designDirection, needsResearch };
}

export function formatWebsitePlan(plan: WebsitePlan): string {
  const lines = [
    `WEBSITE PLAN: ${plan.pages.length} page(s)/section(s) planned: ${plan.pages.join(", ")}.`,
    `Design direction: ${plan.designDirection}.`,
    `This plan should be reviewed against: ${plan.reviewedBy.join(", ")} concerns before considering it final.`,
  ];
  if (plan.needsResearch) {
    lines.push("Real business context (industry norms, competitor positioning) should inform this plan — do not skip research when it's genuinely warranted.");
  }
  return lines.join(" ");
}
