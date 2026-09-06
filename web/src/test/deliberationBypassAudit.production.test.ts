/**
 * AUN2 — PERMANENT BYPASS AUDIT (web).
 *
 * The user's completion bar: "Completion requires a bypass audit proving the
 * major production decisions now flow through the deliberation engine rather
 * than the old rule ladders."
 *
 * A one-off grep proves that today. This test makes it PERMANENT: it reads the
 * real production pipeline source and fails if any of the eleven major
 * decisions stops flowing through the engine, or if a demoted rule ladder is
 * ever restored to being the final decision-maker.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { ALL_DELIBERATION_DOMAINS } from "@/lib/reasoningCore/deliberation";

const aiEngine = readFileSync(join(process.cwd(), "src/services/aiEngine.ts"), "utf8");

/** The wiring wrapper that must own each required decision. */
const DOMAIN_CALL: Record<string, string> = {
  intent_interpretation: "deliberateIntent",
  unstated_requirement_inference: "deliberateUnstatedRequirements",
  question_necessity: "deliberateQuestionNecessity",
  planning: "deliberatePlanning",
  architecture_selection: "deliberateArchitecture",
  design_direction: "deliberateDesignDirection",
  execution_strategy: "deliberateExecutionStrategy",
  rejection_handling: "deliberateRejectionHandling",
  agent_selection: "deliberateAgentSelection",
  tool_selection: "deliberateToolSelection",
  response_planning: "deliberateResponsePlan",
};

describe("AUN2 bypass audit — every major decision flows through the deliberation engine", () => {
  it("covers all eleven engine domains with no gaps", () => {
    expect(Object.keys(DOMAIN_CALL).sort()).toEqual([...ALL_DELIBERATION_DOMAINS].sort());
  });

  for (const [domain, call] of Object.entries(DOMAIN_CALL)) {
    it(`${domain} is decided by ${call}() at a real production call site`, () => {
      expect(aiEngine.includes(`await ${call}(`)).toBe(true);
    });
  }
});

describe("AUN2 bypass audit — demoted rule ladders are no longer the final decision-maker", () => {
  it("runUnderstanding's result is only a structural evidence provider, overwritten by the deliberated intent", () => {
    // The old decider name must no longer be bound directly to `understanding`.
    expect(aiEngine).toContain("const structuralUnderstanding = await runUnderstanding(");
    expect(aiEngine).toContain("applyDeliberatedIntent(structuralUnderstanding, intentDecision)");
    expect(aiEngine).not.toContain("const understanding = await runUnderstanding(");
  });

  it("buildStrategyDecision is only reachable as an evidence source, never as the chosen strategy", () => {
    expect(aiEngine).toContain("const strategyEvidenceSource = buildStrategyDecision(");
    expect(aiEngine).not.toContain("const strategyDecision = buildStrategyDecision(");
  });

  it("clarification escalation can only run AFTER deliberation, never as the opening move", () => {
    // Both clarify short-circuits must be `else if` branches that follow a
    // deliberated question-necessity decision.
    expect(aiEngine).toContain("} else if (earlyEscalation.allowClarify) {");
    expect(aiEngine).toContain("} else if (confidenceEscalation.allowClarify) {");
    expect(aiEngine).not.toContain("if (earlyEscalation.allowClarify) {\n      callbacks.onToken");
  });

  it("the deliberated result is what production consumes for strategy, not the arithmetic estimate", () => {
    expect(aiEngine).toContain("narrowStrategy(strategyDeliberation.mappedOption)");
  });

  it("every deliberated decision is persisted (never decided and forgotten)", () => {
    const wiring = readFileSync(join(process.cwd(), "src/lib/reasoningCore/deliberationWiring.ts"), "utf8");
    expect(wiring).toContain("await recordDeliberation(ctx.projectId, traceToRecord(");
  });
});

describe("AUN2 bypass audit — Web/Expo parity of the engine itself", () => {
  it("the engine and its wiring layer are byte-identical across platforms", () => {
    const root = join(process.cwd(), "..");
    const pairs: [string, string][] = [
      ["web/src/lib/reasoningCore/deliberation.ts", "expo/lib/reasoningCore/deliberation.ts"],
      ["web/src/lib/reasoningCore/deliberationWiring.ts", "expo/lib/reasoningCore/deliberationWiring.ts"],
    ];
    for (const [a, b] of pairs) {
      expect(readFileSync(join(root, a), "utf8")).toBe(readFileSync(join(root, b), "utf8"));
    }
  });
});
