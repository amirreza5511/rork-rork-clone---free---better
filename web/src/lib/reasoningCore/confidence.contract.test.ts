/**
 * AUN1 Phase 2 contract test (Section 20 discipline).
 * Run with: bun test web/src/lib/reasoningCore/confidence.contract.test.ts
 * Identical to expo/lib/reasoningCore/confidence.contract.test.ts.
 */
import { describe, expect, test } from "bun:test";
import {
  assessConfidence,
  assessContext,
  assessIntent,
  assessMemory,
  assessPlan,
  bandFor,
  computeFastPathAgreement,
  deriveOverallAction,
  formatConfidenceCompact,
} from "./confidence";
import type { UnderstandingResult } from "./types";

function makeUnderstanding(overrides: Partial<UnderstandingResult> = {}): UnderstandingResult {
  return {
    normalizedRequest: "add a settings screen",
    primaryGoal: "add a settings screen",
    requestedDeliverables: ["settings screen"],
    explicitConstraints: [],
    prohibitedChanges: [],
    affectedPlatforms: ["both"],
    likelyProjectAreas: [],
    ambiguities: [],
    assumptions: [],
    requiresClarification: false,
    clarificationQuestion: null,
    semanticIntentConfidence: 0.9,
    source: "model_extracted",
    ...overrides,
  };
}

describe("Phase 2 bandFor thresholds", () => {
  test("high >= 0.75, medium 0.4-0.75, low < 0.4", () => {
    expect(bandFor(0.75)).toBe("high");
    expect(bandFor(0.9)).toBe("high");
    expect(bandFor(0.4)).toBe("medium");
    expect(bandFor(0.74)).toBe("medium");
    expect(bandFor(0.39)).toBe("low");
    expect(bandFor(0)).toBe("low");
  });
});

describe("Phase 2 intent dimension", () => {
  test("required input unavailable (no understanding) scores low with an explicit reason, never throws", () => {
    const dim = assessIntent(null, 0.5);
    expect(dim.band).toBe("low");
    expect(dim.score).toBe(0);
    expect(dim.reason.length).toBeGreaterThan(0);
    expect(dim.missingEvidence.length).toBeGreaterThan(0);
  });

  test("high semanticIntentConfidence + full agreement scores high", () => {
    const dim = assessIntent(makeUnderstanding({ semanticIntentConfidence: 0.95 }), 1);
    expect(dim.band).toBe("high");
    expect(dim.reason).toContain("semanticIntentConfidence");
  });

  test("fast-path agreement is 0.5 (no opinion) when understanding source is fast_path", () => {
    const agreement = computeFastPathAgreement("hi", makeUnderstanding({ source: "fast_path" }));
    expect(agreement).toBe(0.5);
  });

  test("agreement is 1 when fast-path ambiguity signal matches model verdict, 0 when they conflict", () => {
    const agree = computeFastPathAgreement("Make the login better.", makeUnderstanding({ requiresClarification: true }));
    expect(agree).toBe(1);
    const conflict = computeFastPathAgreement("Make the login better.", makeUnderstanding({ requiresClarification: false }));
    expect(conflict).toBe(0);
  });
});

describe("Phase 2 context dimension", () => {
  test("no project index yet scores lower and reports missing evidence, never throws", () => {
    const dim = assessContext({ requiredEvidenceKinds: 0, presentEvidenceKinds: 0, projectIndexUpdatedAt: null, now: Date.now() });
    expect(dim.missingEvidence.some((m) => m.includes("no project index"))).toBe(true);
  });

  test("a freshly-built index (age 0) scores higher than a 10-day-stale one", () => {
    const now = Date.now();
    const fresh = assessContext({ requiredEvidenceKinds: 0, presentEvidenceKinds: 0, projectIndexUpdatedAt: now, now });
    const stale = assessContext({ requiredEvidenceKinds: 0, presentEvidenceKinds: 0, projectIndexUpdatedAt: now - 10 * 24 * 60 * 60 * 1000, now });
    expect(fresh.score).toBeGreaterThan(stale.score);
  });

  test("honestly notes no Phase 3 sufficiency check exists yet when requiredEvidenceKinds is 0", () => {
    const dim = assessContext({ requiredEvidenceKinds: 0, presentEvidenceKinds: 0, projectIndexUpdatedAt: Date.now(), now: Date.now() });
    expect(dim.evidence.join(" ")).toContain("no Phase 3 sufficiency check available yet");
  });
});

describe("Phase 2 memory dimension", () => {
  test("no recalled entries scores neutral-high (nothing to conflict with), not penalized", () => {
    const dim = assessMemory({ entryScores: [], relevanceFloor: 0, unresolvedConflicts: 0 });
    expect(dim.score).toBeGreaterThan(0.5);
  });

  test("unresolved conflicts reduce the score and are surfaced as contradictions, never silently dropped", () => {
    const noConflict = assessMemory({ entryScores: [1, 1], relevanceFloor: 0, unresolvedConflicts: 0 });
    const withConflict = assessMemory({ entryScores: [1, 1], relevanceFloor: 0, unresolvedConflicts: 2 });
    expect(withConflict.score).toBeLessThan(noConflict.score);
    expect(withConflict.contradictions.length).toBe(1);
    expect(withConflict.contradictions[0]).toContain("2 unresolved");
  });
});

describe("Phase 2 plan dimension (Phase 4 critic not built yet)", () => {
  test("no critic input available yet defaults to an unreduced baseline with an explicit reason, never fakes a high score silently", () => {
    const dim = assessPlan({ criticBlockingFindings: null, criticWarningFindings: null });
    expect(dim.score).toBe(1);
    expect(dim.reason).toContain("no Phase 4 critic review available yet");
    expect(dim.missingEvidence).toContain("critic review (Phase 4)");
  });

  test("blocking findings reduce the score more than warnings, and never go below 0", () => {
    const blocking = assessPlan({ criticBlockingFindings: 3, criticWarningFindings: 0 });
    const warning = assessPlan({ criticBlockingFindings: 0, criticWarningFindings: 1 });
    expect(blocking.score).toBe(0);
    expect(warning.score).toBeLessThan(1);
    expect(warning.score).toBeGreaterThanOrEqual(0);
  });
});

describe("Phase 2 overallAction — worst-dimension rule, no averaging that hides a low", () => {
  const hi = { score: 0.9, band: "high" as const, evidence: [], missingEvidence: [], contradictions: [], freshnessMs: null, reason: "" };
  const lo = { ...hi, score: 0.1, band: "low" as const };

  test("low intent -> clarify even if everything else is high", () => {
    expect(deriveOverallAction(lo, hi, hi, hi)).toBe("clarify");
  });
  test("low plan -> stop even if intent is high", () => {
    expect(deriveOverallAction(hi, hi, hi, lo)).toBe("stop");
  });
  test("low context or memory (intent/plan high) -> retrieve_more_context", () => {
    expect(deriveOverallAction(hi, lo, hi, hi)).toBe("retrieve_more_context");
    expect(deriveOverallAction(hi, hi, lo, hi)).toBe("retrieve_more_context");
  });
  test("all high -> proceed", () => {
    expect(deriveOverallAction(hi, hi, hi, hi)).toBe("proceed");
  });
});

describe("Phase 2 assessConfidence end-to-end + formatConfidenceCompact", () => {
  test("execution/verification are null until those real events happen", () => {
    const result = assessConfidence({
      userText: "add a settings screen",
      understanding: makeUnderstanding(),
      context: { requiredEvidenceKinds: 0, presentEvidenceKinds: 0, projectIndexUpdatedAt: null, now: Date.now() },
      memory: { entryScores: [], relevanceFloor: 0, unresolvedConflicts: 0 },
      plan: { criticBlockingFindings: null, criticWarningFindings: null },
    });
    expect(result.execution).toBeNull();
    expect(result.verification).toBeNull();
    expect(result.intent).toBeTruthy();
    expect(result.context).toBeTruthy();
    expect(result.memory).toBeTruthy();
    expect(result.plan).toBeTruthy();
  });

  test("formatConfidenceCompact is empty when every dimension is high, non-empty otherwise", () => {
    const allHigh = assessConfidence({
      userText: "add a settings screen",
      understanding: makeUnderstanding({ semanticIntentConfidence: 0.99 }),
      context: { requiredEvidenceKinds: 1, presentEvidenceKinds: 1, projectIndexUpdatedAt: Date.now(), now: Date.now() },
      memory: { entryScores: [1], relevanceFloor: 0, unresolvedConflicts: 0 },
      plan: { criticBlockingFindings: 0, criticWarningFindings: 0 },
    });
    expect(formatConfidenceCompact(allHigh)).toBe("");

    const degraded = assessConfidence({
      userText: "",
      understanding: null,
      context: { requiredEvidenceKinds: 0, presentEvidenceKinds: 0, projectIndexUpdatedAt: null, now: Date.now() },
      memory: { entryScores: [], relevanceFloor: 0, unresolvedConflicts: 0 },
      plan: { criticBlockingFindings: null, criticWarningFindings: null },
    });
    expect(formatConfidenceCompact(degraded).length).toBeGreaterThan(0);
  });
});
