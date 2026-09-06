/**
 * AUN1 Section 17 — Multi-Agent Coordination Interfaces contract test (web mirror).
 */
import { describe, test, expect, beforeEach } from "bun:test";
import { invokeAgent, isImplemented, registerAgent, resetRegistry, RESERVED_UNIMPLEMENTED_ROLES } from "./registry";
import type { ReasoningAgentInput, ReasoningAgentOutput } from "./types";

function makeInput(role: ReasoningAgentInput["role"]): ReasoningAgentInput {
  return {
    role,
    understanding: {
      normalizedRequest: "x",
      primaryGoal: "x",
      requestedDeliverables: [],
      explicitConstraints: [],
      prohibitedChanges: [],
      affectedPlatforms: ["both"],
      likelyProjectAreas: [],
      ambiguities: [],
      assumptions: [],
      requiresClarification: false,
      clarificationQuestion: null,
      semanticIntentConfidence: 0.9,
      source: "fast_path",
    },
    requirementChecklist: { requestId: "r1", items: [], emptyChecklistWarning: false, createdAt: 0, updatedAt: 0 },
    plan: null,
    restrictedContext: null,
  };
}

describe("Section 17 — ReasoningAgentRegistry", () => {
  beforeEach(() => resetRegistry());

  test("all five reserved roles resolve to the notImplemented stub without throwing", async () => {
    for (const role of RESERVED_UNIMPLEMENTED_ROLES) {
      expect(isImplemented(role)).toBe(false);
      const output = await invokeAgent(makeInput(role));
      expect(output.verdict).toBe("info");
      expect(output.findings[0].detail).toContain(role);
    }
  });

  test("a registered implementation is invoked instead of the stub", async () => {
    registerAgent("planner", async (input): Promise<ReasoningAgentOutput> => ({ role: input.role, verdict: "approve", findings: [] }));
    expect(isImplemented("planner")).toBe(true);
    const output = await invokeAgent(makeInput("planner"));
    expect(output.verdict).toBe("approve");
  });

  test("registering a future researcher implementation works without any pipeline changes beyond the registry entry", async () => {
    registerAgent("researcher", async (input): Promise<ReasoningAgentOutput> => ({ role: input.role, verdict: "info", findings: [{ rubric: "test", severity: "warning", detail: "researcher ran" }] }));
    const output = await invokeAgent(makeInput("researcher"));
    expect(output.findings[0].detail).toBe("researcher ran");
  });
});
