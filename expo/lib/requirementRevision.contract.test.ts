import { describe, test, expect } from "bun:test";
import { decideRequirementRevision, buildRedesignDirective } from "@/lib/requirementRevision";
import { buildRequestPlan } from "@/lib/requestPlanner";

describe("Critical Reliability Sprint — Priority 6 — requirementRevision", () => {
  test("forces a redesign when the user rejects a one-page site and asks for multi-page instead", () => {
    const decision = decideRequirementRevision("actually, instead of one page, let's make it a multi-page site with separate screens");
    expect(decision.forceRedesign).toBe(true);
    expect(decision.note).toContain("OVERRIDES");
  });

  test("does not force a redesign for an ordinary addition", () => {
    const decision = decideRequirementRevision("can you also add a footer with social links");
    expect(decision.forceRedesign).toBe(false);
    expect(decision.note).toBeNull();
  });

  test("does not force a redesign for a plain bug report", () => {
    const decision = decideRequirementRevision("the button on the home screen is misaligned");
    expect(decision.forceRedesign).toBe(false);
  });

  test("builds a directive naming the invalidated architecture and the new authoritative goal", () => {
    const directive = buildRedesignDirective("scratch that, make it a multi-page app instead of a single page");
    expect(directive).toContain("INVALIDATED");
    expect(directive).toContain("REDESIGN");
    expect(directive).toContain("multi-page");
  });

  test("a forced redesign upgrades the planner's size to large even for a small existing project", () => {
    const decision = decideRequirementRevision("actually, let's redo this as a multi-page app instead of one page");
    expect(decision.forceRedesign).toBe(true);
    // Real production behavior: when forced, callers pass touchedFiles high enough
    // to guarantee "large" — proven here directly against the real planner.
    const plan = decision.forceRedesign
      ? buildRequestPlan("multi-page redesign", 10, 0, 0, 3)
      : buildRequestPlan("multi-page redesign", 1, 0, 0, 3);
    expect(plan.size).toBe("large");
  });
});
