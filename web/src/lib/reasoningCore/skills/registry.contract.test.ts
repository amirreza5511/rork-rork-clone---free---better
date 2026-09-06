/**
 * AUN1 Section 28 — Skill System registry contract test.
 */
import { describe, test, expect } from "bun:test";
import { skillRegistry, listApplicableSkills, invokeSkill } from "./registry";
import { ALL_SKILL_IDS } from "./types";
import type { UnderstandingResult } from "../types";
import type { StrategyDecision } from "../strategy";

function understanding(primaryGoal: string, requestedDeliverables: string[] = []): UnderstandingResult {
  return {
    normalizedRequest: primaryGoal,
    primaryGoal,
    requestedDeliverables,
    explicitConstraints: [],
    prohibitedChanges: [],
    affectedPlatforms: ["expo"],
    likelyProjectAreas: [],
    ambiguities: [],
    assumptions: [],
    requiresClarification: false,
    clarificationQuestion: null,
    semanticIntentConfidence: 0.9,
    source: "fast_path",
  };
}

function strategy(chosen: StrategyDecision["chosen"] = "patch"): StrategyDecision {
  return { requestId: "r1", evaluated: [{ option: chosen, estimatedFilesTouched: 1, estimatedRegressionRisk: "low", rationale: "test" }], chosen, reason: "test" };
}

describe("Section 28 — Skill System", () => {
  test("all 8 skills are registered", () => {
    for (const id of ALL_SKILL_IDS) {
      expect(skillRegistry[id]).toBeDefined();
    }
    expect(Object.keys(skillRegistry).length).toBe(8);
  });

  test("create_component is applicable for a request mentioning a screen/component deliverable", () => {
    const applicable = listApplicableSkills({ understanding: understanding("Add a login screen", ["login screen"]), strategyDecision: strategy() });
    expect(applicable.some((s) => s.id === "create_component")).toBe(true);
  });

  test("fix_build is applicable for a request mentioning a build error", () => {
    const applicable = listApplicableSkills({ understanding: understanding("Fix the broken build error"), strategyDecision: strategy() });
    expect(applicable.some((s) => s.id === "fix_build")).toBe(true);
  });

  test("refactor_module is applicable exactly when the strategy layer chose refactor", () => {
    const applicableRefactor = listApplicableSkills({ understanding: understanding("Improve the module"), strategyDecision: strategy("refactor") });
    expect(applicableRefactor.some((s) => s.id === "refactor_module")).toBe(true);
    const applicablePatch = listApplicableSkills({ understanding: understanding("Improve the module"), strategyDecision: strategy("patch") });
    expect(applicablePatch.some((s) => s.id === "refactor_module")).toBe(false);
  });

  test("an unrelated request matches 0 applicable skills, never forced onto a false match", () => {
    const applicable = listApplicableSkills({ understanding: understanding("Say hello in a friendlier tone"), strategyDecision: strategy() });
    expect(applicable.length).toBe(0);
  });

  test("invokeSkill on a registered skill returns a schema-valid SkillOutput", async () => {
    const output = await invokeSkill({
      skillId: "create_component",
      requestId: "r1",
      understanding: understanding("Add a login screen"),
      requirementChecklist: { requestId: "r1", items: [], emptyChecklistWarning: true, createdAt: Date.now(), updatedAt: Date.now() },
      strategyDecision: strategy(),
      relevantGraphNodes: ["src/screens/Login.tsx"],
    });
    expect(output.skillId).toBe("create_component");
    expect(output.filesTouched).toEqual(["src/screens/Login.tsx"]);
  });

  test("invokeSkill never throws, even for a conceptually unregistered id passed at runtime", async () => {
    const output = await invokeSkill({
      skillId: "deploy" as const,
      requestId: "r2",
      understanding: understanding("Deploy this app"),
      requirementChecklist: { requestId: "r2", items: [], emptyChecklistWarning: true, createdAt: Date.now(), updatedAt: Date.now() },
      strategyDecision: strategy(),
      relevantGraphNodes: [],
    });
    expect(output.skillId).toBe("deploy");
  });

  test("deploy skill is applicable for a request mentioning publish/release/ship", () => {
    const applicable = listApplicableSkills({ understanding: understanding("Please publish this app to production"), strategyDecision: strategy() });
    expect(applicable.some((s) => s.id === "deploy")).toBe(true);
  });
});
