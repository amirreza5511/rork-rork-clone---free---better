/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 13 — Tool Context
 * Injection. Before this file, `search_project` was the only tool kind
 * that received real, scoped context (the project index, passed in
 * directly at its call site) — `call_mcp_tool`/`delegate_to_agent` and
 * web's other tool branches received nothing beyond their own raw args,
 * a real asymmetry confirmed via direct read of `aiEngine.ts`'s tool-round
 * loops. This module gives every tool kind a small, real, scoped context
 * bundle: what project it's operating in and what it was actually asked
 * to do — not a copy of the whole prompt, just the minimum a tool needs
 * to do its job well. Identical shape/logic to mobile's toolContext.ts.
 */

export interface ToolContextInput {
  /** Which tool kind this context is for, e.g. "call_mcp_tool" */
  kind: string;
  args: Record<string, unknown>;
  /** Short, human-readable project identity — e.g. from projectSemanticModel/package.json, not the raw file list. */
  projectSummary?: string;
}

export interface ToolContext {
  kind: string;
  projectSummary: string;
  /** The tool's own args, echoed back verbatim so a call site can log/verify what was actually sent. */
  argsSummary: string;
}

/**
 * Builds the real, scoped context bundle for one tool call. Deliberately
 * small — this is not a second copy of the system prompt, just the
 * minimum identity + intent a tool needs that it wouldn't otherwise see.
 */
export function buildToolContext(input: ToolContextInput): ToolContext {
  return {
    kind: input.kind,
    projectSummary: input.projectSummary?.trim() || "this project (no declared identity available)",
    argsSummary: summarizeArgs(input.args),
  };
}

function summarizeArgs(args: Record<string, unknown>): string {
  const entries = Object.entries(args ?? {}).filter(([, v]) => v !== undefined && v !== "");
  if (entries.length === 0) return "no arguments";
  return entries.map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ");
}

/** Renders a ToolContext into the short line every dispatch call can prepend/append to its own real work. */
export function formatToolContext(context: ToolContext): string {
  return `[context: ${context.kind} in ${context.projectSummary} — ${context.argsSummary}]`;
}
