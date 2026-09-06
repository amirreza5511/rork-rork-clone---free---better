/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 7 — Tool Registry.
 * Web mirror of expo/lib/toolRegistry.ts. Web's built-in tool set is wider
 * than mobile's (confirmed via toolSelector.ts: web already reasons about
 * web_search/project search/connected services alongside MCP), but the
 * two REAL, universally-available built-ins wired into every tool-round
 * loop today are the same two as mobile — search_project and
 * delegate_to_agent — so this registry lists exactly those plus whatever
 * MCP servers are actually connected, honestly, rather than listing
 * capabilities that aren't uniformly wired yet.
 */
import type { McpServer } from "@/lib/mcp";

export type ToolKind = "mcp" | "builtin";

export interface ToolDefinition {
  id: string;
  kind: ToolKind;
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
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
 * AUN2 Phase 3, Section 6 (Dynamic Tool Discovery) — mirrors
 * expo/lib/toolRegistry.ts. Generates built-in tool listing/usage text FROM
 * this registry's own BUILTIN_TOOLS data instead of callers hand-typing a
 * second copy that can drift out of sync.
 */
export function formatBuiltinToolListing(registry: ToolDefinition[]): string[] {
  return registry
    .filter((t) => t.kind === "builtin")
    .map((t) => `  - ${t.name}: ${t.description}`);
}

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

export function formatToolRegistrySummary(registry: ToolDefinition[]): string {
  const mcpCount = registry.filter((t) => t.kind === "mcp").length;
  const builtinCount = registry.filter((t) => t.kind === "builtin").length;
  return `${registry.length} tool(s) registered: ${mcpCount} MCP, ${builtinCount} built-in.`;
}
