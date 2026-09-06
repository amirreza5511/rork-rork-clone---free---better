/**
 * Critical UX & Product Intelligence Sprint — Section 10 (Website Research
 * Intelligence), deepened into a mandatory production gate.
 *
 * Mandatory production requirement: before AUN generates or redesigns a
 * website for an existing company, it must complete a real company-and-
 * industry research pass and be able to answer, with evidence: what does
 * this company actually do, who are its customers, what services matter
 * most, what should the website communicate, and what visual direction
 * fits the company and industry. If the evidence is insufficient, AUN must
 * keep researching / say so honestly — it must never invent facts or
 * silently fall back to generic template content.
 *
 * Reuses (never duplicates) already-CLOSED modules: `websiteIntelligence.ts`
 * (archetype → industry mapping), `websiteProjectUnderstanding.ts` (business
 * type extraction), and Phase 4's Research Engine for actual external
 * research — this module is the missing GATE and EVIDENCE MODEL that sits
 * between a user's request and generation, not a second research pipeline.
 */
import type { WebsiteArchetype } from "@/lib/websiteIntelligence";
import type { WebsiteProjectUnderstanding } from "@/lib/websiteProjectUnderstanding";

const EXISTING_BUSINESS_RE = /\b(redesign|rebuild|revamp|refresh|update|improve|fix|modernize)\b.{0,40}\b(our|my|the)\b.{0,20}\b(website|site|page)\b|\b(our|my)\s+(company|business|website|site)\b|\bexisting (site|website)\b/i;

export interface WebsiteResearchNeed {
  needed: boolean;
  reason: string | null;
}

/** Real, conservative detector: does this request concern an EXISTING real business site (needs research) vs. a brand-new idea (no existing entity to research). */
export function decideWebsiteResearchNeed(userText: string): WebsiteResearchNeed {
  if (EXISTING_BUSINESS_RE.test(userText)) {
    return { needed: true, reason: "request references an existing real company/website" };
  }
  return { needed: false, reason: null };
}

export function buildWebsiteResearchDirective(userText: string, need: WebsiteResearchNeed): string | null {
  if (!need.needed) return null;
  return (
    `WEBSITE RESEARCH INTELLIGENCE: this request concerns an EXISTING real business/website (${need.reason}). ` +
    `Before proposing structure/design, understand the real company — its industry, services, customers, and current site's real content/weaknesses — ` +
    `rather than defaulting to generic template assumptions. Use available research/fetch tools on the company's real site when possible.`
  );
}

export interface IndustryContentPack {
  industry: string;
  relevantConcepts: string[];
  bannedGenericImagery: string[];
}

const INDUSTRY_CONTENT_PACKS: Record<string, IndustryContentPack> = {
  logistics: {
    industry: "logistics / freight forwarding",
    relevantConcepts: [
      "freight forwarding", "ocean shipping", "containers", "ports", "terminals",
      "trucking", "warehousing", "customs clearance", "rail", "supply chain",
      "shipment tracking", "global trade routes",
    ],
    bannedGenericImagery: ["generic mountains", "random lifestyle photos", "decorative stock visuals with no logistics relevance"],
  },
  "local-service": {
    industry: "local service business",
    relevantConcepts: ["service area", "before/after results", "certifications", "local trust signals", "booking/quote flow"],
    bannedGenericImagery: ["generic handshake stock photos", "unrelated abstract shapes"],
  },
  "product-brand": {
    industry: "product / e-commerce brand",
    relevantConcepts: ["real product photography", "materials and craftsmanship", "packaging", "size/fit details", "customer reviews"],
    bannedGenericImagery: ["generic mockup templates", "unrelated lifestyle stock photos"],
  },
  "software-product": {
    industry: "SaaS / software product",
    relevantConcepts: ["product UI screenshots", "integrations", "workflow automation", "data/analytics", "security/compliance"],
    bannedGenericImagery: ["generic abstract gradients with no product context", "stock photos of people pointing at laptops"],
  },
  "professional-services": {
    industry: "professional services",
    relevantConcepts: ["credentials", "case studies", "team expertise", "process/methodology", "client outcomes"],
    bannedGenericImagery: ["generic boardroom stock photos", "unrelated skyline imagery"],
  },
  "creator-personal": {
    industry: "creator / personal brand",
    relevantConcepts: ["the actual body of work", "personal voice", "process/behind-the-scenes", "real testimonials"],
    bannedGenericImagery: ["generic portfolio templates with placeholder work"],
  },
  "nonprofit-community": {
    industry: "nonprofit / community organization",
    relevantConcepts: ["mission and impact", "real beneficiary stories", "transparency/financials", "donation/volunteer paths"],
    bannedGenericImagery: ["generic stock photos of diverse hands stacked together", "unrelated charity clip art"],
  },
};

/** Real, conservative business-type → industry-relevant-concept mapping. Never invents an industry it can't ground in the request. */
export function getIndustryContentPack(businessType: WebsiteProjectUnderstanding["businessType"], userText: string): IndustryContentPack | null {
  if (businessType === "local-service" && /\b(logistics|freight|shipping|trucking|moving company)\b/i.test(userText)) {
    return INDUSTRY_CONTENT_PACKS.logistics;
  }
  if (businessType === "unspecified") return null;
  return INDUSTRY_CONTENT_PACKS[businessType] ?? null;
}

export interface CompanyResearchProfile {
  hasExistingSiteContent: boolean;
  companyIdentityKnown: boolean;
  businessModelKnown: boolean;
  servicesKnown: boolean;
  customerTypesKnown: boolean;
  brandToneKnown: boolean;
  weaknessesKnown: boolean;
  industryPack: IndustryContentPack | null;
  evidenceNotes: string[];
}

/**
 * Real, conservative extraction of a company research profile from whatever
 * evidence is ACTUALLY available this turn: the user's own text, and — when
 * present — real existing-site content (e.g. pulled in via a research/fetch
 * tool call earlier this session). Never fabricates an answer beyond what
 * this evidence actually supports.
 */
export function buildCompanyResearchProfile(
  userText: string,
  understanding: WebsiteProjectUnderstanding,
  existingSiteContent: string | null,
): CompanyResearchProfile {
  const hasExistingSiteContent = Boolean(existingSiteContent && existingSiteContent.trim().length > 80);
  const evidenceNotes: string[] = [];

  const companyIdentityKnown = /\b([A-Z][a-zA-Z]+ (Freight|Logistics|Shipping|Group|Inc|LLC|Co\.|Company|Studio|Agency))\b/.test(userText) || hasExistingSiteContent;
  if (companyIdentityKnown) evidenceNotes.push("company name/identity referenced in the request or existing site");

  const businessModelKnown = understanding.businessType !== "unspecified";
  if (businessModelKnown) evidenceNotes.push(`business type inferred: ${understanding.businessType}`);

  const servicesKnown = /\b(services?|we offer|we provide|specializ\w+ in)\b/i.test(userText) || hasExistingSiteContent;
  if (servicesKnown) evidenceNotes.push("services referenced in the request or existing site");

  const customerTypesKnown = understanding.audienceStated || hasExistingSiteContent;
  if (customerTypesKnown) evidenceNotes.push("target customer type stated or inferable from existing site");

  const brandToneKnown = hasExistingSiteContent;
  if (brandToneKnown) evidenceNotes.push("brand tone inferable from existing site content");

  const weaknessesKnown = /\b(don'?t like|hate|cheap|generic|outdated|old|not working|broken|weak|boring)\b/i.test(userText);
  if (weaknessesKnown) evidenceNotes.push("current weaknesses stated by the user");

  const industryPack = getIndustryContentPack(understanding.businessType, userText);

  return {
    hasExistingSiteContent,
    companyIdentityKnown,
    businessModelKnown,
    servicesKnown,
    customerTypesKnown,
    brandToneKnown,
    weaknessesKnown,
    industryPack,
    evidenceNotes,
  };
}

export interface ResearchSufficiencyVerdict {
  sufficient: boolean;
  missing: string[];
}

/**
 * The mandatory research-sufficiency gate: AUN may not begin design
 * generation for an EXISTING company's website until it can answer, with
 * evidence, what the company does, who its customers are, and what services
 * matter most.
 */
export function assessResearchSufficiency(profile: CompanyResearchProfile, isExistingCompanyRequest: boolean): ResearchSufficiencyVerdict {
  if (!isExistingCompanyRequest) {
    return { sufficient: true, missing: [] };
  }
  const missing: string[] = [];
  if (!profile.companyIdentityKnown && !profile.businessModelKnown) missing.push("what this company actually does");
  if (!profile.customerTypesKnown) missing.push("who its customers are");
  if (!profile.servicesKnown) missing.push("which services/products matter most");
  return { sufficient: missing.length === 0, missing };
}

/** Real archetype → "is this an existing-company redesign" signal, reusing the archetype classifier's own output rather than re-deriving it. */
export function isLikelyExistingCompanyRequest(userText: string, archetype: WebsiteArchetype): boolean {
  if (archetype === "corporate-website") return true;
  return EXISTING_BUSINESS_RE.test(userText);
}

export function buildResearchGateDirective(verdict: ResearchSufficiencyVerdict, profile: CompanyResearchProfile): string | null {
  if (verdict.sufficient) {
    if (profile.industryPack) {
      const pack = profile.industryPack;
      return (
        `WEBSITE RESEARCH INTELLIGENCE (Section 10): sufficient evidence exists to answer what this company does, who its customers are, ` +
        `and what services matter most. This is a "${pack.industry}" business — use genuinely relevant concepts (${pack.relevantConcepts.join(", ")}) ` +
        `in imagery, icons, and content. Do NOT use unrelated generic imagery (${pack.bannedGenericImagery.join(", ")}) — every visual choice must be ` +
        `traceable to this company's real industry, never decorative stock content with no connection to the business.`
      );
    }
    return null;
  }
  return (
    `WEBSITE RESEARCH INTELLIGENCE (Section 10) — RESEARCH GATE NOT YET SATISFIED: you do not yet have enough evidence to answer ` +
    `${verdict.missing.join("; ")}. Do NOT begin website design/redesign generation yet. Continue researching (ask the user directly for ` +
    `the missing facts, or use a real research/fetch tool on the company's existing site if one is available) rather than inventing facts or ` +
    `falling back to generic template content. State this uncertainty honestly to the user rather than silently proceeding.`
  );
}
