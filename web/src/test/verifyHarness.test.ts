/**
 * Regression tests for the Verification Harness (Phase 6, Part 7).
 *
 * Contract pinned here:
 *  - Every check is a pure function over REAL store data and returns hard
 *    evidence lines with its verdict — it never passes without evidence
 *  - Overlapping queue runs, duplicate server-job links, orphan memory
 *    entries, missing checkpoint pairs, and conflicting parallel agent tasks
 *    are all detected as failures
 *  - Restart survival requires PROOF (startedAt changed) — same process or a
 *    v3 companion without startedAt can never pass
 */
import { describe, expect, it } from "vitest";

import type { AgentTask, TaskGraph } from "@/lib/agentTasks";
import type { Checkpoint, CheckpointStore } from "@/lib/checkpoints";
import type { ProjectMemory } from "@/lib/projectMemory";
import { emptyProjectMemory, applyBuildFacts } from "@/lib/projectMemory";
import type { PromptQueue, QueueItem } from "@/lib/promptQueue";
import {
  buildHarnessReport,
  checkAgentIsolation,
  checkCheckpointPair,
  checkDebuggerEvidenceFirst,
  checkMemoryGating,
  checkReattach,
  checkRestartSurvival,
  checkRollback,
  checkSequentialQueue,
  checkServerState,
  HARNESS_STEPS,
} from "@/lib/verifyHarness";

let n = 0;
const qi = (patch: Partial<QueueItem>): QueueItem => {
  n += 1;
  return { id: `q${n}`, prompt: `prompt ${n}`, status: "completed", logs: [], createdAt: n, ...patch };
};
const queue = (items: QueueItem[]): PromptQueue => ({ items, running: false, stopOnFailure: false, selectedOnly: null });

describe("step 1 — sequential queue", () => {
  it("fails with fewer than 3 completed items", () => {
    const r = checkSequentialQueue(queue([qi({ startedAt: 1, finishedAt: 2 })]));
    expect(r.status).toBe("fail");
    expect(r.evidence[0]).toContain("need 3+");
  });

  it("passes for 3 non-overlapping runs and fails on overlap", () => {
    const good = queue([qi({ startedAt: 10, finishedAt: 20 }), qi({ startedAt: 21, finishedAt: 30 }), qi({ startedAt: 31, finishedAt: 40 })]);
    expect(checkSequentialQueue(good).status).toBe("pass");
    const bad = queue([qi({ startedAt: 10, finishedAt: 20 }), qi({ startedAt: 15, finishedAt: 30 }), qi({ startedAt: 31, finishedAt: 40 })]);
    const r = checkSequentialQueue(bad);
    expect(r.status).toBe("fail");
    expect(r.evidence.some((e) => e.includes("OVERLAP"))).toBe(true);
  });
});

describe("step 2 — reattach without duplicates", () => {
  it("waits when nothing is server-linked, fails on duplicate job links", () => {
    expect(checkReattach(queue([qi({})])).status).toBe("waiting-user");
    const dup = queue([qi({ serverJobId: "job1" }), qi({ serverJobId: "job1" })]);
    const r = checkReattach(dup);
    expect(r.status).toBe("fail");
    expect(r.evidence[0]).toContain("DUPLICATE");
  });

  it("passes only when a recovered item completed with a server verdict", () => {
    const waiting = checkReattach(queue([qi({ serverJobId: "job1" })]));
    expect(waiting.status).toBe("waiting-user");
    const done = checkReattach(queue([qi({ serverJobId: "job1", lastCheckedAt: 100, status: "completed" })]));
    expect(done.status).toBe("pass");
  });
});

describe("step 3 — memory gating", () => {
  it("fails on empty memory, passes when every auto entry cites its build", () => {
    expect(checkMemoryGating(emptyProjectMemory("p")).status).toBe("fail");
    const m = applyBuildFacts(emptyProjectMemory("p"), [{ section: "features", key: "k", text: "Added a chart" }], { buildId: "b1", prompt: "x", files: [] }).memory;
    const r = checkMemoryGating(m);
    expect(r.status).toBe("pass");
    expect(r.evidence.some((e) => e.includes("b1"))).toBe(true);
  });

  it("detects orphan auto entries (extraction outside a commit)", () => {
    const m: ProjectMemory = {
      ...emptyProjectMemory("p"),
      version: 2,
      entries: [{ id: "e1", section: "features", key: "k", text: "orphan", locked: false, auto: true, createdAt: 1, updatedAt: 1 }],
    };
    const r = checkMemoryGating(m);
    expect(r.status).toBe("fail");
    expect(r.evidence.some((e) => e.includes("cite NO build"))).toBe(true);
  });
});

const cp = (patch: Partial<Checkpoint>): Checkpoint => {
  n += 1;
  return { id: `c${n}`, seq: n, kind: "post-build", label: "l", stable: false, base: "keyframe", files: [], fileCount: 1, createdAt: n, ...patch };
};
const store = (checkpoints: Checkpoint[]): CheckpointStore => ({ projectId: "p", seqCounter: n, checkpoints });

describe("steps 4-5 — checkpoints & rollback", () => {
  it("requires BOTH pre- and post-build for the same buildId", () => {
    expect(checkCheckpointPair(store([cp({ kind: "pre-build", buildId: "b1" })])).status).toBe("fail");
    expect(checkCheckpointPair(store([cp({ kind: "pre-build", buildId: "b1" }), cp({ kind: "post-build", buildId: "b1" })])).status).toBe("pass");
    // pair split across different builds does not count
    expect(checkCheckpointPair(store([cp({ kind: "pre-build", buildId: "b1" }), cp({ kind: "post-build", buildId: "b2" })])).status).toBe("fail");
  });

  it("rollback passes only when the rollback checkpoint carries the restored memory version", () => {
    const mem = emptyProjectMemory("p");
    expect(checkRollback(store([]), mem).status).toBe("waiting-user");
    expect(checkRollback(store([cp({ kind: "rollback" })]), mem).status).toBe("fail");
    expect(checkRollback(store([cp({ kind: "rollback", memoryVersion: 3 })]), mem).status).toBe("pass");
  });
});

describe("step 6 — debugger evidence-first", () => {
  it("fails without a Debug Report, passes when the report shows a diagnosis", () => {
    expect(checkDebuggerEvidenceFirst([{ role: "assistant", content: "hello" }], []).status).toBe("fail");
    const msgs = [{ role: "assistant", content: "🩺 Debug Report — round 1/3\ncategory: runtime-error\nconfidence: 72%" }];
    const r = checkDebuggerEvidenceFirst(msgs, []);
    expect(r.status).toBe("pass");
    expect(r.evidence[0]).toContain("diagnosis BEFORE action");
  });
});

const task = (patch: Partial<AgentTask>): AgentTask => {
  n += 1;
  return {
    id: `t${n}`,
    role: "frontend",
    objective: `task ${n}`,
    dependsOn: [],
    allowedFiles: [],
    readOnlyFiles: [],
    expectedOutput: "",
    status: "merged",
    retryCount: 0,
    logs: [],
    ...patch,
  } as AgentTask;
};
const graph = (tasks: AgentTask[]): TaskGraph => ({ projectId: "p", request: "r", status: "done", tasks, createdAt: 1, updatedAt: 2 }) as TaskGraph;

describe("step 7 — agent isolation", () => {
  it("needs 2+ merged tasks; overlapping runs sharing files are a violation", () => {
    expect(checkAgentIsolation(null).status).toBe("fail");
    expect(checkAgentIsolation(graph([task({})])).status).toBe("fail");
    const ok = graph([
      task({ allowedFiles: ["a.js"], startedAt: 1, finishedAt: 10 }),
      task({ allowedFiles: ["b.js"], startedAt: 5, finishedAt: 15 }), // overlap but no shared files
    ]);
    expect(checkAgentIsolation(ok).status).toBe("pass");
    const bad = graph([
      task({ allowedFiles: ["a.js"], startedAt: 1, finishedAt: 10 }),
      task({ allowedFiles: ["a.js"], startedAt: 5, finishedAt: 15 }), // overlap AND same file
    ]);
    const r = checkAgentIsolation(bad);
    expect(r.status).toBe("fail");
    expect(r.evidence.some((e) => e.includes("VIOLATION"))).toBe(true);
  });
});

describe("steps 8-9 — server state & restart proof", () => {
  it("server state passes only when queue+memory+checkpoints are all present", () => {
    expect(checkServerState([]).status).toBe("fail");
    const partial = [
      { kind: "queue", present: true },
      { kind: "memory", present: false },
      { kind: "checkpoints", present: true },
    ];
    expect(checkServerState(partial).status).toBe("fail");
    const full = partial.map((p) => ({ ...p, present: true }));
    expect(checkServerState(full).status).toBe("pass");
  });

  it("restart survival demands PROOF: startedAt must change and state must remain", () => {
    expect(checkRestartSurvival(null, null, true).status).toBe("waiting-user");
    expect(checkRestartSurvival({ startedAt: 100 }, null, true).status).toBe("waiting-user");
    // v3 companion without startedAt can never prove a restart
    expect(checkRestartSurvival({}, {}, true).status).toBe("fail");
    // same process = not restarted yet
    expect(checkRestartSurvival({ startedAt: 100 }, { startedAt: 100 }, true).status).toBe("waiting-user");
    // restarted + state present = pass; state lost = fail
    expect(checkRestartSurvival({ startedAt: 100 }, { startedAt: 200 }, true).status).toBe("pass");
    expect(checkRestartSurvival({ startedAt: 100 }, { startedAt: 200 }, false).status).toBe("fail");
  });
});

describe("report", () => {
  it("lists all 10 steps with honest totals", () => {
    const results = new Map([[1, { status: "pass" as const, evidence: ["3 items, zero overlap"] }]]);
    const report = buildHarnessReport(results);
    expect(HARNESS_STEPS).toHaveLength(10);
    for (const step of HARNESS_STEPS) expect(report).toContain(`${step.id}. `);
    expect(report).toContain("1 pass · 0 fail");
    expect(report).toContain("9 not checked");
    expect(report).toContain("· 3 items, zero overlap");
  });
});
