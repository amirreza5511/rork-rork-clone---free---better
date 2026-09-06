/**
 * AUN1 Section 31 — Explainability contract test.
 */
import { describe, test, expect } from "bun:test";
import { explainStrategyChoice, explainCriticVerdict, explainConfidenceAction, explainGoalRouting, explainRootCause, renderExplanation, formatExplanationTrace } from "./explainability";
import type { StrategyDecision } from "./strategy";
import type { CriticVerdict } from "./critic";
import type { ConfidenceAssessment } from "./types";
import type { RootCauseAnalysis } from "./rootCause";

describe("Section 31 — Explainability", () => {
  test("strategy_choice: alternatives reference concrete file counts/risk, matching the worked example format", () => {
    const decision: StrategyDecision = {
      requestId: "r1",
      evaluated: [
        { option: "patch", estimatedFilesTouched: 6, estimatedRegressionRisk: "low", rationale: "small owning-file change" },
        { option: "rewrite", estimatedFilesTouched: 72, estimatedRegressionRisk: "high", rationale: "touches whole feature + dependents" },
      ],
      chosen: "patch",
      reason: "Plan A touches 72 files, higher regression risk; chosen touches 6.",
    };
    const trace = explainStrategyChoice("d1", decision);
    expect(trace.chosen).toBe("patch");
    expect(trace.alternativesConsidered[0].whyNotChosen).toContain("72");
    expect(trace.alternativesConsidered[0].whyNotChosen).toContain("high");
  });

  test("critic_verdict: blocking findings become the considered alternatives with real detail", () => {
    const verdict: CriticVerdict = {
      verdict: "revise",
      findings: [{ rubric: "missing_deliverables", severity: "blocking", detail: "settings screen not implemented" }],
      requiredChanges: ["settings screen not implemented"],
    };
    const trace = explainCriticVerdict("d2", verdict);
    expect(trace.chosen).toBe("revise");
    expect(trace.alternativesConsidered[0].whyNotChosen).toContain("settings screen");
  });

  test("confidence_action: names the actual worst-scoring dimension by real score/reason, not a generic label", () => {
    const assessment = {
      intent: { score: 0.9, band: "high", evidence: [], missingEvidence: [], contradictions: [], freshnessMs: null, reason: "clear intent" },
      context: { score: 0.2, band: "low", evidence: [], missingEvidence: ["owner_file"], contradictions: [], freshnessMs: null, reason: "missing owner file" },
      memory: { score: 0.8, band: "high", evidence: [], missingEvidence: [], contradictions: [], freshnessMs: null, reason: "fine" },
      plan: { score: 0.9, band: "high", evidence: [], missingEvidence: [], contradictions: [], freshnessMs: null, reason: "fine" },
      execution: { score: 0.9, band: "high", evidence: [], missingEvidence: [], contradictions: [], freshnessMs: null, reason: "fine" },
      verification: { score: 0.9, band: "high", evidence: [], missingEvidence: [], contradictions: [], freshnessMs: null, reason: "fine" },
      overallAction: "retrieve_more_context",
    } as unknown as ConfidenceAssessment;
    const trace = explainConfidenceAction("d3", assessment);
    expect(trace.chosen).toBe("retrieve_more_context");
    expect(trace.alternativesConsidered[0].whyNotChosen).toContain("missing owner file");
  });

  test("goal_routing: a real match names the similarity score, never a generic label", () => {
    const trace = explainGoalRouting("d4", "Set up authentication", "Build AI Realtor", 0.62);
    expect(trace.chosen).toBe("Set up authentication");
    expect(trace.supportingEvidence[0]).toContain("0.62");
  });

  test("goal_routing: no match degrades honestly, never fabricates an alternative", () => {
    const trace = explainGoalRouting("d5", null, null, null);
    expect(trace.alternativesConsidered).toEqual([]);
    expect(trace.supportingEvidence[0]).toContain("unavailable");
  });

  test("root_cause: names the real root_cause chain link, alternatives are the non-root links", () => {
    const analysis: RootCauseAnalysis = {
      id: "rc1",
      triggeredBy: "build_failure",
      chain: [
        { level: "symptom", description: "type error in A.ts", evidence: ["TS2345"], filePath: "A.ts" },
        { level: "root_cause", description: "signature changed in B.ts", evidence: ["diff"], filePath: "B.ts" },
      ],
      confidence: 0.8,
      recommendedFixLevel: "root_fix",
    };
    const trace = explainRootCause("d6", analysis);
    expect(trace.chosen).toContain("B.ts");
    expect(trace.alternativesConsidered.length).toBe(1);
  });

  test("root_cause: undetermined analysis degrades honestly rather than fabricating a root cause", () => {
    const trace = explainRootCause("d7", null);
    expect(trace.chosen).toBe("root cause undetermined");
    expect(trace.alternativesConsidered).toEqual([]);
  });

  test("no decisionType ever renders with an empty supportingEvidence array even in the degraded case", () => {
    const trace = explainStrategyChoice("d8", null);
    expect(trace.supportingEvidence.length).toBeGreaterThan(0);
  });

  test("renderExplanation dispatches strategy_choice to the same result as calling explainStrategyChoice directly", () => {
    const decision: StrategyDecision = {
      requestId: "r9",
      evaluated: [
        { option: "patch", estimatedFilesTouched: 6, estimatedRegressionRisk: "low", rationale: "small owning-file change" },
        { option: "rewrite", estimatedFilesTouched: 72, estimatedRegressionRisk: "high", rationale: "touches whole feature + dependents" },
      ],
      chosen: "patch",
      reason: "Plan A touches 72 files, higher regression risk; chosen touches 6.",
    };
    const direct = explainStrategyChoice("d9", decision);
    const viaDispatch = renderExplanation({ decisionType: "strategy_choice", decisionId: "d9", source: decision });
    expect(viaDispatch).toEqual(direct);
  });

  test("renderExplanation dispatches goal_routing correctly, including the null/degraded case", () => {
    const matched = renderExplanation({ decisionType: "goal_routing", decisionId: "d10", matchedGoalTitle: "Set up authentication", missionTitle: "Build AI Realtor", similarityScore: 0.62 });
    expect(matched.chosen).toBe("Set up authentication");
    const unmatched = renderExplanation({ decisionType: "goal_routing", decisionId: "d11", matchedGoalTitle: null, missionTitle: null, similarityScore: null });
    expect(unmatched.alternativesConsidered).toEqual([]);
  });

  test("formatExplanationTrace matches the worked-example format: chosen + why alternatives lost, naming concrete numbers", () => {
    const decision: StrategyDecision = {
      requestId: "r10",
      evaluated: [
        { option: "patch", estimatedFilesTouched: 6, estimatedRegressionRisk: "low", rationale: "small owning-file change" },
        { option: "rewrite", estimatedFilesTouched: 72, estimatedRegressionRisk: "high", rationale: "touches whole feature + dependents" },
      ],
      chosen: "patch",
      reason: "Plan A touches 72 files, higher regression risk; chosen touches 6.",
    };
    const trace = explainStrategyChoice("d12", decision);
    const formatted = formatExplanationTrace(trace);
    expect(formatted).toContain("Chosen: patch");
    expect(formatted).toContain("rewrite");
    expect(formatted).toContain("72");
    expect(formatted).toContain("high");
  });

  test("formatExplanationTrace never fabricates alternatives text for a degraded trace with none evaluated", () => {
    const trace = explainRootCause("d13", null);
    const formatted = formatExplanationTrace(trace);
    expect(formatted).toContain("Chosen: root cause undetermined");
    expect(formatted).not.toContain("->");
  });
});
