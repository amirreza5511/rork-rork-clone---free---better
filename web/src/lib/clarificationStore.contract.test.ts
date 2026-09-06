/**
 * AUN1 Phase 5 gap closure — clarificationStore failure-mode tests (web).
 *
 * bun:test has no browser globals, so a minimal controlled localStorage
 * polyfill is installed on globalThis BEFORE clarificationStore/decisionTimeline
 * are imported — this is the real storage contract (getItem/setItem/removeItem),
 * not a bypass of the store's own logic, so failure injection here exercises
 * the exact same code path that runs in a real browser.
 */
import { describe, test, expect, beforeEach } from "bun:test";

type FailureMode = "none" | "get" | "set" | "remove";
let failureMode: FailureMode = "none";
let failSetOnceRemaining = 0;
const backing = new Map<string, string>();

(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => {
    if (failureMode === "get") throw new Error("simulated getItem failure");
    return backing.has(k) ? backing.get(k)! : null;
  },
  setItem: (k: string, v: string) => {
    if (failureMode === "set" && failSetOnceRemaining > 0) {
      failSetOnceRemaining -= 1;
      throw new Error("simulated setItem failure");
    }
    backing.set(k, v);
  },
  removeItem: (k: string) => {
    if (failureMode === "remove") throw new Error("simulated removeItem failure");
    backing.delete(k);
  },
  clear: () => backing.clear(),
  key: (i: number) => Array.from(backing.keys())[i] ?? null,
  get length() {
    return backing.size;
  },
} as Storage;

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

describe("Phase 5 gap 1 — clarification_state_error is real, not a fabricated pass (web)", () => {
  beforeEach(() => {
    failureMode = "none";
    failSetOnceRemaining = 0;
    backing.clear();
  });

  test("load failure: returns null (never crashes) AND emits a real clarification_state_error decision", () => {
    const projectId = "proj_load_fail_web";
    failureMode = "get";
    expect(loadCheckpoint(projectId)).toBeNull();
    failureMode = "none";
    const timeline = loadTimeline(projectId);
    const errorEntries = timeline.entries.filter((e) => e.kind === "clarification_state_error");
    expect(errorEntries.length).toBeGreaterThan(0);
    expect(errorEntries[0].summary).toMatch(/load/i);
  });

  test("save failure: does not throw, does not fabricate a persisted checkpoint, AND emits clarification_state_error", () => {
    const projectId = "proj_save_fail_web";
    failureMode = "set";
    failSetOnceRemaining = 1;
    const chk = createCheckpoint("turn on dark mode", u(), [], "Where should dark mode live?");
    saveCheckpoint(projectId, chk);
    failureMode = "none";
    expect(loadCheckpoint(projectId)).toBeNull();
    const timeline = loadTimeline(projectId);
    const errorEntries = timeline.entries.filter((e) => e.kind === "clarification_state_error");
    expect(errorEntries.length).toBeGreaterThan(0);
    expect(errorEntries[0].summary).toMatch(/save/i);
  });

  test("clear failure: does not throw AND emits clarification_state_error", () => {
    const projectId = "proj_clear_fail_web";
    const chk = createCheckpoint("turn on dark mode", u(), [], "Where should dark mode live?");
    saveCheckpoint(projectId, chk);
    failureMode = "remove";
    clearCheckpoint(projectId);
    failureMode = "none";
    const timeline = loadTimeline(projectId);
    const errorEntries = timeline.entries.filter((e) => e.kind === "clarification_state_error");
    expect(errorEntries.length).toBeGreaterThan(0);
    expect(errorEntries[0].summary).toMatch(/clear/i);
  });

  test("corrupted/invalid persisted data: treated as no checkpoint (never crashes, never fabricates) AND emits clarification_state_error", () => {
    const projectId = "proj_corrupt_web";
    backing.set(`aun.clarification.v1.${projectId}`, JSON.stringify({ not: "a valid checkpoint" }));
    expect(loadCheckpoint(projectId)).toBeNull();
    const timeline = loadTimeline(projectId);
    const errorEntries = timeline.entries.filter((e) => e.kind === "clarification_state_error");
    expect(errorEntries.length).toBeGreaterThan(0);
    expect(errorEntries[0].summary).toMatch(/corrupted/i);
  });

  test("malformed (non-JSON) persisted data: treated as no checkpoint AND emits clarification_state_error", () => {
    const projectId = "proj_malformed_json_web";
    backing.set(`aun.clarification.v1.${projectId}`, "{not json");
    expect(loadCheckpoint(projectId)).toBeNull();
    const timeline = loadTimeline(projectId);
    const errorEntries = timeline.entries.filter((e) => e.kind === "clarification_state_error");
    expect(errorEntries.length).toBeGreaterThan(0);
  });

  test("happy path: no failures produces zero clarification_state_error events", () => {
    const projectId = "proj_happy_web";
    const chk = createCheckpoint("turn on dark mode", u(), [], "Where should dark mode live?");
    saveCheckpoint(projectId, chk);
    const loaded = loadCheckpoint(projectId);
    expect(loaded?.id).toBe(chk.id);
    clearCheckpoint(projectId);
    expect(loadCheckpoint(projectId)).toBeNull();
    const timeline = loadTimeline(projectId);
    expect(timeline.entries.filter((e) => e.kind === "clarification_state_error").length).toBe(0);
  });
});
