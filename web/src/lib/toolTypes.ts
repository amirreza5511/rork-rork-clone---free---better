/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 2 — Universal Tool
 * Interface. Web mirror of expo/lib/toolTypes.ts — same shapes, same
 * semantics. Before this file, web's tool-round loop in aiEngine.ts (like
 * mobile's) had no shared ToolCall/ToolResult shape across its tool kinds.
 */

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResult {
  ok: boolean;
  output: string;
  error?: string;
}

export function toolSuccess(output: string): ToolResult {
  return { ok: true, output };
}

export function toolFailure(message: string): ToolResult {
  return { ok: false, output: `Tool error: ${message}`, error: message };
}

export function formatToolResult(result: ToolResult): string {
  return result.output;
}
