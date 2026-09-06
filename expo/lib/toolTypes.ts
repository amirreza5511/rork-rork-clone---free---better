/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 2 — Universal Tool
 * Interface. Before this file, mobile's three tool kinds (search_project,
 * call_mcp_tool, delegate_to_agent) each had their own ad hoc
 * `args: Record<string, unknown>` parsed inline in buildEngine.ts's
 * runOneToolCall, returning a bare string with no way to distinguish
 * success from failure except string-sniffing a "Tool error:" prefix.
 * This is the ONE shared shape every tool call and result now goes
 * through — real types, not a cosmetic wrapper: callers can branch on
 * `result.ok` instead of parsing text.
 */

/** Which registry entry this call targets. */
export interface ToolCall {
  /** e.g. "search_project", "call_mcp_tool", "delegate_to_agent" */
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResult {
  ok: boolean;
  /** Human/model-readable output — always present, even on failure (a clear explanation). */
  output: string;
  /** Only set when ok is false — the raw error message, kept separate from `output` so callers never have to string-sniff. */
  error?: string;
}

export function toolSuccess(output: string): ToolResult {
  return { ok: true, output };
}

export function toolFailure(message: string): ToolResult {
  return { ok: false, output: `Tool error: ${message}`, error: message };
}

/** Renders a ToolResult back into the single string the model-facing conversation still expects — the one place that string boundary is crossed. */
export function formatToolResult(result: ToolResult): string {
  return result.output;
}
