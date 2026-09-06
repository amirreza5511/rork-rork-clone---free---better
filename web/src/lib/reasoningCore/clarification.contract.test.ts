/**
 * AUN1 Phase 5 — Persistent Clarification and User Override, contract test.
 */
import { describe, test, expect } from "bun:test";
import { classifyOverride, createCheckpoint, mergeAnswerIntoUnderstanding, buildResumedRequestText, describeOverride } from "./clarification";
import type { UnderstandingResult } from "./types";

function u(overrides: Partial<UnderstandingResult> = {}): UnderstandingResult {
  return {
    normalizedRequest: "make it better",
    primaryGoal: "make it better",
    requestedDeliverables: [],
    explicitConstraints: [],
    prohibitedChanges: [],
    affectedPlatforms: ["both"],
    likelyProjectAreas: [],
    ambiguities: ["vague"],
    assumptions: [],
    requiresClarification: true,
    clarificationQuestion: "What specifically should change?",
    semanticIntentConfidence: 0.4,
    source: "fast_path",
    ...overrides,
  };
}

describe("Phase 5 — Persistent Clarification and User Override", () => {
  test("1. createCheckpoint captures the exact originalRequest/question/understanding, status awaiting_answer", () => {
    const chk = createCheckpoint("make it better", u(), [], "What specifically should change?");
    expect(chk.status).toBe("awaiting_answer");
    expect(chk.originalRequest).toBe("make it better");
    expect(chk.question).toBe("What specifically should change?");
    expect(chk.understanding.primaryGoal).toBe("make it better");
    expect(typeof chk.id).toBe("string");
  });

  test("2. classifyOverride: direct answer is the default classification", () => {
    expect(classifyOverride("the login button, make it blue")).toEqual({ type: "answer", text: "the login button, make it blue" });
  });

  test("3. classifyOverride: continue_with_assumptions phrasing", () => {
    expect(classifyOverride("just do it")).toEqual({ type: "continue_with_assumptions" });
    expect(classifyOverride("continue anyway")).toEqual({ type: "continue_with_assumptions" });
  });

  test("4. classifyOverride: minimal_safe_scope phrasing", () => {
    expect(classifyOverride("keep it minimal")).toEqual({ type: "minimal_safe_scope" });
    expect(classifyOverride("smallest safe change")).toEqual({ type: "minimal_safe_scope" });
  });

  test("5. classifyOverride: show_assumptions_first phrasing", () => {
    expect(classifyOverride("what are you assuming")).toEqual({ type: "show_assumptions_first" });
  });

  test("6. classifyOverride: cancel phrasing", () => {
    expect(classifyOverride("nevermind")).toEqual({ type: "cancel" });
    expect(classifyOverride("cancel")).toEqual({ type: "cancel" });
  });

  test("7. mergeAnswerIntoUnderstanding clears requiresClarification/clarificationQuestion/ambiguities and records the answer as an assumption", () => {
    const merged = mergeAnswerIntoUnderstanding(u(), "the login button text");
    expect(merged.requiresClarification).toBe(false);
    expect(merged.clarificationQuestion).toBeNull();
    expect(merged.ambiguities).toEqual([]);
    expect(merged.assumptions.some((a) => a.includes("the login button text"))).toBe(true);
    expect(merged.normalizedRequest).toContain("clarified: the login button text");
  });

  test("8. buildResumedRequestText never requires the user to retype the original request — both original and answer are present", () => {
    const chk = createCheckpoint("make it better", u(), [], "What specifically should change?");
    const resumed = buildResumedRequestText(chk, "the login button text");
    expect(resumed).toContain("make it better");
    expect(resumed).toContain("the login button text");
    expect(resumed).toContain("What specifically should change?");
  });

  test("9. describeOverride produces a distinct, human-readable summary per choice type (used for decisionTimeline logging)", () => {
    expect(describeOverride({ type: "answer", text: "x" })).toContain("x");
    expect(describeOverride({ type: "cancel" })).toMatch(/cancel/i);
    expect(describeOverride({ type: "continue_with_assumptions" })).toMatch(/assumption/i);
    expect(describeOverride({ type: "minimal_safe_scope" })).toMatch(/minimal|smallest/i);
    expect(describeOverride({ type: "show_assumptions_first" })).toMatch(/assumption/i);
  });

  test("10. a checkpoint's missingEvidence is preserved verbatim (never re-derived/guessed) from what sufficiency actually found", () => {
    const missing = [{ kind: "owner_file" as const, detail: "no owner file found for Settings" }];
    const chk = createCheckpoint("turn on dark mode", u(), missing, "Where should dark mode live?");
    expect(chk.missingEvidence).toEqual(missing);
  });
});
