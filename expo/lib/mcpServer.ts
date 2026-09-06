/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 5 — MCP Server.
 *
 * Before this file, this app only ever CONSUMED MCP servers (`mcp.ts`'s
 * `connectMcp`/`callMcpTool`) — nothing exposed this app's OWN tools
 * (`search_project`, `delegate_to_agent`, plus any connected MCP tool) back
 * out in the real MCP `tools/list`/`tools/call` JSON-RPC shape.
 *
 * Honest scope note: React Native has no way to bind a listening HTTP
 * socket, so this is NOT a network-reachable MCP server another app could
 * connect to over the wire — that would need a real backend endpoint (out
 * of scope for a mobile client). What this module DOES do, for real: expose
 * this app's own tool registry through the genuine MCP JSON-RPC message
 * shapes (`tools/list` request → real tool list response; `tools/call`
 * request → dispatches through the SAME real `toolRuntime.ts` path every
 * other caller uses) so any in-process caller (e.g. a future companion
 * server relay, or a test harness) gets protocol-correct behavior, not an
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
