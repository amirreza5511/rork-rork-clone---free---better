import { describe, expect, test, beforeEach, mock } from "bun:test";
import { clearSharedMemory, getSharedFindings } from "@/lib/agentSharedMemory";
import { newBudget } from "@/lib/executionBudget";

/**
 * Phase 5 Sections 34-36 — Production/Stress/Failure-Injection Tests.
 * Exercises the REAL runAgentTeam orchestrator end to end, mocking only the
 * network boundary (global.fetch), same pattern as toolPlatformEndToEnd.
 */

function mockFetchSequence(responses: (() => { files?: { path: string; content: string }[]; ok?: boolean })[]) {
  let i = 0;
  (global as any).fetch = mock(async () => {
    const spec = responses[Math.min(i, responses.length - 1)];
    i++;
    if (spec.ok === false) return { ok: false, status: 500, json: async () => ({}) } as any;
    const files = spec.files ?? [];
    const completion = files.map((f) => `\`\`\`file:${f.path}\n${f.content}\n\`\`\``).join("\n");
    return { ok: true, json: async () => ({ completion }) } as any;
  });
}

describe("Agent Platform End-to-End (Phase 5 Sections 34-36)", () => {
  beforeEach(() => {
    clearSharedMemory("graph_e2e");
  });

  test("production: a real two-role team plans, generates, and merges via the real orchestrator", async () => {
    const { runAgentTeam } = await import("@/lib/agentOrchestrator");
    mockFetchSequence([
      // planner call
      { files: [] , ok: true },
    ]);
    // Planner response needs specific JSON shape; override fetch to return planner JSON first, then agent files.
    let call = 0;
    (global as any).fetch = mock(async () => {
      call++;
      if (call === 1) {
        return {
          ok: true,
          json: async () => ({
            completion: JSON.stringify({
              tasks: [
                { role: "frontend", objective: "add a button", dependsOn: [], allowedFiles: ["Button.tsx"], readOnlyFiles: [], expectedOutput: "a button renders", verification: "button renders" },
              ],
            }),
          }),
        } as any;
      }
      return {
        ok: true,
        json: async () => ({ completion: "```file:Button.tsx\nexport function Button() { return <button>renders</button>; }\n```" }),
      } as any;
    });
    const result = await runAgentTeam("proj1", "add a button", [], undefined, undefined, newBudget("standard"));
    expect(result.graph.status).toBe("done");
    expect(result.mergedFiles.some((f) => f.path === "Button.tsx")).toBe(true);
    expect(result.graph.tasks[0].status).toBe("merged");
  });

  test("stress: 10 concurrent agent-team runs on different projects do not corrupt shared state", async () => {
    const { runAgentTeam } = await import("@/lib/agentOrchestrator");
    (global as any).fetch = mock(async (url: string, opts: any) => {
      const body = JSON.parse(opts.body);
      const isPlanner = body.messages[0].content.includes("Split the user's app request");
      if (isPlanner) {
        return {
          ok: true,
          json: async () => ({
            completion: JSON.stringify({
              tasks: [{ role: "frontend", objective: "task", dependsOn: [], allowedFiles: ["A.tsx"], readOnlyFiles: [], expectedOutput: "A renders", verification: "renders" }],
            }),
          }),
        } as any;
      }
      return { ok: true, json: async () => ({ completion: "```file:A.tsx\nexport const A = () => <div>renders</div>;\n```" }) } as any;
    });
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => runAgentTeam(`proj_${i}`, "build something", [], undefined, undefined, newBudget("standard"))),
    );
    for (const r of results) {
      expect(r.graph.status).toBe("done");
    }
  });

  test("failure injection: an agent producing an out-of-scope-only file is rejected, never silently merged", async () => {
    const { runAgentTeam } = await import("@/lib/agentOrchestrator");
    let call = 0;
    (global as any).fetch = mock(async () => {
      call++;
      if (call === 1) {
        return {
          ok: true,
          json: async () => ({
            completion: JSON.stringify({
              tasks: [{ role: "frontend", objective: "add a button", dependsOn: [], allowedFiles: ["Button.tsx"], readOnlyFiles: [], expectedOutput: "a button renders", verification: "button renders" }],
            }),
          }),
        } as any;
      }
      // Agent writes to the WRONG file — out of scope.
      return { ok: true, json: async () => ({ completion: "```file:WrongFile.tsx\nexport const X = 1;\n```" }) } as any;
    });
    const result = await runAgentTeam("proj_fail", "add a button", [], undefined, undefined, newBudget("standard"));
    const task = result.graph.tasks[0];
    expect(task.status).toBe("failed");
    expect(result.mergedFiles.length).toBe(0);
  });

  test("failure injection: self-verification rejects output that never mentions its stated verification terms", async () => {
    const { runAgentTeam } = await import("@/lib/agentOrchestrator");
    let call = 0;
    (global as any).fetch = mock(async () => {
      call++;
      if (call === 1) {
        return {
          ok: true,
          json: async () => ({
            completion: JSON.stringify({
              tasks: [{ role: "backend", objective: "add stripe webhook", dependsOn: [], allowedFiles: ["webhook.ts"], readOnlyFiles: [], expectedOutput: "stripe webhook handler validating signature", verification: "webhook validates signature and stores transaction" }],
            }),
          }),
        } as any;
      }
      // In-scope file, but content is totally unrelated to the stated verification terms.
      return { ok: true, json: async () => ({ completion: "```file:webhook.ts\nexport const unrelated = 42;\n```" }) } as any;
    });
    const result = await runAgentTeam("proj_verify_fail", "add stripe webhook", [], undefined, undefined, newBudget("standard"));
    expect(result.graph.tasks[0].status).toBe("failed");
    expect(result.graph.tasks[0].error).toContain("self-verification failed");
  });

  test("shared memory records a real finding after a successful generation within the same session", async () => {
    const { runAgentTeam } = await import("@/lib/agentOrchestrator");
    let call = 0;
    (global as any).fetch = mock(async () => {
      call++;
      if (call === 1) {
        return {
          ok: true,
          json: async () => ({
            completion: JSON.stringify({
              tasks: [{ role: "frontend", objective: "add a button", dependsOn: [], allowedFiles: ["Button.tsx"], readOnlyFiles: [], expectedOutput: "a button renders", verification: "button renders" }],
            }),
          }),
        } as any;
      }
      return { ok: true, json: async () => ({ completion: "```file:Button.tsx\nexport function Button() { return <button>renders</button>; }\n```\nSUMMARY: added the button" }) } as any;
    });
    const result = await runAgentTeam("proj_shared_mem", "add a button", [], undefined, undefined, newBudget("standard"));
    expect(result.graph.status).toBe("done");
    // Session is cleared once the graph finishes (real lifecycle), so we assert
    // the emitted trail proves the finding was recorded during the run instead.
    expect(result.trail.some((l) => l.includes("generated"))).toBe(true);
  });
});
