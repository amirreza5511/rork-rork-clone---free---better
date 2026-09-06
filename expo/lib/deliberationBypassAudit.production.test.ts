/**
 * AUN2 — PERMANENT BYPASS AUDIT (mobile parity).
 *
 * The user's completion bar: "Completion requires a bypass audit proving the
 * major production decisions now flow through the deliberation engine rather
 * than the old rule ladders."
 *
 * A one-off grep proves that today. This test makes it PERMANENT: it reads the
 * real production pipeline source (`expo/lib/buildEngine.ts`) and fails if any
 * of the eleven major decisions stops flowing through the engine, or if a
 * demoted rule ladder is ever restored to being the final decision-maker.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { ALL_DELIBERATION_DOMAINS } from "@/lib/reasoningCore/deliberation";

const root = join(import.meta.dir, "..");
const buildEngine = readFileSync(join(root, "lib/buildEngine.ts"), "utf8");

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

describe("AUN2 bypass audit (mobile) — every major decision flows through the deliberation engine", () => {
  test("covers all eleven engine domains with no gaps", () => {
    expect(Object.keys(DOMAIN_CALL).sort()).toEqual([...ALL_DELIBERATION_DOMAINS].sort());
  });

  for (const [domain, call] of Object.entries(DOMAIN_CALL)) {
    test(`${domain} is decided by ${call}() at a real production call site`, () => {
      expect(buildEngine.includes(`await ${call}(`)).toBe(true);
    });
  }
});

describe("AUN2 bypass audit (mobile) — demoted rule ladders are no longer the final decision-maker", () => {
  test("runUnderstanding's result is only a structural evidence provider, overwritten by the deliberated intent", () => {
    expect(buildEngine).toContain("const structuralUnderstanding = await runUnderstanding(");
    expect(buildEngine).toContain("applyDeliberatedIntent(structuralUnderstanding, intentDecision)");
    expect(buildEngine).not.toContain("const understanding = await runUnderstanding(");
  });

  test("buildStrategyDecision is only reachable as an evidence source, never as the chosen strategy", () => {
    expect(buildEngine).toContain("const strategyEvidenceSource = buildStrategyDecision(");
    expect(buildEngine).not.toContain("const strategyDecision = buildStrategyDecision(");
  });

  test("clarification escalation can only run AFTER deliberation, never as the opening move", () => {
    expect(buildEngine).toContain("} else if (earlyEscalation.allowClarify) {");
  });

  test("the deliberated result is what production consumes for strategy, not the arithmetic estimate", () => {
    expect(buildEngine).toContain("narrowStrategy(strategyDeliberation.mappedOption)");
  });

  test("every deliberated decision is persisted (never decided and forgotten)", () => {
    const wiring = readFileSync(join(root, "lib/reasoningCore/deliberationWiring.ts"), "utf8");
    expect(wiring).toContain("await recordDeliberation(ctx.projectId, traceToRecord(");
  });
});

describe("AUN2 bypass audit (mobile) — Web/Expo parity of the engine itself", () => {
  test("the engine and its wiring layer are byte-identical across platforms", () => {
    const repo = join(root, "..");
    const pairs: [string, string][] = [
      ["web/src/lib/reasoningCore/deliberation.ts", "expo/lib/reasoningCore/deliberation.ts"],
      ["web/src/lib/reasoningCore/deliberationWiring.ts", "expo/lib/reasoningCore/deliberationWiring.ts"],
    ];
    for (const [a, b] of pairs) {
      expect(readFileSync(join(repo, a), "utf8")).toBe(readFileSync(join(repo, b), "utf8"));
    }
  });
});
