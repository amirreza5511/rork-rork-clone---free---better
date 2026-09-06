/**
 * AUN1 Section 32 — Goal Completion Verification contract test.
 */
import { describe, test, expect } from "bun:test";
import { isQualitativeGoal, checkOutcomeCriteria, summarizeGoalCompletion, deriveOutcomeCriteria, measureOutcomeCriteria } from "./goalCompletionVerification";

describe("Section 32 — Goal Completion Verification", () => {
  test("a qualitative goal ('make X smarter') is detected", () => {
    expect(isQualitativeGoal("Make AUN smarter")).toBe(true);
    expect(isQualitativeGoal("Make the app faster")).toBe(true);
  });

  test("a concrete goal ('add a settings screen') is NOT detected as qualitative", () => {
    expect(isQualitativeGoal("Add a settings screen")).toBe(false);
  });

  test("a qualitative-sounding word WITH a concrete metric attached is not flagged (has a number/concrete unit)", () => {
    expect(isQualitativeGoal("Make the API faster by reducing response time under 200 ms")).toBe(false);
  });

  test("requirements passed + all outcome criteria genuinely improved -> goal_achieved", () => {
    const verdict = checkOutcomeCriteria("g1", true, [
      { criterion: "clarification accuracy improves", measuredBefore: 0.83, measuredAfter: 0.91, higherIsBetter: true },
    ]);
    expect(verdict.overall).toBe("goal_achieved");
    expect(verdict.outcomeCriteriaResults[0].met).toBe(true);
  });

  test("requirements passed but the measured outcome didn't move -> requirements_met_but_goal_unclear, not goal_achieved", () => {
    const verdict = checkOutcomeCriteria("g2", true, [
      { criterion: "clarification accuracy improves", measuredBefore: 0.83, measuredAfter: 0.83, higherIsBetter: true },
    ]);
    expect(verdict.overall).toBe("requirements_met_but_goal_unclear");
    expect(verdict.outcomeCriteriaResults[0].met).toBe(false);
  });

  test("requirements not passed -> goal_not_achieved regardless of any measured numbers", () => {
    const verdict = checkOutcomeCriteria("g3", false, [
      { criterion: "clarification accuracy improves", measuredBefore: 0.83, measuredAfter: 0.95, higherIsBetter: true },
    ]);
    expect(verdict.overall).toBe("goal_not_achieved");
  });

  test("a criterion with no measured signal at all is honestly reported unmet, never assumed met", () => {
    const verdict = checkOutcomeCriteria("g4", true, [
      { criterion: "some untracked metric", measuredBefore: null, measuredAfter: null, higherIsBetter: true },
    ]);
    expect(verdict.outcomeCriteriaResults[0].met).toBe(false);
    expect(verdict.outcomeCriteriaResults[0].evidence).toContain("no measured signal");
  });

  test("summarizeGoalCompletion never claims success when the outcome didn't move", () => {
    const verdict = checkOutcomeCriteria("g5", true, [
      { criterion: "faster build", measuredBefore: 100, measuredAfter: 120, higherIsBetter: false },
    ]);
    const summary = summarizeGoalCompletion(verdict);
    expect(summary.toLowerCase()).not.toContain("goal achieved");
  });

  test("lower-is-better criteria are evaluated correctly (e.g. error rate decreasing is an improvement)", () => {
    const verdict = checkOutcomeCriteria("g6", true, [
      { criterion: "error rate decreases", measuredBefore: 10, measuredAfter: 3, higherIsBetter: false },
    ]);
    expect(verdict.outcomeCriteriaResults[0].met).toBe(true);
    expect(verdict.overall).toBe("goal_achieved");
  });
});

describe("Section 32 closure pass — outcomeCriteria derivation (never [])", () => {
  test("a qualitative goal derives at least one concrete, grounded criterion (not empty)", () => {
    const derived = deriveOutcomeCriteria("Make AUN smarter");
    expect(derived.criteria.length).toBeGreaterThan(0);
    expect(derived.needsConcreteSuccessDefinition).toBe(false);
    expect(derived.criteria[0].criterion).toContain("first-try build success rate");
  });

  test("a 'faster' goal derives the build-cadence criterion, lower-is-better", () => {
    const derived = deriveOutcomeCriteria("Make the build process faster");
    expect(derived.criteria.some((c) => c.metricKey === "avgBuildMs" && c.higherIsBetter === false)).toBe(true);
  });

  test("a goal mentioning multiple qualitative adjectives derives at most 3 deduplicated criteria", () => {
    const derived = deriveOutcomeCriteria("Make it smarter, better, faster, more stable, and cleaner");
    expect(derived.criteria.length).toBeLessThanOrEqual(3);
    const metricKeys = new Set(derived.criteria.map((c) => c.metricKey));
    expect(metricKeys.size).toBe(derived.criteria.length);
  });

  test("measureOutcomeCriteria feeds real before/after snapshots into checkOutcomeCriteria and produces a genuine pass", () => {
    const derived = deriveOutcomeCriteria("Make AUN more reliable");
    const before = { firstTrySuccessRate: 0.7 };
    const after = { firstTrySuccessRate: 0.92 };
    const criteriaInput = measureOutcomeCriteria(derived.criteria, before, after);
    const verdict = checkOutcomeCriteria("g7", true, criteriaInput);
    expect(verdict.overall).toBe("goal_achieved");
    expect(verdict.outcomeCriteria.length).toBeGreaterThan(0);
  });

  test("measureOutcomeCriteria produces a genuine failure when the real measured metric didn't improve", () => {
    const derived = deriveOutcomeCriteria("Make AUN more reliable");
    const before = { firstTrySuccessRate: 0.7 };
    const after = { firstTrySuccessRate: 0.7 };
    const criteriaInput = measureOutcomeCriteria(derived.criteria, before, after);
    const verdict = checkOutcomeCriteria("g8", true, criteriaInput);
    expect(verdict.overall).toBe("requirements_met_but_goal_unclear");
  });

  test("a missing baseline (goal never measured before) is honestly reported as no signal, never assumed met", () => {
    const derived = deriveOutcomeCriteria("Make AUN smarter");
    const criteriaInput = measureOutcomeCriteria(derived.criteria, {}, { firstTrySuccessRate: 0.95 });
    const verdict = checkOutcomeCriteria("g9", true, criteriaInput);
    expect(verdict.outcomeCriteriaResults[0].met).toBe(false);
    expect(verdict.outcomeCriteriaResults[0].evidence).toContain("no measured signal");
  });
});
