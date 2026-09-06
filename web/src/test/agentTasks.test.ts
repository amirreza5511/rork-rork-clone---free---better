/**
 * Phase 5 — Agent Tasks v1 regression tests.
 *
 * Pins the plan's list: overlapping-file conflict, dependency failure,
 * successful parallel run, failed merge rollback, single-agent retry,
 * refresh recovery, duplicate prevention — plus validation (cycles),
 * allowed-files enforcement, sequential merges, and the approval gates.
 */
import { describe, expect, it } from "vitest";

import type { AgentTask, PlannedTaskInput, TaskGraph } from "@/lib/agentTasks";
import {
  MAX_PARALLEL_AGENTS,
  approveMerge,
  beginMerge,
  completeMerge,
  createTaskGraph,
  dependentsOf,
  failTask,
  graphProgress,
  holdForApproval,
  loadTaskGraph,
  mergeRequiresApproval,
  mergeVerificationFailed,
  nextMergeCandidate,
  recordGeneration,
  recoverTaskGraphOnLoad,
  rejectMerge,
  retryTask,
  runnableTasks,
  saveTaskGraph,
  startTask,
  tasksConflict,
  validatePlannedTasks,
} from "@/lib/agentTasks";

const planned = (over: Partial<PlannedTaskInput> = {}): PlannedTaskInput => ({
  role: "frontend",
  objective: "Build the UI",
  dependsOn: [],
  allowedFiles: ["index.html"],
  readOnlyFiles: [],
  expectedOutput: "working page",
  verification: "smoke test",
  ...over,
});

/** graph: t0 owns index.html, t1 owns style.css, t2 owns index.html (conflicts with t0), t3 depends on t0. */
function demoGraph(): TaskGraph {
  const g = createTaskGraph("p1", "build a shop", [
    planned({ objective: "T0 layout", allowedFiles: ["index.html"] }),
    planned({ objective: "T1 styles", allowedFiles: ["style.css"] }),
    planned({ objective: "T2 header rewrite", allowedFiles: ["index.html", "app.js"] }),
    planned({ objective: "T3 wire it up", allowedFiles: ["main.js"], dependsOn: [0] }),
  ]);
  return { ...g, status: "running" };
}

describe("validation", () => {
  it("accepts a sane plan", () => {
    expect(validatePlannedTasks([planned(), planned({ allowedFiles: ["b.js"], dependsOn: [0] })])).toEqual([]);
  });

  it("rejects cycles, self-deps, out-of-range deps, empty plans", () => {
    expect(validatePlannedTasks([])).toContain("the planner produced zero tasks");
    expect(validatePlannedTasks([planned({ dependsOn: [0] })]).join(" ")).toContain("depends on itself");
    expect(validatePlannedTasks([planned({ dependsOn: [5] })]).join(" ")).toContain("out of range");
    const cyclic = [planned({ dependsOn: [1] }), planned({ allowedFiles: ["b.js"], dependsOn: [0] })];
    expect(validatePlannedTasks(cyclic).join(" ")).toContain("cycle");
  });

  it("requires allowed files for coding roles but not researcher/reviewer/tester", () => {
    expect(validatePlannedTasks([planned({ allowedFiles: [] })]).join(" ")).toContain("no allowed files");
    expect(validatePlannedTasks([planned({ role: "researcher", allowedFiles: [] })])).toEqual([]);
  });
});

describe("scheduling — parallel cap + overlapping-file conflict", () => {
  it("two NON-conflicting tasks run in parallel; the file-conflicting third waits", () => {
    const g = demoGraph();
    const runnable = runnableTasks(g);
    expect(runnable.map((t) => t.objective)).toEqual(["T0 layout", "T1 styles"]); // T2 conflicts with T0 on index.html
    expect(runnable.length).toBeLessThanOrEqual(MAX_PARALLEL_AGENTS);
  });

  it("a task sharing files with a RUNNING task is not schedulable until that task fully merges", () => {
    let g = demoGraph();
    g = startTask(g, g.tasks[0].id); // T0 running (owns index.html)
    expect(runnableTasks(g).some((t) => t.objective === "T2 header rewrite")).toBe(false);
    // generated (awaiting merge) still owns its files
    g = recordGeneration(g, g.tasks[0].id, [{ path: "index.html", content: "<html/>" }], "done");
    expect(runnableTasks(g).some((t) => t.objective === "T2 header rewrite")).toBe(false);
    // merged → files released
    g = beginMerge(g, g.tasks[0].id);
    g = completeMerge(g, g.tasks[0].id);
    expect(runnableTasks(g).some((t) => t.objective === "T2 header rewrite")).toBe(true);
  });

  it("dependencies gate scheduling: a dependent waits for its prerequisite to be MERGED, not just generated", () => {
    let g = createTaskGraph("p1", "r", [
      planned({ objective: "root", allowedFiles: ["a.js"] }),
      planned({ objective: "dependent", allowedFiles: ["b.js"], dependsOn: [0] }),
    ]);
    g = { ...g, status: "running" };
    g = startTask(g, g.tasks[0].id);
    g = recordGeneration(g, g.tasks[0].id, [{ path: "a.js", content: "x" }], "done");
    // generated (awaiting merge) is NOT merged — the dependent must keep waiting
    expect(runnableTasks(g).some((t) => t.objective === "dependent")).toBe(false);
    g = beginMerge(g, g.tasks[0].id);
    expect(runnableTasks(g).some((t) => t.objective === "dependent")).toBe(false);
    g = completeMerge(g, g.tasks[0].id);
    expect(runnableTasks(g).some((t) => t.objective === "dependent")).toBe(true);
  });

  it("never exceeds the parallel cap", () => {
    let g = createTaskGraph("p1", "r", [
      planned({ allowedFiles: ["a.js"] }),
      planned({ allowedFiles: ["b.js"] }),
      planned({ allowedFiles: ["c.js"] }),
    ]);
    g = { ...g, status: "running" };
    expect(runnableTasks(g)).toHaveLength(2);
    g = startTask(g, g.tasks[0].id);
    expect(runnableTasks(g)).toHaveLength(1);
    g = startTask(g, g.tasks[1].id);
    expect(runnableTasks(g)).toHaveLength(0);
  });

  it("duplicate prevention: startTask is a no-op from any non-pending state", () => {
    let g = demoGraph();
    g = startTask(g, g.tasks[0].id);
    const again = startTask(g, g.tasks[0].id);
    expect(again).toBe(g);
    expect(g.tasks[0].logs.filter((l) => l.includes("agent started"))).toHaveLength(1);
  });

  it("a draft/paused graph schedules nothing", () => {
    const g = { ...demoGraph(), status: "paused" as const };
    expect(runnableTasks(g)).toEqual([]);
  });
});

describe("isolated change sets — allowed-files enforcement", () => {
  it("out-of-scope files are REJECTED and kept as evidence; in-scope files land in the change set", () => {
    let g = demoGraph();
    g = startTask(g, g.tasks[0].id);
    g = recordGeneration(
      g,
      g.tasks[0].id,
      [
        { path: "index.html", content: "<html/>" },
        { path: "style.css", content: "body{}" }, // NOT allowed for T0
      ],
      "layout done",
    );
    const t = g.tasks[0];
    expect(t.status).toBe("generated");
    expect(t.changeSet?.map((f) => f.path)).toEqual(["index.html"]);
    expect(t.rejectedFiles).toEqual(["style.css"]);
  });

  it("all files out of scope → the task fails honestly (nothing mergeable)", () => {
    let g = demoGraph();
    g = startTask(g, g.tasks[0].id);
    g = recordGeneration(g, g.tasks[0].id, [{ path: "evil.js", content: "x" }], "");
    expect(g.tasks[0].status).toBe("failed");
    expect(g.tasks[0].error).toContain("OUT OF SCOPE");
  });

  it("tasksConflict detects overlapping ownership", () => {
    const a = { allowedFiles: ["x.js", "y.js"] } as AgentTask;
    const b = { allowedFiles: ["y.js"] } as AgentTask;
    const c = { allowedFiles: ["z.js"] } as AgentTask;
    expect(tasksConflict(a, b)).toBe(true);
    expect(tasksConflict(a, c)).toBe(false);
  });
});

describe("dependency failure & independent retry", () => {
  it("a failed required task blocks its dependents transitively", () => {
    const g0 = createTaskGraph("p1", "r", [
      planned({ objective: "root", allowedFiles: ["a.js"] }),
      planned({ objective: "mid", allowedFiles: ["b.js"], dependsOn: [0] }),
      planned({ objective: "leaf", allowedFiles: ["c.js"], dependsOn: [1] }),
    ]);
    const g = failTask({ ...g0, status: "running" }, g0.tasks[0].id, "boom");
    expect(g.tasks[0].status).toBe("failed");
    expect(g.tasks[1].status).toBe("blocked");
    expect(g.tasks[2].status).toBe("blocked");
    expect(dependentsOf(g, g.tasks[0].id)).toHaveLength(2);
  });

  it("retrying the failed task unblocks dependents and counts the retry", () => {
    const g0 = createTaskGraph("p1", "r", [
      planned({ objective: "root", allowedFiles: ["a.js"] }),
      planned({ objective: "leaf", allowedFiles: ["b.js"], dependsOn: [0] }),
    ]);
    let g = failTask({ ...g0, status: "running" }, g0.tasks[0].id, "boom");
    g = retryTask(g, g.tasks[0].id);
    expect(g.tasks[0].status).toBe("pending");
    expect(g.tasks[0].retryCount).toBe(1);
    expect(g.tasks[0].changeSet).toBeUndefined(); // fresh slate
    expect(g.tasks[1].status).toBe("pending"); // unblocked
  });

  it("retry is a no-op for non-failed tasks (duplicate prevention)", () => {
    const g = demoGraph();
    expect(retryTask(g, g.tasks[0].id)).toBe(g);
  });
});

describe("merge pipeline — sequential, verified, approval-gated", () => {
  function generatedGraph(): TaskGraph {
    let g = demoGraph();
    g = startTask(g, g.tasks[0].id);
    g = startTask(g, g.tasks[1].id);
    g = recordGeneration(g, g.tasks[0].id, [{ path: "index.html", content: "a" }], "t0");
    g = recordGeneration(g, g.tasks[1].id, [{ path: "style.css", content: "b" }], "t1");
    return g;
  }

  it("merges are strictly one at a time — no candidate while another merge is active", () => {
    let g = generatedGraph();
    const first = nextMergeCandidate(g);
    expect(first?.objective).toBe("T0 layout");
    g = beginMerge(g, first!.id);
    expect(nextMergeCandidate(g)).toBeNull(); // second generated task must wait
    // beginMerge on the second is refused while the first is merging
    expect(beginMerge(g, g.tasks[1].id)).toBe(g);
    g = completeMerge(g, first!.id);
    expect(nextMergeCandidate(g)?.objective).toBe("T1 styles");
  });

  it("failed merge verification = auto-rollback: task failed, dependents blocked, change set kept as evidence", () => {
    let g = generatedGraph();
    g = beginMerge(g, g.tasks[0].id);
    g = mergeVerificationFailed(g, g.tasks[0].id, "smoke test: white screen");
    expect(g.tasks[0].status).toBe("failed");
    expect(g.tasks[0].error).toContain("nothing was committed");
    expect(g.tasks[3].status).toBe("blocked"); // T3 depends on T0
    expect(g.tasks[0].changeSet).toBeDefined(); // evidence kept
  });

  it("database merges ALWAYS require approval; reviewer issues require approval; clean frontend merges don't", () => {
    const dbTask = { role: "database" } as AgentTask;
    const fe = { role: "frontend" } as AgentTask;
    expect(mergeRequiresApproval(dbTask, [])).toContain("explicit approval");
    expect(mergeRequiresApproval(fe, ["broken button"])).toContain("Reviewer flagged");
    expect(mergeRequiresApproval(fe, [])).toBeNull();
  });

  it("approve → back to generated with approved=true (gate skipped on re-merge); reject → cancelled + dependents blocked + change set discarded", () => {
    let g = generatedGraph();
    g = beginMerge(g, g.tasks[0].id);
    g = holdForApproval(g, g.tasks[0].id, "database changes always require your explicit approval");
    expect(g.tasks[0].status).toBe("awaiting-approval");
    expect(nextMergeCandidate(g)?.objective).toBe("T1 styles"); // approval never deadlocks the pipeline

    const approved = approveMerge(g, g.tasks[0].id);
    expect(approved.tasks[0].status).toBe("generated");
    expect(approved.tasks[0].approved).toBe(true);

    const rejected = rejectMerge(g, g.tasks[0].id);
    expect(rejected.tasks[0].status).toBe("cancelled");
    expect(rejected.tasks[0].changeSet).toBeUndefined();
    expect(rejected.tasks[3].status).toBe("blocked");
  });

  it("graph flips to done when every task reached a terminal state", () => {
    let g = createTaskGraph("p1", "r", [planned({ allowedFiles: ["a.js"] })]);
    g = { ...g, status: "running" as const };
    g = startTask(g, g.tasks[0].id);
    g = recordGeneration(g, g.tasks[0].id, [{ path: "a.js", content: "x" }], "done");
    g = beginMerge(g, g.tasks[0].id);
    g = completeMerge(g, g.tasks[0].id);
    expect(g.status).toBe("done");
    expect(graphProgress(g)).toMatchObject({ total: 1, merged: 1 });
  });
});

describe("refresh recovery — honest, never silent re-runs", () => {
  it("running generations become failed 'result unknown' with retry; generated change sets survive; graph pauses", () => {
    let g = demoGraph();
    g = startTask(g, g.tasks[0].id);
    g = startTask(g, g.tasks[1].id);
    g = recordGeneration(g, g.tasks[1].id, [{ path: "style.css", content: "b" }], "t1");
    const recovered = recoverTaskGraphOnLoad(g);
    expect(recovered.tasks[0].status).toBe("failed");
    expect(recovered.tasks[0].error).toContain("result unknown");
    expect(recovered.tasks[1].status).toBe("generated"); // persisted change set survives
    expect(recovered.tasks[1].changeSet).toBeDefined();
    expect(recovered.status).toBe("paused"); // nothing auto-starts without the user
    expect(recovered.tasks[3].status).toBe("blocked"); // T3 depended on interrupted T0
  });

  it("an interrupted MERGE becomes failed 'result unknown' pointing at the checkpoint panel for the truth", () => {
    let g = demoGraph();
    g = startTask(g, g.tasks[0].id);
    g = recordGeneration(g, g.tasks[0].id, [{ path: "index.html", content: "a" }], "t0");
    g = beginMerge(g, g.tasks[0].id);
    const recovered = recoverTaskGraphOnLoad(g);
    expect(recovered.tasks[0].status).toBe("failed");
    expect(recovered.tasks[0].error).toContain("merge interrupted");
  });

  it("a graph with nothing in flight is returned unchanged (no churn)", () => {
    const g = demoGraph();
    expect(recoverTaskGraphOnLoad(g)).toBe(g);
  });
});

describe("persistence", () => {
  it("save → load round-trips the graph including change sets", () => {
    let g = demoGraph();
    g = startTask(g, g.tasks[0].id);
    g = recordGeneration(g, g.tasks[0].id, [{ path: "index.html", content: "<html>x</html>" }], "done");
    saveTaskGraph(g);
    const loaded = loadTaskGraph("p1");
    expect(loaded?.tasks).toHaveLength(4);
    expect(loaded?.tasks[0].changeSet?.[0].content).toBe("<html>x</html>");
  });

  it("unknown project → null (no invented graphs)", () => {
    expect(loadTaskGraph("never-existed")).toBeNull();
  });
});
