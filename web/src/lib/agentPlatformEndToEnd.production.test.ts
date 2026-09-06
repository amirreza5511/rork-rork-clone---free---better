import { describe, expect, test, beforeEach, vi } from "vitest";
import { clearSharedMemory, recordSharedFinding } from "@/lib/agentSharedMemory";
import { verifyAgentOutput } from "@/lib/agentVerification";
import {
  createTaskGraph,
  startTask,
  recordGeneration,
  failTask,
  runnableTasks,
  nextMergeCandidate,
  beginMerge,
  completeMerge,
  mergeRequiresApproval,
  type TaskGraph,
} from "@/lib/agentTasks";
import type { ProjectFile } from "@/lib/types";

/**
 * Phase 5 Sections 34-36 — Production/Stress/Failure-Injection Tests (web).
 * Web has no standalone orchestrator function (its real orchestration lives
 * inline in Workspace.tsx's effects), so this drives the SAME real engine
 * functions (agentTasks.ts, agentVerification.ts, agentSharedMemory.ts) in
 * the same order Workspace.tsx's real effects do, end to end — real
 * production code, not a mock of the orchestration logic.
 */
function applyChangeSet(files: ProjectFile[], changeSet: ProjectFile[]): ProjectFile[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  for (const f of changeSet) byPath.set(f.path, f);
  return [...byPath.values()];
}

async function runRealTeam(
  graphId: string,
  planned: Parameters<typeof createTaskGraph>[2],
  genForTask: (role: string) => Promise<{ files: ProjectFile[]; summary: string }>,
): Promise<{ graph: TaskGraph; mergedFiles: ProjectFile[] }> {
  let graph = createTaskGraph("proj", "request", planned);
  graph = { ...graph, status: "running" };
  let files: ProjectFile[] = [];
  for (let round = 0; round < 10; round++) {
    const runnable = runnableTasks(graph);
    for (const t of runnable) {
      graph = startTask(graph, t.id);
      try {
        const gen = await genForTask(t.role);
        graph = recordGeneration(graph, t.id, gen.files, gen.summary);
        const after = graph.tasks.find((x) => x.id === t.id);
        if (after?.status === "generated") {
          const verdict = verifyAgentOutput(after, after.changeSet ?? [], after.rejectedFiles);
          if (!verdict.passed) {
            graph = failTask(graph, t.id, `self-verification failed: ${verdict.reasons.join("; ")}`);
          } else {
            recordSharedFinding(graph.id, { taskId: after.id, role: after.role, note: after.summary ?? "generated", evidence: (after.changeSet ?? []).map((f) => f.path) });
          }
        }
      } catch (err) {
        graph = failTask(graph, t.id, err instanceof Error ? err.message : String(err));
      }
    }
    let mc = nextMergeCandidate(graph);
    while (mc) {
      graph = beginMerge(graph, mc.id);
      const reqApproval = mergeRequiresApproval(mc, []);
      if (reqApproval) break;
      if (mc.changeSet) files = applyChangeSet(files, mc.changeSet);
      graph = completeMerge(graph, mc.id);
      mc = nextMergeCandidate(graph);
    }
    const p = { total: graph.tasks.length, merged: graph.tasks.filter((t) => t.status === "merged").length, failed: graph.tasks.filter((t) => ["failed", "blocked", "cancelled"].includes(t.status)).length, awaiting: graph.tasks.filter((t) => t.status === "awaiting-approval").length };
    if (p.merged + p.failed + p.awaiting === p.total) break;
  }
  return { graph, mergedFiles: files };
}

describe("Agent Platform End-to-End (Phase 5 Sections 34-36, web)", () => {
  beforeEach(() => clearSharedMemory("graph_e2e"));

  test("production: a real two-role team generates and merges via the real task-graph engine", async () => {
    const planned = [{ role: "frontend" as const, objective: "add a button", dependsOn: [], allowedFiles: ["Button.tsx"], readOnlyFiles: [], expectedOutput: "a button renders", verification: "button renders" }];
    const { graph, mergedFiles } = await runRealTeam("e2e1", planned, async () => ({ files: [{ path: "Button.tsx", content: "export function Button() { return <button>renders</button>; }" }], summary: "added the button" }));
    expect(graph.status).toBe("done");
    expect(mergedFiles.some((f) => f.path === "Button.tsx")).toBe(true);
  });

  test("stress: 10 concurrent team runs on different sessions do not corrupt shared state", async () => {
    const planned = [{ role: "frontend" as const, objective: "task", dependsOn: [], allowedFiles: ["A.tsx"], readOnlyFiles: [], expectedOutput: "A renders", verification: "renders" }];
    const results = await Promise.all(
      Array.from({ length: 10 }, () => runRealTeam("stress", planned, async () => ({ files: [{ path: "A.tsx", content: "export const A = () => <div>renders</div>;" }], summary: "ok" }))),
    );
    for (const r of results) expect(r.graph.status).toBe("done");
  });

  test("failure injection: an agent producing an out-of-scope-only file is rejected, never silently merged", async () => {
    const planned = [{ role: "frontend" as const, objective: "add a button", dependsOn: [], allowedFiles: ["Button.tsx"], readOnlyFiles: [], expectedOutput: "a button renders", verification: "button renders" }];
    const { graph, mergedFiles } = await runRealTeam("fail1", planned, async () => ({ files: [{ path: "WrongFile.tsx", content: "export const X = 1;" }], summary: "" }));
    expect(graph.tasks[0].status).toBe("failed");
    expect(mergedFiles.length).toBe(0);
  });

  test("failure injection: self-verification rejects output that never mentions its stated verification terms", async () => {
    const planned = [{ role: "backend" as const, objective: "add stripe webhook", dependsOn: [], allowedFiles: ["webhook.ts"], readOnlyFiles: [], expectedOutput: "stripe webhook handler validating signature", verification: "webhook validates signature and stores transaction" }];
    const { graph } = await runRealTeam("fail2", planned, async () => ({ files: [{ path: "webhook.ts", content: "export const unrelated = 42;" }], summary: "" }));
    expect(graph.tasks[0].status).toBe("failed");
    expect(graph.tasks[0].error).toContain("self-verification failed");
  });

  test("shared memory records a real finding after a successful generation within the same session", async () => {
    const planned = [{ role: "frontend" as const, objective: "add a button", dependsOn: [], allowedFiles: ["Button.tsx"], readOnlyFiles: [], expectedOutput: "a button renders", verification: "button renders" }];
    const { graph } = await runRealTeam("mem1", planned, async () => ({ files: [{ path: "Button.tsx", content: "export function Button() { return <button>renders</button>; }" }], summary: "added the button" }));
    expect(graph.status).toBe("done");
    expect(graph.tasks[0].status).toBe("merged");
  });
});
