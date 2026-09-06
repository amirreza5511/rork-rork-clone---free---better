/**
 * AUN1 Section 18 — Long-Term Learning (Reusable Reasoning Patterns) contract test.
 */
import { describe, test, expect } from "bun:test";
import { createEmptyPatternStore, buildSignature, findPattern, storePatternOnSuccess, summarizePatternMatch } from "./reasoningPatterns";

describe("Section 18 — Reasoning Patterns", () => {
  test("a genuinely clean success (accepted, 0 unresolved findings, no correction) is stored", () => {
    let store = createEmptyPatternStore();
    const signature = buildSignature({ primaryGoal: "Add a login screen", likelyProjectAreas: ["auth", "screens"] });
    store = storePatternOnSuccess(store, {
      signature,
      understanding: { requestedDeliverables: ["login screen"], explicitConstraints: [], likelyProjectAreas: ["auth", "screens"] },
      planOutline: { steps: ["create LoginScreen.tsx"] },
      criticFindingsAvoided: [],
      createdFromRequestId: "r1",
      acceptanceOverall: "accepted",
      unresolvedCriticFindingCount: 0,
      userCorrected: false,
    });
    const found = findPattern(store, signature);
    expect(found).toBeDefined();
    expect(found?.successCount).toBe(1);
  });

  test("a request with unresolved critic findings never becomes a pattern", () => {
    let store = createEmptyPatternStore();
    const signature = buildSignature({ primaryGoal: "Add a settings screen", likelyProjectAreas: ["settings"] });
    store = storePatternOnSuccess(store, {
      signature,
      understanding: { requestedDeliverables: [], explicitConstraints: [], likelyProjectAreas: ["settings"] },
      planOutline: {},
      criticFindingsAvoided: [],
      createdFromRequestId: "r2",
      acceptanceOverall: "accepted",
      unresolvedCriticFindingCount: 2,
      userCorrected: false,
    });
    expect(findPattern(store, signature)).toBeUndefined();
  });

  test("a user-corrected request never becomes a pattern even if accepted", () => {
    let store = createEmptyPatternStore();
    const signature = buildSignature({ primaryGoal: "Fix the header", likelyProjectAreas: ["layout"] });
    store = storePatternOnSuccess(store, {
      signature,
      understanding: { requestedDeliverables: [], explicitConstraints: [], likelyProjectAreas: ["layout"] },
      planOutline: {},
      criticFindingsAvoided: [],
      createdFromRequestId: "r3",
      acceptanceOverall: "accepted",
      unresolvedCriticFindingCount: 0,
      userCorrected: true,
    });
    expect(findPattern(store, signature)).toBeUndefined();
  });

  test("a partially_accepted or rejected outcome never becomes a pattern", () => {
    let store = createEmptyPatternStore();
    const signature = buildSignature({ primaryGoal: "Add dark mode", likelyProjectAreas: ["theme"] });
    store = storePatternOnSuccess(store, {
      signature,
      understanding: { requestedDeliverables: [], explicitConstraints: [], likelyProjectAreas: ["theme"] },
      planOutline: {},
      criticFindingsAvoided: [],
      createdFromRequestId: "r4",
      acceptanceOverall: "partially_accepted",
      unresolvedCriticFindingCount: 0,
      userCorrected: false,
    });
    expect(findPattern(store, signature)).toBeUndefined();
  });

  test("the same signature succeeding twice bumps successCount rather than creating a duplicate entry", () => {
    let store = createEmptyPatternStore();
    const signature = buildSignature({ primaryGoal: "Add a login screen", likelyProjectAreas: ["auth"] });
    const params = {
      signature,
      understanding: { requestedDeliverables: ["login screen"], explicitConstraints: [], likelyProjectAreas: ["auth"] },
      planOutline: { steps: ["create LoginScreen.tsx"] },
      criticFindingsAvoided: [],
      createdFromRequestId: "r5",
      acceptanceOverall: "accepted" as const,
      unresolvedCriticFindingCount: 0,
      userCorrected: false,
    };
    store = storePatternOnSuccess(store, params);
    const firstId = findPattern(store, signature)?.id;
    store = storePatternOnSuccess(store, { ...params, createdFromRequestId: "r6" });
    const found = findPattern(store, signature);
    expect(found?.id).toBe(firstId as string);
    expect(found?.successCount).toBe(2);
    expect(Object.keys(store.patterns).length).toBe(1);
  });

  test("buildSignature is deterministic and order-insensitive for likelyProjectAreas", () => {
    const sig1 = buildSignature({ primaryGoal: "Add login", likelyProjectAreas: ["auth", "screens"] });
    const sig2 = buildSignature({ primaryGoal: "Add login", likelyProjectAreas: ["screens", "auth"] });
    expect(sig1).toBe(sig2);
  });

  test("findPattern on an empty store returns undefined, never throws", () => {
    const store = createEmptyPatternStore();
    expect(findPattern(store, "anything")).toBeUndefined();
  });

  test("summarizePatternMatch references the real successCount, never a generic label", () => {
    let store = createEmptyPatternStore();
    const signature = buildSignature({ primaryGoal: "Add a login screen", likelyProjectAreas: ["auth"] });
    store = storePatternOnSuccess(store, {
      signature,
      understanding: { requestedDeliverables: [], explicitConstraints: [], likelyProjectAreas: ["auth"] },
      planOutline: {},
      criticFindingsAvoided: [],
      createdFromRequestId: "r7",
      acceptanceOverall: "accepted",
      unresolvedCriticFindingCount: 0,
      userCorrected: false,
    });
    const pattern = findPattern(store, signature)!;
    expect(summarizePatternMatch(pattern)).toContain("1 prior successful");
  });
});
