/**
 * AUN Autonomous Conversation & Project Leadership Sprint — Section 17
 * (Canonical BuildSession) contract tests.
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

import {
  emptyBuildSession,
  loadBuildSession,
  updateBuildSession,
  resumeBuildSession,
  formatBuildSessionSummary,
} from "@/lib/buildSession";

describe("buildSession", () => {
  beforeEach(() => {
    store.clear();
  });

  test("loads an empty session for a project never written", async () => {
    const s = await loadBuildSession("proj_a");
    expect(s.projectId).toBe("proj_a");
    expect(s.version).toBe(0);
    expect(s.goalStatement).toBeNull();
  });

  test("updateBuildSession persists and bumps version atomically", async () => {
    const s1 = await updateBuildSession("proj_a", (s) => ({ ...s, goalStatement: "Build a bakery site" }));
    expect(s1.version).toBe(1);
    const s2 = await loadBuildSession("proj_a");
    expect(s2.goalStatement).toBe("Build a bakery site");
    expect(s2.version).toBe(1);
  });

  test("resumeBuildSession bumps reconnectCount without losing other fields", async () => {
    await updateBuildSession("proj_a", (s) => ({ ...s, goalStatement: "Build a bakery site" }));
    const resumed = await resumeBuildSession("proj_a");
    expect(resumed.reconnectCount).toBe(1);
    expect(resumed.goalStatement).toBe("Build a bakery site");
  });

  test("two projects never share session state", async () => {
    await updateBuildSession("proj_a", (s) => ({ ...s, goalStatement: "Project A goal" }));
    await updateBuildSession("proj_b", (s) => ({ ...s, goalStatement: "Project B goal" }));
    const a = await loadBuildSession("proj_a");
    const b = await loadBuildSession("proj_b");
    expect(a.goalStatement).toBe("Project A goal");
    expect(b.goalStatement).toBe("Project B goal");
  });

  test("rejected directions remain rejected across reconnect", async () => {
    await updateBuildSession("proj_a", (s) => ({
      ...s,
      rejectedDirections: [...s.rejectedDirections, { kind: "architecture", summary: "single page", rejectedAt: Date.now() }],
    }));
    const resumed = await resumeBuildSession("proj_a");
    expect(resumed.rejectedDirections.length).toBe(1);
    expect(resumed.rejectedDirections[0].kind).toBe("architecture");
  });

  test("concurrent updates on the same project never lose an update (atomicity)", async () => {
    const writes = Array.from({ length: 20 }, (_, i) =>
      updateBuildSession("proj_a", (s) => ({ ...s, acceptedRequirements: [...s.acceptedRequirements, `req_${i}`] })),
    );
    await Promise.all(writes);
    const final = await loadBuildSession("proj_a");
    expect(final.acceptedRequirements.length).toBe(20);
    expect(final.version).toBe(20);
  });

  test("a corrupt/missing record safely resolves to a fresh session, never throws", async () => {
    store.set("aun.buildSession.v1.proj_bad", "not json{{{");
    const s = await loadBuildSession("proj_bad");
    expect(s.projectId).toBe("proj_bad");
    expect(s.version).toBe(0);
  });

  test("formatBuildSessionSummary names an active background job so it is resumed, never restarted", () => {
    const s = { ...emptyBuildSession("proj_a"), activeBackgroundJobId: "job_123", reconnectCount: 1 };
    const summary = formatBuildSessionSummary(s);
    expect(summary).toContain("job_123");
    expect(summary).toContain("reconnect #1");
  });

  test("completed output completion state reflected honestly in the summary", () => {
    const s = { ...emptyBuildSession("proj_a"), completionState: "completed" as const };
    const summary = formatBuildSessionSummary(s);
    expect(summary).toContain("completed");
  });
});
