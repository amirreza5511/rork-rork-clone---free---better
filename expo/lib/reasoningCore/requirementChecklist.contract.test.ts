/**
 * AUN1 Section 13 contract test.
 * Run with: bun test expo/lib/reasoningCore/requirementChecklist.contract.test.ts
 */
import { describe, expect, test } from "bun:test";
import { buildRequirementChecklist, checklistSummary, transitionRequirementItem } from "./requirementChecklist";
import { degradedUnderstanding, fastSignals } from "./understanding";
import type { UnderstandingResult } from "./types";

function fixtureUnderstanding(overrides: Partial<UnderstandingResult> = {}): UnderstandingResult {
  return {
    normalizedRequest: "add a settings screen",
    primaryGoal: "add a settings screen",
    requestedDeliverables: ["settings screen", "dark mode toggle"],
    explicitConstraints: ["must use existing theme colors"],
    prohibitedChanges: ["do not touch the database"],
    affectedPlatforms: ["expo"],
    likelyProjectAreas: ["app/(tabs)"],
    ambiguities: [],
    assumptions: [],
    requiresClarification: false,
    clarificationQuestion: null,
    semanticIntentConfidence: 0.9,
    source: "model_extracted",
    ...overrides,
  };
}

describe("Section 13 — RequirementChecklist item counts", () => {
  test("every deliverable/constraint/prohibition becomes exactly one item", () => {
    const u = fixtureUnderstanding();
    const checklist = buildRequirementChecklist("req_1", u);
    expect(checklist.items.length).toBe(u.requestedDeliverables.length + u.explicitConstraints.length + u.prohibitedChanges.length);
    expect(checklist.items.filter((i) => i.kind === "deliverable").length).toBe(2);
    expect(checklist.items.filter((i) => i.kind === "constraint").length).toBe(1);
    expect(checklist.items.filter((i) => i.kind === "prohibition").length).toBe(1);
  });

  test("empty checklist warning fires only for non-trivial, non-clarification, model-extracted requests with 0 items", () => {
    const empty = fixtureUnderstanding({ requestedDeliverables: [], explicitConstraints: [], prohibitedChanges: [] });
    expect(buildRequirementChecklist("req_2", empty).emptyChecklistWarning).toBe(true);

    const trivial = degradedUnderstanding("hi", fastSignals("hi"), false);
    expect(buildRequirementChecklist("req_3", trivial).emptyChecklistWarning).toBe(false);

    const clarifying = fixtureUnderstanding({ requestedDeliverables: [], explicitConstraints: [], prohibitedChanges: [], requiresClarification: true });
    expect(buildRequirementChecklist("req_4", clarifying).emptyChecklistWarning).toBe(false);
  });
});

describe("Section 13 — status transition invariant (never removed, only transitioned)", () => {
  test("dropping an item requires a non-empty droppedReason", () => {
    const checklist = buildRequirementChecklist("req_5", fixtureUnderstanding());
    const itemId = checklist.items[0].id;
    expect(() => transitionRequirementItem(checklist, itemId, "dropped")).toThrow();
    expect(() => transitionRequirementItem(checklist, itemId, "dropped", "")).toThrow();
  });

  test("a valid drop preserves the item (never deletes it) with its reason attached", () => {
    const checklist = buildRequirementChecklist("req_6", fixtureUnderstanding());
    const itemId = checklist.items[0].id;
    const next = transitionRequirementItem(checklist, itemId, "dropped", "superseded by a later request");
    expect(next.items.length).toBe(checklist.items.length);
    const dropped = next.items.find((i) => i.id === itemId);
    expect(dropped?.status).toBe("dropped");
    expect(dropped?.droppedReason).toBe("superseded by a later request");
  });

  test("non-drop transitions never require a reason and leave item count unchanged", () => {
    const checklist = buildRequirementChecklist("req_7", fixtureUnderstanding());
    const itemId = checklist.items[0].id;
    const next = transitionRequirementItem(checklist, itemId, "implemented");
    expect(next.items.length).toBe(checklist.items.length);
    expect(next.items.find((i) => i.id === itemId)?.status).toBe("implemented");
  });
});

describe("Section 13 — summary rendering", () => {
  test("summary reflects real status counts, not a placeholder string", () => {
    const checklist = buildRequirementChecklist("req_8", fixtureUnderstanding());
    const summary = checklistSummary(checklist);
    expect(summary).toContain("pending");
    expect(summary).toContain(String(checklist.items.length));
  });
});
