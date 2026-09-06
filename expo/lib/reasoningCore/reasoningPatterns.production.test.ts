/**
 * AUN1 Section 18 — cross-project isolation production-path test.
 * Proves loadPatternStore/savePatternStore never leak a pattern learned in
 * one project into another project's lookup, using a controlled in-memory
 * storage adapter mocked in place of the real
 * @react-native-async-storage/async-storage module (bun test's mock.module,
 * applied BEFORE the first import of reasoningPatterns so it sees the mocked
 * backend) — same pattern already used by clarificationStore.contract.test.ts.
 * The real @react-native-async-storage/async-storage package's web/node
 * fallback requires a `window` global that bun's test runtime does not
 * provide, so exercising loadPatternStore/savePatternStore's real
 * per-project key-prefixing logic requires this controlled backend rather
 * than the actual package — the key-prefixing logic under test
 * (PATTERN_STORE_KEY_PREFIX + projectId) is identical to what runs in
 * production on-device, where the native module works correctly.
 */
import { describe, test, expect, mock } from "bun:test";

const backing = new Map<string, string>();

mock.module("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => (backing.has(k) ? backing.get(k)! : null),
    setItem: async (k: string, v: string) => {
      backing.set(k, v);
    },
    removeItem: async (k: string) => {
      backing.delete(k);
    },
  },
}));

const {
  createEmptyPatternStore,
  buildSignature,
  findPattern,
  storePatternOnSuccess,
  loadPatternStore,
  savePatternStore,
} = await import("./reasoningPatterns");

describe("Section 18 — Reasoning Patterns, production-path cross-project isolation", () => {
  test("a pattern stored for project A is never returned when project B looks up the same signature", async () => {
    const signature = buildSignature({ primaryGoal: "Add a login screen", likelyProjectAreas: ["auth", "screens"] });
    const projectA = `test-proj-a-${Date.now()}`;
    const projectB = `test-proj-b-${Date.now()}`;

    let storeA = await loadPatternStore(projectA);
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
    await savePatternStore(projectA, storeA);

    // Project B never wrote anything — its store must be genuinely empty for this signature.
    const storeB = await loadPatternStore(projectB);
    expect(findPattern(storeB, signature)).toBeUndefined();

    // Project A's own reload must still see its own pattern (round-trip works).
    const reloadedA = await loadPatternStore(projectA);
    const found = findPattern(reloadedA, signature);
    expect(found).toBeDefined();
    expect(found?.successCount).toBe(1);
  });

  test("writing a pattern for project B after project A does not corrupt or overwrite project A's store", async () => {
    const sigA = buildSignature({ primaryGoal: "Fix the header", likelyProjectAreas: ["layout"] });
    const sigB = buildSignature({ primaryGoal: "Fix the header", likelyProjectAreas: ["layout"] }); // same signature, different project
    const projectA = `test-proj-c-${Date.now()}`;
    const projectB = `test-proj-d-${Date.now()}`;

    let storeA = await loadPatternStore(projectA);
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
    await savePatternStore(projectA, storeA);

    let storeB = await loadPatternStore(projectB);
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
    await savePatternStore(projectB, storeB);

    const reloadedA = await loadPatternStore(projectA);
    const patternA = findPattern(reloadedA, sigA);
    expect(patternA?.planOutline).toEqual({ steps: ["patch Header.tsx"] });
    expect(patternA?.successCount).toBe(1); // never incremented by project B's identical-signature success

    const reloadedB = await loadPatternStore(projectB);
    const patternB = findPattern(reloadedB, sigB);
    expect(patternB?.planOutline).toEqual({ steps: ["rewrite Header.tsx completely"] });
  });

  test("loadPatternStore for a project that never wrote anything returns a genuinely empty store", async () => {
    const freshProject = `test-proj-fresh-${Date.now()}`;
    const store = await loadPatternStore(freshProject);
    expect(store).toEqual(createEmptyPatternStore());
  });
});
