/**
 * AUN1 Section 21 — Extensibility worked example / contract test (web mirror).
 * Identical to expo/lib/reasoningCore/extensibility.contract.test.ts.
 */
import { describe, test, expect } from "bun:test";
import {
  assessConfidence,
  assessContext,
  assessIntent,
  assessMemory,
  assessPlan,
  computeFastPathAgreement,
  deriveOverallAction,
  bandFor,
  type MemoryEvidenceInput,
} from "./confidence";
import type { UnderstandingResult, DimensionScore, ConfidenceAssessment } from "./types";

/**
 * A stubbed "embeddings-based" alternative to assessMemory — same exact
 * (MemoryEvidenceInput) => DimensionScore contract as the real function, but
 * a completely different internal formula (here: a fixed cosine-similarity
 * stand-in instead of the real fraction-above-floor lexical scoring). This is
 * the "future replacement" the section describes; it is only ever
 * substituted in this test file, proving the interface is genuinely
 * pluggable without touching confidence.ts, its callers, or any other module.
 */
function stubEmbeddingMemoryScore(input: MemoryEvidenceInput): DimensionScore {
  const simulatedCosineSimilarity = input.entryScores.length === 0 ? 1 : 0.83;
  const conflictPenalty = input.unresolvedConflicts * 0.3;
  const score = Math.max(0, Math.min(1, simulatedCosineSimilarity - conflictPenalty));
  return {
    score,
    band: bandFor(score),
    evidence: [`stub embeddings similarity=${simulatedCosineSimilarity.toFixed(2)} (worked example, not the real implementation)`],
    missingEvidence: [],
    contradictions: input.unresolvedConflicts > 0 ? [`${input.unresolvedConflicts} unresolved memory-vs-code conflict(s)`] : [],
    freshnessMs: null,
    reason: "stubbed embeddings-based memory scoring (extensibility worked example)",
  };
}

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

describe("Section 21 — Extensibility worked example (web)", () => {
  test("assessMemory can be swapped for a differently-implemented function honoring the same MemoryEvidenceInput -> DimensionScore contract", () => {
    const input: MemoryEvidenceInput = { entryScores: [0.8, 0.2, 0.9], relevanceFloor: 0, unresolvedConflicts: 0 };
    const real = assessMemory(input);
    const stubbed = stubEmbeddingMemoryScore(input);
    expect(typeof real.score).toBe("number");
    expect(typeof stubbed.score).toBe("number");
    expect(["high", "medium", "low"]).toContain(real.band);
    expect(["high", "medium", "low"]).toContain(stubbed.band);
  });

  test("the whole ConfidenceAssessment composition works unchanged when the stubbed memory dimension is substituted, with no change to assessConfidence's or deriveOverallAction's exported signature", () => {
    const understanding = makeUnderstanding();
    const memoryInput: MemoryEvidenceInput = { entryScores: [], relevanceFloor: 0, unresolvedConflicts: 0 };

    const intent = assessIntent(understanding, computeFastPathAgreement("add a settings screen", understanding));
    const context = assessContext({ requiredEvidenceKinds: 0, presentEvidenceKinds: 0, projectIndexUpdatedAt: null, now: Date.now() });
    const plan = assessPlan({ criticBlockingFindings: null, criticWarningFindings: null });

    const realMemory = assessMemory(memoryInput);
    const realOverall = deriveOverallAction(intent, context, realMemory, plan);

    const stubbedMemory = stubEmbeddingMemoryScore(memoryInput);
    const stubbedOverall = deriveOverallAction(intent, context, stubbedMemory, plan);

    expect(["proceed", "retrieve_more_context", "clarify", "reduce_scope", "stop"]).toContain(realOverall);
    expect(["proceed", "retrieve_more_context", "clarify", "reduce_scope", "stop"]).toContain(stubbedOverall);

    const full: ConfidenceAssessment = assessConfidence({
      understanding,
      userText: "add a settings screen",
      context: { requiredEvidenceKinds: 0, presentEvidenceKinds: 0, projectIndexUpdatedAt: null, now: Date.now() },
      memory: memoryInput,
      plan: { criticBlockingFindings: null, criticWarningFindings: null },
    });
    expect(full.memory.score).toBe(realMemory.score);
    expect(full.overallAction).toBe(realOverall);
  });
});
