/**
 * AUN Website Sprint — Section 16 (Reusable Website Skill System).
 *
 * Real, reusable skill definitions — each one a named bundle of real
 * capabilities/roles/verification checks this sprint has already built, not
 * a prompt-only placeholder. Reuses (never duplicates) the already-CLOSED
 * `websiteIntelligence.ts` archetype classifier as the real trigger for
 * which skill applies, and cites the real modules/roles each skill wraps.
 */
import type { WebsiteArchetype } from "@/lib/websiteIntelligence";

export interface WebsiteSkill {
  id: string;
  name: string;
  archetypes: WebsiteArchetype[];
  wraps: string[]; // real module/role names this skill bundles, never invented capability
  description: string;
}

export const WEBSITE_SKILLS: WebsiteSkill[] = [
  {
    id: "corporate",
    name: "Corporate / Professional Services Site",
    archetypes: ["corporate-website"],
    wraps: ["websitePlanningEngine.ts", "websiteContentBrandDirection.ts", "websiteSecurityReliability.ts"],
    description: "Trust-first layout: credentials, testimonials, clear contact path, real form validation.",
  },
  {
    id: "saas-landing",
    name: "SaaS Product / Landing Page",
    archetypes: ["saas", "landing-page"],
    wraps: ["websitePlanningEngine.ts", "websiteVisualDesignIntelligence.ts", "websitePerformanceEngineering.ts"],
    description: "Product-led layout: value prop above the fold, feature sections, pricing, performance-budgeted.",
  },
  {
    id: "ecommerce",
    name: "E-commerce Store",
    archetypes: ["e-commerce", "marketplace"],
    wraps: ["websitePlanningEngine.ts", "websiteRouteVerification.ts", "websiteSecurityReliability.ts"],
    description: "Real product listing/detail/cart/checkout route structure, verified navigation, secure forms.",
  },
  {
    id: "portfolio",
    name: "Portfolio / Personal Site",
    archetypes: ["portfolio"],
    wraps: ["websitePlanningEngine.ts", "websiteVisualDesignIntelligence.ts"],
    description: "Distinctive layout where the work itself is the hero, not decoration.",
  },
  {
    id: "booking",
    name: "Booking / Reservation Platform",
    archetypes: ["booking-platform"],
    wraps: ["websitePlanningEngine.ts", "websiteRouteVerification.ts", "websiteSecurityReliability.ts"],
    description: "Real availability/booking-confirmation route structure with verified navigation.",
  },
  {
    id: "dashboard",
    name: "Admin / Analytics Dashboard",
    archetypes: ["dashboard"],
    wraps: ["websitePlanningEngine.ts", "websitePerformanceEngineering.ts"],
    description: "Data-table-focused layout, performance-budgeted for large data sets.",
  },
  {
    id: "docs-kb",
    name: "Documentation / Knowledge Base",
    archetypes: ["documentation", "knowledge-base"],
    wraps: ["websitePlanningEngine.ts", "docsEngine.ts"],
    description: "Searchable, heading-anchored content structure reusing the already-CLOSED docs engine.",
  },
  {
    id: "3d-experience",
    name: "3D Product / Experience Site",
    archetypes: ["e-commerce", "landing-page", "portfolio"],
    wraps: ["website3DIntelligence.ts", "websitePerformanceEngineering.ts"],
    description: "Real 3D experience with a stated loading/fallback/responsive strategy and performance budget.",
  },
];

/** Finds every real, wired skill that applies to a given archetype — never invents a match. */
export function findApplicableSkills(archetype: WebsiteArchetype): WebsiteSkill[] {
  return WEBSITE_SKILLS.filter((s) => s.archetypes.includes(archetype));
}

export function formatApplicableSkills(skills: WebsiteSkill[]): string {
  if (skills.length === 0) {
    return "REUSABLE WEBSITE SKILLS: no matching skill for this archetype — proceed with the standard planning/execution pipeline.";
  }
  const lines = skills.map((s) => `- ${s.name}: ${s.description} (wraps: ${s.wraps.join(", ")})`);
  return `REUSABLE WEBSITE SKILLS — apply these real, proven patterns:\n${lines.join("\n")}`;
}
