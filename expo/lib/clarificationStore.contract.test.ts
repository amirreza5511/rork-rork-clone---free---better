/**
 * AUN1 Phase 5 gap closure — clarificationStore failure-mode tests (Expo).
 *
 * Uses a controlled in-memory storage adapter mocked in place of the real
 * @react-native-async-storage/async-storage module (bun test's mock.module,
 * applied BEFORE the first import of clarificationStore/decisionTimeline so
 * every consumer sees the same mocked backend) so we can deterministically
 * simulate getItem/setItem/removeItem throwing, and simulate corrupted
 * persisted data — without any test-only branch in production code.
 */
import { describe, test, expect, mock, beforeEach } from "bun:test";

type FailureMode = "none" | "get" | "set" | "remove";
let failureMode: FailureMode = "none";
// One-shot failure counters model a realistic transient failure (e.g. the
// checkpoint write itself fails once) rather than the whole storage layer
// being permanently dead forever (which would also prevent the error LOG
// itself from ever persisting — an honest but separate scenario, not what
// these tests are demonstrating).
let failSetOnceRemaining = 0;
const backing = new Map<string, string>();

mock.module("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => {
      if (failureMode === "get") throw new Error("simulated getItem failure");
      return backing.has(k) ? backing.get(k)! : null;
    },
    setItem: async (k: string, v: string) => {
      if (failureMode === "set" && failSetOnceRemaining > 0) {
        failSetOnceRemaining -= 1;
        throw new Error("simulated setItem failure");
      }
      backing.set(k, v);
    },
    removeItem: async (k: string) => {
      if (failureMode === "remove") throw new Error("simulated removeItem failure");
      backing.delete(k);
    },
  },
}));

import { loadCheckpoint, saveCheckpoint, clearCheckpoint } from "./clarificationStore";
import { loadTimeline } from "./decisionTimeline";
import { createCheckpoint } from "./reasoningCore/clarification";
import type { UnderstandingResult } from "./reasoningCore/types";

function u(): UnderstandingResult {
  return {
    normalizedRequest: "make it better",
    primaryGoal: "make it better",
    requestedDeliverables: [],
    explicitConstraints: [],
    prohibitedChanges: [],
    affectedPlatforms: ["both"],
    likelyProjectAreas: [],
    ambiguities: ["vague"],
    assumptions: [],
    requiresClarification: true,
    clarificationQuestion: "What specifically should change?",
    semanticIntentConfidence: 0.4,
    source: "fast_path",
  };
}

describe("Phase 5 gap 1 — clarification_state_error is real, not a fabricated pass (Expo)", () => {
  beforeEach(() => {
    failureMode = "none";
    failSetOnceRemaining = 0;
    backing.clear();
  });

  test("load failure: returns null (never crashes) AND emits a real clarification_state_error decision", async () => {
    const projectId = "proj_load_fail_expo";
    failureMode = "get";
    const result = await loadCheckpoint(projectId);
    expect(result).toBeNull();
    failureMode = "none";
    const timeline = await loadTimeline(projectId);
    const errorEntries = timeline.entries.filter((e) => e.kind === "clarification_state_error");
    expect(errorEntries.length).toBeGreaterThan(0);
    expect(errorEntries[0].summary).toMatch(/load/i);
  });

  test("save failure: does not throw, does not fabricate a persisted checkpoint, AND emits clarification_state_error", async () => {
    const projectId = "proj_save_fail_expo";
    failureMode = "set";
    failSetOnceRemaining = 1; // only the checkpoint's own write fails; the error-log write that follows succeeds
    const chk = createCheckpoint("turn on dark mode", u(), [], "Where should dark mode live?");
    await saveCheckpoint(projectId, chk);
    failureMode = "none";
    expect(await loadCheckpoint(projectId)).toBeNull();
    const timeline = await loadTimeline(projectId);
    const errorEntries = timeline.entries.filter((e) => e.kind === "clarification_state_error");
    expect(errorEntries.length).toBeGreaterThan(0);
    expect(errorEntries[0].summary).toMatch(/save/i);
  });

  test("clear failure: does not throw AND emits clarification_state_error", async () => {
    const projectId = "proj_clear_fail_expo";
    failureMode = "none";
    const chk = createCheckpoint("turn on dark mode", u(), [], "Where should dark mode live?");
    await saveCheckpoint(projectId, chk);
    failureMode = "remove";
    await clearCheckpoint(projectId);
    failureMode = "none";
    const timeline = await loadTimeline(projectId);
    const errorEntries = timeline.entries.filter((e) => e.kind === "clarification_state_error");
    expect(errorEntries.length).toBeGreaterThan(0);
    expect(errorEntries[0].summary).toMatch(/clear/i);
  });

  test("corrupted/invalid persisted data: treated as no checkpoint (never crashes, never fabricates) AND emits clarification_state_error", async () => {
    const projectId = "proj_corrupt_expo";
    backing.set(`aun.clarification.v1.${projectId}`, JSON.stringify({ not: "a valid checkpoint" }));
    const result = await loadCheckpoint(projectId);
    expect(result).toBeNull();
    const timeline = await loadTimeline(projectId);
    const errorEntries = timeline.entries.filter((e) => e.kind === "clarification_state_error");
    expect(errorEntries.length).toBeGreaterThan(0);
    expect(errorEntries[0].summary).toMatch(/corrupted/i);
  });

  test("malformed (non-JSON) persisted data: treated as no checkpoint AND emits clarification_state_error", async () => {
    const projectId = "proj_malformed_json_expo";
    backing.set(`aun.clarification.v1.${projectId}`, "{not json");
    const result = await loadCheckpoint(projectId);
    expect(result).toBeNull();
    const timeline = await loadTimeline(projectId);
    const errorEntries = timeline.entries.filter((e) => e.kind === "clarification_state_error");
    expect(errorEntries.length).toBeGreaterThan(0);
  });

  test("happy path: no failures produces zero clarification_state_error events", async () => {
    const projectId = "proj_happy_expo";
    const chk = createCheckpoint("turn on dark mode", u(), [], "Where should dark mode live?");
    await saveCheckpoint(projectId, chk);
    const loaded = await loadCheckpoint(projectId);
    expect(loaded?.id).toBe(chk.id);
    await clearCheckpoint(projectId);
    expect(await loadCheckpoint(projectId)).toBeNull();
    const timeline = await loadTimeline(projectId);
    expect(timeline.entries.filter((e) => e.kind === "clarification_state_error").length).toBe(0);
  });
});
