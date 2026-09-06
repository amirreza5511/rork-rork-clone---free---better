import { describe, expect, test, beforeEach } from "bun:test";
import { recordSharedFinding, getSharedFindings, formatSharedMemory, clearSharedMemory } from "@/lib/agentSharedMemory";
import { verifyAgentOutput } from "@/lib/agentVerification";
import { TASK_ROLES } from "@/lib/agentTasks";

describe("agentSharedMemory (Phase 5 Section 20)", () => {
  const graphId = "graph_test_1";
  beforeEach(() => clearSharedMemory(graphId));

  test("records and retrieves real findings for one collaboration session", () => {
    recordSharedFinding(graphId, { taskId: "t1", role: "frontend", note: "Built the login screen", evidence: ["LoginScreen.tsx"] });
    recordSharedFinding(graphId, { taskId: "t2", role: "backend", note: "Added /login endpoint", evidence: ["server.ts"] });
    const findings = getSharedFindings(graphId);
    expect(findings.length).toBe(2);
    expect(findings[0].role).toBe("frontend");
  });

  test("formats shared memory as a readable prompt block referencing prior evidence", () => {
    recordSharedFinding(graphId, { taskId: "t1", role: "backend", note: "Added /login endpoint", evidence: ["server.ts"] });
    const block = formatSharedMemory(graphId);
    expect(block).toContain("backend");
    expect(block).toContain("server.ts");
  });

  test("empty session has no findings and an empty prompt block", () => {
    expect(getSharedFindings(graphId).length).toBe(0);
    expect(formatSharedMemory(graphId)).toBe("");
  });

  test("clearing a session removes its findings", () => {
    recordSharedFinding(graphId, { taskId: "t1", role: "frontend", note: "note", evidence: [] });
    clearSharedMemory(graphId);
    expect(getSharedFindings(graphId).length).toBe(0);
  });

  test("registered role set includes all five new specialist roles", () => {
    for (const role of ["architect", "api", "devops", "security", "documentation"]) {
      expect(TASK_ROLES).toContain(role as (typeof TASK_ROLES)[number]);
    }
  });
});

describe("agentVerification (Phase 5 Section 26)", () => {
  test("passes when produced content genuinely reflects the stated verification/expected output", () => {
    const task = { role: "frontend" as const, objective: "add login button", expectedOutput: "a login button component", verification: "LoginButton renders and calls onPress" };
    const files = [{ path: "LoginButton.tsx", content: "export function LoginButton({ onPress }) { return <button onPress={onPress}>Login</button>; }" }];
    const verdict = verifyAgentOutput(task, files);
    expect(verdict.passed).toBe(true);
  });

  test("rejects an empty change set", () => {
    const task = { role: "frontend" as const, objective: "x", expectedOutput: "x", verification: "x" };
    const verdict = verifyAgentOutput(task, []);
    expect(verdict.passed).toBe(false);
    expect(verdict.reasons.join(" ")).toContain("no in-scope files");
  });

  test("rejects when none of the stated verification/expected-output terms appear anywhere in the output", () => {
    const task = { role: "backend" as const, objective: "add payment webhook", expectedOutput: "a stripe webhook handler", verification: "webhook validates signature and stores transaction" };
    const files = [{ path: "unrelated.ts", content: "export const foo = 1;" }];
    const verdict = verifyAgentOutput(task, files);
    expect(verdict.passed).toBe(false);
  });

  test("security role output containing eval() is rejected by role-specific check", () => {
    const task = { role: "security" as const, objective: "audit for unsafe eval", expectedOutput: "a security report", verification: "no unsafe eval usage remains" };
    const files = [{ path: "report.md", content: "Found risky code: eval(userInput) should be removed." }];
    const verdict = verifyAgentOutput(task, files);
    expect(verdict.passed).toBe(false);
    expect(verdict.reasons.join(" ")).toContain("eval");
  });

  test("documentation role producing no markdown/comment content is rejected", () => {
    const task = { role: "documentation" as const, objective: "document the API", expectedOutput: "updated docs", verification: "docs describe the endpoint" };
    const files = [{ path: "config.json", content: '{"endpoint": true}' }];
    const verdict = verifyAgentOutput(task, files);
    expect(verdict.passed).toBe(false);
  });

  test("rejected out-of-scope files are surfaced as a real reason", () => {
    const task = { role: "frontend" as const, objective: "add button that renders", expectedOutput: "a button renders", verification: "button renders" };
    const files = [{ path: "Button.tsx", content: "export function Button() { return <button>render</button>; }" }];
    const verdict = verifyAgentOutput(task, files, ["secret.env"]);
    expect(verdict.reasons.join(" ")).toContain("secret.env");
  });
});
