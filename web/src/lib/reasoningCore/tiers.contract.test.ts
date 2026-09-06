/**
 * AUN1 tiers.ts contract test (web mirror).
 */
import { describe, test, expect } from "bun:test";
import { selectTier, budgetFor, escalateIfUnderestimated } from "./tiers";

describe("Shared tier selection (Phase 6 / used by 1,3,4)", () => {
  test("trivial request stays trivial", () => {
    expect(selectTier({ requestedDeliverablesCount: 1, affectedPlatforms: ["web"], likelyProjectAreasCount: 1, existingSizeLabel: "trivial", existingRiskLabel: "low" })).toBe("trivial");
  });

  test("high risk always escalates to large_critical regardless of size label", () => {
    expect(selectTier({ requestedDeliverablesCount: 1, affectedPlatforms: ["web"], likelyProjectAreasCount: 1, existingSizeLabel: "small", existingRiskLabel: "high" })).toBe("large_critical");
  });

  test("both-platform request spanning 4+ areas is large_critical", () => {
    expect(selectTier({ requestedDeliverablesCount: 2, affectedPlatforms: ["both"], likelyProjectAreasCount: 4, existingSizeLabel: "medium", existingRiskLabel: "low" })).toBe("large_critical");
  });

  test("medium sized or multi-area request is medium", () => {
    expect(selectTier({ requestedDeliverablesCount: 3, affectedPlatforms: ["web"], likelyProjectAreasCount: 1, existingSizeLabel: "small", existingRiskLabel: "low" })).toBe("medium");
  });

  test("default falls to small_patch", () => {
    expect(selectTier({ requestedDeliverablesCount: 1, affectedPlatforms: ["web"], likelyProjectAreasCount: 1, existingSizeLabel: "small", existingRiskLabel: "low" })).toBe("small_patch");
  });

  test("budgetFor returns the exact tier budget", () => {
    expect(budgetFor("medium").criticEnabled).toBe(true);
    expect(budgetFor("medium").criticRevisionAllowed).toBe(false);
    expect(budgetFor("large_critical").criticRevisionAllowed).toBe(true);
    expect(budgetFor("trivial").criticEnabled).toBe(false);
  });

  test("escalateIfUnderestimated escalates when actual files exceed the tier's budget", () => {
    expect(escalateIfUnderestimated("small_patch", 30)).toBe("large_critical");
    expect(escalateIfUnderestimated("small_patch", 3)).toBe("small_patch");
  });

  test("escalateIfUnderestimated never de-escalates below large_critical's own budget", () => {
    expect(escalateIfUnderestimated("large_critical", 500)).toBe("large_critical");
  });
});
