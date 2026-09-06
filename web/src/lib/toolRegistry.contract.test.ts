/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 7 — dedicated contract
 * tests for toolRegistry.ts, plus Section 2's toolTypes.ts helpers. Web
 * mirror of expo/lib/toolRegistry.contract.test.ts.
 */
import { describe, expect, test } from "vitest";
import { buildToolRegistry, findToolDefinition, formatToolRegistrySummary } from "@/lib/toolRegistry";
import { toolFailure, toolSuccess, formatToolResult } from "@/lib/toolTypes";
import type { McpServer } from "@/lib/mcp";

function server(name: string, tools: { name: string; description?: string; inputSchema?: Record<string, unknown> }[]): McpServer {
  return { id: `mcp_${name}`, name, url: `https://example.com/${name}`, status: "online", tools, addedAt: Date.now() };
}

describe("toolRegistry (AUN2 Phase 3, Section 7)", () => {
  test("buildToolRegistry always includes both real built-in tools", () => {
    const registry = buildToolRegistry([]);
    expect(registry.some((t) => t.id === "search_project" && t.kind === "builtin")).toBe(true);
    expect(registry.some((t) => t.id === "delegate_to_agent" && t.kind === "builtin")).toBe(true);
    expect(registry.length).toBe(2);
  });

  test("buildToolRegistry adds one real fully-qualified entry per connected MCP tool, carrying its inputSchema", () => {
    const schema = { type: "object", properties: { q: { type: "string" } } };
    const registry = buildToolRegistry([server("DeepWiki", [{ name: "ask_question", description: "Ask about a repo", inputSchema: schema }])]);
    const entry = findToolDefinition(registry, "DeepWiki.ask_question");
    expect(entry).toBeDefined();
    expect(entry?.kind).toBe("mcp");
    expect(entry?.serverName).toBe("DeepWiki");
    expect(entry?.inputSchema).toEqual(schema);
    expect(registry.length).toBe(3);
  });

  test("findToolDefinition returns undefined for an id that isn't registered", () => {
    expect(findToolDefinition(buildToolRegistry([]), "no_such_tool")).toBeUndefined();
  });

  test("formatToolRegistrySummary reports an honest kind breakdown", () => {
    const registry = buildToolRegistry([server("Fetch", [{ name: "get" }, { name: "post" }])]);
    expect(formatToolRegistrySummary(registry)).toBe("4 tool(s) registered: 2 MCP, 2 built-in.");
  });
});

describe("toolTypes (AUN2 Phase 3, Section 2)", () => {
  test("toolSuccess produces an ok result whose formatted output is exactly the given text", () => {
    const result = toolSuccess("42 files found");
    expect(result.ok).toBe(true);
    expect(result.error).toBeUndefined();
    expect(formatToolResult(result)).toBe("42 files found");
  });

  test("toolFailure produces a non-ok result with a distinguishable error field, not just a prefixed string", () => {
    const result = toolFailure("server unreachable");
    expect(result.ok).toBe(false);
    expect(result.error).toBe("server unreachable");
    expect(formatToolResult(result)).toBe("Tool error: server unreachable");
  });
});
