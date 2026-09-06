/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 12 — Tool Sandbox.
 *
 * Before this file, a tool call had no wrapping isolation boundary at all —
 * `runOneToolCall` called straight through to `callMcpTool`/`planTasks`+
 * `runTask`/`searchProject` with nothing bounding how long it could run.
 * `relevanceCompress` (Section 14) only trims output AFTER a call succeeds —
 * it never protected against a call that simply never finishes.
 *
 * This module adds the one real, checkable isolation boundary that was
 * actually missing: a hard timeout around any tool call, so a hung/slow
 * remote MCP server can't stall the whole request indefinitely.
 *
 * Honest scope note: this does NOT sandbox a tool's memory/filesystem/
 * network access — that would require a real OS-level sandbox this app has
 * no way to provide from inside a React Native/browser runtime. The real,
 * addressable gap for THIS environment is an unbounded wait, and that is
 * what this closes.
 */

export class ToolTimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`${label} timed out after ${ms}ms`);
    this.name = "ToolTimeoutError";
  }
}

/** Runs a tool call with a real hard timeout, rejecting if it hasn't resolved in time. */
export async function runInToolSandbox<T>(label: string, run: () => Promise<T>, timeoutMs = 20000): Promise<T> {
  return Promise.race([
    run(),
    new Promise<T>((_, reject) => setTimeout(() => reject(new ToolTimeoutError(label, timeoutMs)), timeoutMs)),
  ]);
}
