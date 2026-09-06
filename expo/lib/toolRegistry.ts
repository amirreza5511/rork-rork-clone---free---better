/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 7 — Tool Registry.
 * Before this file, `toolSystemPrompt` in buildEngine.ts hand-assembled its
 * tool listing text from `mcpServers` plus two hardcoded built-in tool
 * descriptions inline — no single canonical list of every tool (MCP +
 * built-ins) with shared metadata existed anywhere. This is that one list,
 * built fresh from the real connected MCP servers every call (never a
 * stale cache), plus mobile's two real built-in tools.
 *
 * Section 8 (Tool Capability Model) groundwork: each entry now carries a
 * real `inputSchema` when the source provides one (MCP tools do; mobile's
 * two built-ins declare their own minimal schema here since they have no
 * server to report one).
 */
import type { McpServer } from "@/lib/mcp";

export type ToolKind = "mcp" | "builtin";

export interface ToolDefinition {
  /** Stable id used by ToolCall.name for built-ins, or "<server>.<tool>" for MCP tools. */
  id: string;
  kind: ToolKind;
  /** Display name, e.g. "DeepWiki.ask_question" or "search_project". */
  name: string;
  description: string;
  /** Present when the source declares one (all MCP tools; built-ins declare their own here). */
  inputSchema?: Record<string, unknown>;
  /** Which connected MCP server this came from — undefined for built-ins. */
  serverName?: string;
}

const BUILTIN_TOOLS: ToolDefinition[] = [
  {
    id: "search_project",
    kind: "builtin",
    name: "search_project",
    description: "Search this project's own files (filenames, exported symbols, purpose, raw text) via its structural index — use before assuming a file doesn't exist.",
    inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  {
    id: "delegate_to_agent",
    kind: "builtin",
    name: "delegate_to_agent",
    description: "Split a big request across specialist sub-agents (researcher/frontend/backend/tester) and use their reports.",
    inputSchema: { type: "object", properties: { request: { type: "string" } }, required: ["request"] },
  },
];

/**
 * Builds the one canonical tool list for this turn: every real connected
 * MCP server's tools (fresh, not cached) plus mobile's two built-ins.
 * `call_mcp_tool`'s own dispatch id is intentionally NOT listed as a
 * separate registry entry — each MCP tool gets its own entry with a
 * fully-qualified id so ranking/selection reasons about the ACTUAL tool,
 * not the generic dispatcher.
 */
export function buildToolRegistry(mcpServers: McpServer[]): ToolDefinition[] {
  const mcpEntries: ToolDefinition[] = mcpServers.flatMap((s) =>
    s.tools.map((t) => ({
      id: `${s.name}.${t.name}`,
      kind: "mcp" as const,
      name: `${s.name}.${t.name}`,
      description: t.description ?? "",
      inputSchema: t.inputSchema,
      serverName: s.name,
    })),
  );
  return [...mcpEntries, ...BUILTIN_TOOLS];
}

export function findToolDefinition(registry: ToolDefinition[], id: string): ToolDefinition | undefined {
  return registry.find((t) => t.id === id);
}

/**
 * AUN2 Phase 3, Section 6 (Dynamic Tool Discovery) — before this, mobile's
 * built-in tool listing/usage-example text in `toolSystemPrompt` was two
 * separate hand-typed strings that had to be kept in sync with this
 * registry's BUILTIN_TOOLS by hand. These two helpers generate that text
 * FROM the registry's own data (name/description/inputSchema) so the prompt
 * can never drift from what's actually registered — true discovery, not a
 * fixed list duplicated in two places.
 */
export function formatBuiltinToolListing(registry: ToolDefinition[]): string[] {
  return registry
    .filter((t) => t.kind === "builtin")
    .map((t) => `  - ${t.name}: ${t.description}`);
}

/** Builds one example arg value per declared schema property (its own description, or the property name as a fallback placeholder). */
function exampleArgsFor(tool: ToolDefinition): Record<string, string> {
  const props = (tool.inputSchema?.properties ?? {}) as Record<string, { description?: string }>;
  const example: Record<string, string> = {};
  for (const key of Object.keys(props)) {
    example[key] = `<${props[key]?.description ?? key}>`;
  }
  return example;
}

export function formatBuiltinToolUsageBlocks(registry: ToolDefinition[]): string[] {
  return registry
    .filter((t) => t.kind === "builtin")
    .map((t) => ["```tool:" + t.id, JSON.stringify(exampleArgsFor(t)), "```"].join("\n"));
}

/** Honest count summary — never silently hides how many tools are actually registered. */
export function formatToolRegistrySummary(registry: ToolDefinition[]): string {
  const mcpCount = registry.filter((t) => t.kind === "mcp").length;
  const builtinCount = registry.filter((t) => t.kind === "builtin").length;
  return `${registry.length} tool(s) registered: ${mcpCount} MCP, ${builtinCount} built-in.`;
}
