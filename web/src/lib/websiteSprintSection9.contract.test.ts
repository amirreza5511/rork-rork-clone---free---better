/**
 * AUN Website Sprint — Section 9 (Multi-Page and Route Verification).
 * Real, unmocked assertions against websiteRouteVerification.ts.
 */
import { describe, expect, test } from "vitest";
import { verifyMultiPageRoutes } from "@/lib/websiteRouteVerification";
import type { WebsitePlan } from "@/lib/websitePlanningEngine";

const plan: WebsitePlan = { pages: ["Home", "About", "Contact"], reviewedBy: [], designDirection: "x", needsResearch: false };

describe("Website Sprint Section 9 — Multi-Page and Route Verification", () => {
  test("fails when fewer real page files exist than required", () => {
    const files = [{ path: "src/index.tsx", content: "<div />" }];
    const result = verifyMultiPageRoutes(plan, files, null);
    expect(result.passed).toBe(false);
    expect(result.actualPageFiles).toBe(1);
    expect(result.requiredPages).toBe(3);
  });

  test("passes when enough real page files exist and no dead links", () => {
    const files = [
      { path: "src/index.tsx", content: "<Link to='/about'>About</Link>" },
      { path: "src/about.tsx", content: "<p>About</p>" },
      { path: "src/contact.tsx", content: "<p>Contact</p>" },
    ];
    const result = verifyMultiPageRoutes(plan, files, null);
    expect(result.passed).toBe(true);
  });

  test("fails on a dead navigation link even with enough pages", () => {
    const files = [
      { path: "src/index.tsx", content: "<Link to='/nowhere'>Go</Link>" },
      { path: "src/about.tsx", content: "<p>About</p>" },
      { path: "src/contact.tsx", content: "<p>Contact</p>" },
    ];
    const result = verifyMultiPageRoutes(plan, files, null);
    expect(result.passed).toBe(false);
    expect(result.deadLinkCount).toBeGreaterThan(0);
  });

  test("null plan means zero required pages", () => {
    const files = [{ path: "src/index.tsx", content: "<div />" }];
    const result = verifyMultiPageRoutes(null, files, null);
    expect(result.requiredPages).toBe(0);
    expect(result.passed).toBe(true);
  });
});
