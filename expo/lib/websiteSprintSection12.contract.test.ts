/**
 * AUN Website Sprint — Section 12 (Autonomous Redesign Loop).
 * Real, unmocked assertions against websiteRedesignLoop.ts.
 */
import { describe, expect, test } from "bun:test";
import { decideRedesignLoop } from "@/lib/websiteRedesignLoop";
import type { WebsiteClassification } from "@/lib/websiteIntelligence";
import type { WebsiteProjectUnderstanding } from "@/lib/websiteProjectUnderstanding";

const classification: WebsiteClassification = { archetype: "corporate-website", recommendedPages: ["Home", "About", "Services", "Team", "Contact"], confident: true };
const understanding: WebsiteProjectUnderstanding = { businessType: "professional-services", conversionGoal: "unspecified", integrations: [] } as WebsiteProjectUnderstanding;

describe("Website Sprint Section 12 — Autonomous Redesign Loop", () => {
  test("does not trigger on an ordinary request", () => {
    const decision = decideRedesignLoop("add a contact form", classification, understanding);
    expect(decision.triggered).toBe(false);
    expect(decision.freshPlan).toBeNull();
  });

  test("triggers a fresh plan and directive on a real architecture rejection", () => {
    const decision = decideRedesignLoop("I don't like this, start over", classification, understanding);
    expect(decision.triggered).toBe(true);
    expect(decision.directive).toContain("STOP PATCHING");
    expect(decision.freshPlan).not.toBeNull();
    expect(decision.neverReportResolvedUntilVerified).toBe(true);
  });

  test("still one page rejection produces a real multi-page fresh plan", () => {
    const decision = decideRedesignLoop("this should not be one page", classification, understanding);
    expect(decision.triggered).toBe(true);
    expect(decision.freshPlan?.pages.length).toBeGreaterThan(1);
  });
});
