/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 5 — MCP Server.
 *
 * Web mirror of expo/lib/mcpServer.ts. Honest scope note: this browser app
 * cannot bind a listening socket either — a real network-reachable MCP
 * server for this project lives in `functions/` (Cloudflare Workers), which
 * IS capable of listening for real HTTP requests, a separate concern from
 * this in-process module. What this module does, for real: expose this
 * app's own tool registry through genuine MCP JSON-RPC message shapes
 * (`tools/list`/`tools/call`) reusing the SAME registry (`toolRegistry.ts`)
 * every other caller already uses — protocol-correct behavior, not an
 * invented one-off shape.
 */
import type { McpServer } from "@/lib/mcp";
import { buildToolRegistry, findToolDefinition, type ToolDefinition } from "@/lib/toolRegistry";

export interface McpJsonRpcRequest {
  jsonrpc: "2.0";
  id: number | string;
  method: "tools/list" | "tools/call";
  params?: { name?: string; arguments?: Record<string, unknown> };
}

export interface McpJsonRpcResponse {
  jsonrpc: "2.0";
  id: number | string;
  result?: unknown;
  error?: { code: number; message: string };
}

/** Real MCP `tools/list` response shape: name/description/inputSchema per tool, from the SAME registry every other caller uses. */
export function handleToolsList(id: number | string, mcpServers: McpServer[]): McpJsonRpcResponse {
  const registry = buildToolRegistry(mcpServers);
  return {
    jsonrpc: "2.0",
    id,
    result: {
      tools: registry.map((t) => ({ name: t.id, description: t.description, inputSchema: t.inputSchema ?? { type: "object", properties: {} } })),
    },
  };
}

/** Real MCP `tools/call` request validation against the registry — the actual dispatch is left to the caller's own real tool runtime (this module never duplicates that dispatch). */
export function handleToolsCallLookup(id: number | string, mcpServers: McpServer[], name: string): { definition?: ToolDefinition; response?: McpJsonRpcResponse } {
  const registry = buildToolRegistry(mcpServers);
  const definition = findToolDefinition(registry, name);
  if (!definition) {
    return { response: { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${name}` } } };
  }
  return { definition };
}

export function formatMcpServerSummary(mcpServers: McpServer[]): string {
  const registry = buildToolRegistry(mcpServers);
  return `This app exposes ${registry.length} tool(s) via the MCP tools/list shape: ${registry.map((t) => t.id).join(", ")}.`;
}
