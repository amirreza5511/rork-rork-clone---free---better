/**
 * AUN Website Sprint — Section 13 (Professional Content and Brand Direction).
 * Real, unmocked assertions against websiteContentBrandDirection.ts.
 */
import { describe, expect, test } from "bun:test";
import { evaluateContentBrandDirection } from "@/lib/websiteContentBrandDirection";
import type { WebsitePlan } from "@/lib/websitePlanningEngine";

const plan: WebsitePlan = { pages: ["Home"], reviewedBy: [], designDirection: "premium editorial commerce layout", needsResearch: false };

describe("Website Sprint Section 13 — Professional Content and Brand Direction", () => {
  test("placeholder copy blocks completion by default", () => {
    const files = [{ path: "app/index.tsx", content: "<Text>Coming soon</Text>" }];
    const verdict = evaluateContentBrandDirection("build my company site", files, plan);
    expect(verdict.hasPlaceholderContent).toBe(true);
    expect(verdict.blocksCompletion).toBe(true);
  });

  test("placeholder copy does not block completion when user explicitly allows a prototype", () => {
    const files = [{ path: "app/index.tsx", content: "<Text>Coming soon</Text>" }];
    const verdict = evaluateContentBrandDirection("just a draft is fine for now", files, plan);
    expect(verdict.placeholderAllowed).toBe(true);
    expect(verdict.blocksCompletion).toBe(false);
  });

  test("real copy never blocks completion", () => {
    const files = [{ path: "app/index.tsx", content: "<Text>Handcrafted leather goods, made in small batches.</Text>" }];
    const verdict = evaluateContentBrandDirection("build my brand site", files, plan);
    expect(verdict.blocksCompletion).toBe(false);
  });

  test("brand directive reflects the real plan design direction", () => {
    const verdict = evaluateContentBrandDirection("build my brand site", [], plan);
    expect(verdict.brandDirective).toContain("premium editorial commerce layout");
  });

  test("brand directive is null when there is no plan", () => {
    const verdict = evaluateContentBrandDirection("build my brand site", [], null);
    expect(verdict.brandDirective).toBeNull();
  });
});
