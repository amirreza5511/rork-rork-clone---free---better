/**
 * AUN1 Section 18 — cross-project isolation production-path test (web mirror).
 * Proves loadPatternStore/savePatternStore never leak a pattern learned in
 * one project into another project's lookup.
 *
 * Runs under `bun test` (like the sibling reasoningCore *.test.ts files —
 * see vitest.config.ts's exclude comment), so bun:test's globals are used
 * and a minimal controlled localStorage polyfill is installed on globalThis
 * BEFORE the first import of reasoningPatterns — same pattern already used
 * by calibrationLedger.contract.test.ts and clarificationStore.contract.test.ts
 * — since bun's test runtime has no browser globals of its own.
 */
import { describe, test, expect, beforeEach } from "bun:test";

const backing = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (backing.has(k) ? backing.get(k)! : null),
  setItem: (k: string, v: string) => {
    backing.set(k, v);
  },
  removeItem: (k: string) => {
    backing.delete(k);
  },
  clear: () => {
    backing.clear();
  },
} as Storage;

const {
  createEmptyPatternStore,
  buildSignature,
  findPattern,
  storePatternOnSuccess,
  loadPatternStore,
  savePatternStore,
} = await import("./reasoningPatterns");

describe("Section 18 — Reasoning Patterns, production-path cross-project isolation", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test("a pattern stored for project A is never returned when project B looks up the same signature", () => {
    const signature = buildSignature({ primaryGoal: "Add a login screen", likelyProjectAreas: ["auth", "screens"] });
    const projectA = "test-proj-a";
    const projectB = "test-proj-b";

    let storeA = loadPatternStore(projectA);
    storeA = storePatternOnSuccess(storeA, {
      signature,
      understanding: { requestedDeliverables: ["login screen"], explicitConstraints: [], likelyProjectAreas: ["auth", "screens"] },
      planOutline: { steps: ["create LoginScreen.tsx"] },
      criticFindingsAvoided: [],
      createdFromRequestId: "reqA",
      acceptanceOverall: "accepted",
      unresolvedCriticFindingCount: 0,
      userCorrected: false,
    });
    savePatternStore(projectA, storeA);

    const storeB = loadPatternStore(projectB);
    expect(findPattern(storeB, signature)).toBeUndefined();

    const reloadedA = loadPatternStore(projectA);
    const found = findPattern(reloadedA, signature);
    expect(found).toBeDefined();
    expect(found?.successCount).toBe(1);
  });

  test("writing a pattern for project B after project A does not corrupt or overwrite project A's store", () => {
    const sigA = buildSignature({ primaryGoal: "Fix the header", likelyProjectAreas: ["layout"] });
    const sigB = buildSignature({ primaryGoal: "Fix the header", likelyProjectAreas: ["layout"] });
    const projectA = "test-proj-c";
    const projectB = "test-proj-d";

    let storeA = loadPatternStore(projectA);
    storeA = storePatternOnSuccess(storeA, {
      signature: sigA,
      understanding: { requestedDeliverables: [], explicitConstraints: [], likelyProjectAreas: ["layout"] },
      planOutline: { steps: ["patch Header.tsx"] },
      criticFindingsAvoided: [],
      createdFromRequestId: "reqA2",
      acceptanceOverall: "accepted",
      unresolvedCriticFindingCount: 0,
      userCorrected: false,
    });
    savePatternStore(projectA, storeA);

    let storeB = loadPatternStore(projectB);
    storeB = storePatternOnSuccess(storeB, {
      signature: sigB,
      understanding: { requestedDeliverables: [], explicitConstraints: [], likelyProjectAreas: ["layout"] },
      planOutline: { steps: ["rewrite Header.tsx completely"] },
      criticFindingsAvoided: [],
      createdFromRequestId: "reqB2",
      acceptanceOverall: "accepted",
      unresolvedCriticFindingCount: 0,
      userCorrected: false,
    });
    savePatternStore(projectB, storeB);

    const reloadedA = loadPatternStore(projectA);
    const patternA = findPattern(reloadedA, sigA);
    expect(patternA?.planOutline).toEqual({ steps: ["patch Header.tsx"] });
    expect(patternA?.successCount).toBe(1);

    const reloadedB = loadPatternStore(projectB);
    const patternB = findPattern(reloadedB, sigB);
    expect(patternB?.planOutline).toEqual({ steps: ["rewrite Header.tsx completely"] });
  });

  test("loadPatternStore for a project that never wrote anything returns a genuinely empty store", () => {
    const store = loadPatternStore("test-proj-fresh");
    expect(store).toEqual(createEmptyPatternStore());
  });
});
