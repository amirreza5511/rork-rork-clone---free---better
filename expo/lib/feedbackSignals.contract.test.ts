import { describe, test, expect } from "bun:test";
import { detectNegativeFeedback, detectRequirementOverride, buildInvalidationNote, buildRequirementOverrideNote } from "@/lib/feedbackSignals";

describe("Critical Reliability Sprint — Priority 1/4 — feedbackSignals", () => {
  test("detects clear negative feedback phrases", () => {
    expect(detectNegativeFeedback("it's still broken")).toBe(true);
    expect(detectNegativeFeedback("nothing changed after that build")).toBe(true);
    expect(detectNegativeFeedback("this isn't what I wanted")).toBe(true);
    expect(detectNegativeFeedback("not fixed, same error")).toBe(true);
  });

  test("does not flag ordinary unrelated messages", () => {
    expect(detectNegativeFeedback("can you add a dark mode toggle")).toBe(false);
    expect(detectNegativeFeedback("looks great, thanks!")).toBe(false);
  });

  test("detects requirement-override / redirect phrases", () => {
    expect(detectRequirementOverride("actually, let's make it a subscription app instead")).toBe(true);
    expect(detectRequirementOverride("scratch that, I changed my mind")).toBe(true);
    expect(detectRequirementOverride("instead of one page, make it multi-page")).toBe(true);
  });

  test("does not flag ordinary requests as an override", () => {
    expect(detectRequirementOverride("can you add a login screen")).toBe(false);
  });

  test("builds honest, traceable invalidation and override notes", () => {
    const inv = buildInvalidationNote("still broken, the button does nothing");
    expect(inv).toContain("INVALIDATED");
    expect(inv).toContain("still broken");
    const ovr = buildRequirementOverrideNote("actually let's make it multi-page instead");
    expect(ovr).toContain("OVERRIDES");
  });
});
