/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 1 — dedicated contract
 * tests for web's toolRuntime.ts (shared MCP dispatch path).
 */
import { describe, expect, test } from "vitest";
import { runMcpToolCall } from "@/lib/toolRuntime";
import type { McpServer } from "@/lib/mcp";

function server(name: string, tools: { name: string; description?: string; inputSchema?: Record<string, unknown> }[]): McpServer {
  return { id: `mcp_${name}`, name, url: `https://example.com/${name}`, status: "online", tools, addedAt: Date.now() };
}

describe("toolRuntime (AUN2 Phase 3, Section 1)", () => {
  test("fails honestly (ok:false, real error) when the required field per the tool's own schema is missing", async () => {
    const schemaServer = server("DeepWiki", [{ name: "ask_question", inputSchema: { type: "object", properties: { q: { type: "string" } }, required: ["q"] } }]);
    const result = await runMcpToolCall(schemaServer, "ask_question", {});
    expect(result.ok).toBe(false);
    expect(result.error).toContain("q");
  });

  test("attempts a real call (and fails honestly on the network, not the capability check) when required fields are present", async () => {
    const schemaServer = server("DeepWiki", [{ name: "ask_question", inputSchema: { type: "object", properties: { q: { type: "string" } }, required: ["q"] } }]);
    const result = await runMcpToolCall(schemaServer, "ask_question", { q: "hi" });
    // No real server is reachable in the test environment — this must fail on the
    // network call itself, not be rejected earlier by the capability check.
    expect(result.ok).toBe(false);
    expect(result.error).not.toContain('missing required field');
  });
});
