/**
 * AUN1 Phase 4 — Planner-Critic Review contract test (web mirror).
 * 12 fixture plans: one deliberately-broken case per major rubric category
 * plus 2 genuinely correct cases.
 */
import { describe, test, expect } from "bun:test";
import { runCritic, MAX_REVISIONS, MAX_REVIEWS } from "./critic";
import type { CriticInput, PlanFragment, RestrictedContext } from "./critic";
import type { RequirementChecklist, UnderstandingResult } from "./types";

function u(overrides: Partial<UnderstandingResult> = {}): UnderstandingResult {
  return {
    normalizedRequest: "add checkout to orders",
    primaryGoal: "add checkout to orders",
    requestedDeliverables: ["checkout flow"],
    explicitConstraints: [],
    prohibitedChanges: [],
    affectedPlatforms: ["web"],
    likelyProjectAreas: ["orders"],
    ambiguities: [],
    assumptions: [],
    requiresClarification: false,
    clarificationQuestion: null,
    semanticIntentConfidence: 0.9,
    source: "fast_path",
    ...overrides,
  };
}

function checklist(descriptions: string[]): RequirementChecklist {
  return {
    requestId: "r1",
    items: descriptions.map((description, i) => ({ id: `d${i}`, description, kind: "deliverable" as const, status: "pending" as const, droppedReason: null, sourcePhase: "understanding" as const })),
    emptyChecklistWarning: false,
    createdAt: 0,
    updatedAt: 0,
  };
}

function ctx(overrides: Partial<RestrictedContext> = {}): RestrictedContext {
  return {
    requestText: "add checkout to orders",
    filesTouched: ["orders/checkout.ts", "orders/checkout.test.ts"],
    filesTouchedRoles: {},
    affectedPlatforms: ["web"],
    boundaryFlags: [],
    estimatedFilesTouched: 2,
    tierFileBudget: 25,
    ...overrides,
  };
}

function plan(overrides: Partial<PlanFragment> = {}): PlanFragment {
  return { summary: "add checkout function to orders module", filesToChange: ["orders/checkout.ts", "orders/checkout.test.ts"], ...overrides };
}

function input(overrides: Partial<CriticInput> = {}): CriticInput {
  return { understanding: u(), requirementChecklist: checklist(["checkout flow"]), plan: plan(), restrictedContext: ctx(), ...overrides };
}

describe("Phase 4 — Planner-Critic Review", () => {
  test("1. good fixture plan approves on first pass", () => {
    const result = runCritic(input());
    expect(result.verdict).toBe("approve");
  });

  test("2. second good fixture: multi-deliverable plan fully covered approves", () => {
    const result = runCritic(input({
      requirementChecklist: checklist(["checkout flow", "receipt email"]),
      plan: plan({ summary: "add checkout function and receipt email sender to orders module", filesToChange: ["orders/checkout.ts", "orders/receiptEmail.ts", "orders/checkout.test.ts"] }),
    }));
    expect(result.verdict).toBe("approve");
  });

  test("3. missing_deliverables: deliverable absent from plan triggers revise", () => {
    const result = runCritic(input({
      requirementChecklist: checklist(["checkout flow", "refund handling"]),
      plan: plan({ summary: "add checkout function to orders module" }),
    }));
    expect(result.findings.some((f) => f.rubric === "missing_deliverables")).toBe(true);
    expect(result.verdict).toBe("revise");
  });

  test("4. unrequested_work: plan touches unrelated file outside project areas", () => {
    const result = runCritic(input({
      plan: plan({ filesToChange: ["orders/checkout.ts", "billing/unrelated.ts"] }),
    }));
    expect(result.findings.some((f) => f.rubric === "unrequested_work")).toBe(true);
  });

  test("5. wrong_file_ownership: boundary flag present forces at least revise", () => {
    const result = runCritic(input({ restrictedContext: ctx({ boundaryFlags: ["orders/checkout.ts is classified as Auth / identity, but the request doesn't mention that area."] }) }));
    expect(result.findings.some((f) => f.rubric === "wrong_file_ownership")).toBe(true);
    expect(result.verdict).toBe("revise");
  });

  test("6. web_expo_parity: both-platform request only touches one platform", () => {
    const result = runCritic(input({
      understanding: u({ affectedPlatforms: ["both"] }),
      plan: plan({ filesToChange: ["expo/orders/checkout.ts"] }),
    }));
    expect(result.findings.some((f) => f.rubric === "web_expo_parity")).toBe(true);
    expect(result.verdict).toBe("revise");
  });

  test("7. effort_mismatch: plan exceeds tier's file budget", () => {
    const result = runCritic(input({ restrictedContext: ctx({ estimatedFilesTouched: 40, tierFileBudget: 8 }) }));
    expect(result.findings.some((f) => f.rubric === "effort_mismatch")).toBe(true);
  });

  test("8. acceptance_criteria: empty checklist flagged", () => {
    const result = runCritic(input({ requirementChecklist: checklist([]) }));
    expect(result.findings.some((f) => f.rubric === "acceptance_criteria")).toBe(true);
  });

  test("9. testability: no test file included for a deliverable", () => {
    const result = runCritic(input({ plan: plan({ filesToChange: ["orders/checkout.ts"] }) }));
    expect(result.findings.some((f) => f.rubric === "testability")).toBe(true);
  });

  test("10. reject: multiple blocking findings including ownership problem", () => {
    const result = runCritic(input({
      understanding: u({ affectedPlatforms: ["both"] }),
      restrictedContext: ctx({ boundaryFlags: ["orders/checkout.ts is classified as Auth / identity, but the request doesn't mention that area."] }),
      plan: plan({ filesToChange: ["expo/orders/checkout.ts"] }),
    }));
    expect(result.verdict).toBe("reject");
  });

  test("11. requirement_coverage passes when all deliverables covered with no other findings", () => {
    const result = runCritic(input({ plan: plan({ filesToChange: ["orders/checkout.ts", "orders/checkout.test.ts"] }) }));
    expect(result.findings.some((f) => f.rubric === "requirement_coverage" && f.severity === "warning")).toBe(true);
  });

  test("12. revision/review caps are exported and fixed at 1 revision / 2 reviews", () => {
    expect(MAX_REVISIONS).toBe(1);
    expect(MAX_REVIEWS).toBe(2);
  });
});
