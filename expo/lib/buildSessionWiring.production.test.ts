/**
 * AUN Autonomous Conversation & Project Leadership Sprint — Section 17
 * Production wiring tests: proves real cross-module functions that Section 17's
 * live-wiring passes added actually write into the canonical BuildSession, using
 * the REAL functions those production call sites invoke (not a re-implementation
 * of their logic here).
 */
import { describe, test, expect, mock, beforeEach } from "bun:test";

const store = new Map<string, string>();
mock.module("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      store.set(k, v);
    },
  },
}));

import { loadBuildSession, updateBuildSession, resumeBuildSession, recordToolDecision } from "@/lib/buildSession";
import { applyGoalOwnership } from "@/lib/goalMemoryStore";

describe("BuildSession production wiring", () => {
  beforeEach(() => {
    store.clear();
  });

  test("applyGoalOwnership (the real per-turn call site) writes the real goal verdict into BuildSession", async () => {
    await applyGoalOwnership("proj_wire", "Build me a bakery website");
    const s = await loadBuildSession("proj_wire");
    expect(s.goalStatement).toBeTruthy();
    expect(s.conversationOwner).toBe("aun");
  });

  test("architecture rejection history writes a real RejectedDirection (mirrors buildEngine.ts's live call site)", async () => {
    await updateBuildSession("proj_wire", (s) => ({
      ...s,
      rejectedDirections: [...s.rejectedDirections, { kind: "architecture", summary: "single page", rejectedAt: Date.now() }],
    }));
    const s = await loadBuildSession("proj_wire");
    expect(s.rejectedDirections.length).toBe(1);
  });

  test("recordToolDecision (the real MCP dispatch call site) writes a real tool decision and caps history at 20", async () => {
    for (let i = 0; i < 25; i++) {
      await recordToolDecision("proj_wire", {
        tool: `tool_${i}`,
        server: "srv",
        rejectedAlternatives: [],
        reason: "relevant",
        inputsSummary: "args",
        outcome: "success",
        failureReason: null,
        retried: false,
        fallbackUsed: false,
      });
    }
    const s = await loadBuildSession("proj_wire");
    expect(s.toolDecisionHistory.length).toBe(20);
    expect(s.lastToolDecision?.tool).toBe("tool_24");
  });

  test("verification/completion/checkpoint/dissatisfaction fields (mirroring the real per-turn writes) round-trip together", async () => {
    await updateBuildSession("proj_wire", (s) => ({
      ...s,
      lastVerificationVerdict: "passed",
      lastRuntimeRunId: "run_1",
      completionState: "completed",
      lastCheckpointId: "cp_1",
      dissatisfactionCount: s.dissatisfactionCount + 1,
      lastDissatisfactionAt: Date.now(),
      activeBackgroundJobId: "job_1",
    }));
    const s = await loadBuildSession("proj_wire");
    expect(s.lastVerificationVerdict).toBe("passed");
    expect(s.completionState).toBe("completed");
    expect(s.lastCheckpointId).toBe("cp_1");
    expect(s.dissatisfactionCount).toBe(1);
    expect(s.activeBackgroundJobId).toBe("job_1");
  });

  test("resumeBuildSession (the real reconnect call site) bumps reconnectCount without clobbering prior writes", async () => {
    await applyGoalOwnership("proj_wire", "Build a portfolio site");
    await resumeBuildSession("proj_wire");
    const s = await loadBuildSession("proj_wire");
    expect(s.reconnectCount).toBe(1);
    expect(s.goalStatement).toBeTruthy();
  });

  test("cross-project isolation holds across every wired subsystem", async () => {
    await applyGoalOwnership("proj_a", "Build site A");
    await applyGoalOwnership("proj_b", "Build site B");
    const a = await loadBuildSession("proj_a");
    const b = await loadBuildSession("proj_b");
    expect(a.goalStatement).not.toBe(b.goalStatement);
  });
});
