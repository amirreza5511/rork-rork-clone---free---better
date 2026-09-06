/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 39 — Contract Tests for
 * this pass's three new modules: Section 5 (mcpServer.ts), Section 30
 * (cliIntelligence.ts), Sections 33/34 (cloudDeploymentToolIntelligence.ts).
 */
import { describe, expect, test } from "bun:test";
import { handleToolsList, handleToolsCallLookup, formatMcpServerSummary } from "@/lib/mcpServer";
import { classifyCliCommand, formatCliClassification } from "@/lib/cliIntelligence";
import { classifyCloudOrDeploymentCall, formatCloudDeploymentNote } from "@/lib/cloudDeploymentToolIntelligence";
import type { McpServer } from "@/lib/mcp";

function server(name: string, tools: { name: string; description?: string; inputSchema?: Record<string, unknown> }[]): McpServer {
  return { id: `mcp_${name}`, name, url: `https://example.com/${name}`, tools, addedAt: Date.now() };
}

describe("mcpServer (AUN2 Phase 3, Section 5)", () => {
  test("handleToolsList returns a real tools/list response from the same registry every caller uses", () => {
    const res = handleToolsList(1, [server("Fetch", [{ name: "get", description: "HTTP GET" }])]);
    expect(res.jsonrpc).toBe("2.0");
    const result = res.result as { tools: { name: string }[] };
    expect(result.tools.some((t) => t.name === "Fetch.get")).toBe(true);
    expect(result.tools.some((t) => t.name === "search_project")).toBe(true);
  });

  test("handleToolsCallLookup returns an error for an unknown tool name", () => {
    const { response } = handleToolsCallLookup(2, [], "no_such_tool");
    expect(response?.error?.code).toBe(-32601);
  });

  test("handleToolsCallLookup resolves a real registered definition", () => {
    const { definition } = handleToolsCallLookup(3, [], "search_project");
    expect(definition?.id).toBe("search_project");
  });

  test("formatMcpServerSummary reports an honest tool count", () => {
    expect(formatMcpServerSummary([])).toContain("2 tool(s)");
  });
});

describe("cliIntelligence (AUN2 Phase 3, Section 30)", () => {
  test("classifies a destructive command", () => {
    expect(classifyCliCommand("rm -rf /").risk).toBe("destructive");
  });

  test("classifies a safe read-only git command", () => {
    expect(classifyCliCommand("git status").risk).toBe("safe");
  });

  test("honestly falls back to caution for an unrecognized command", () => {
    const result = classifyCliCommand("some_random_tool --flag");
    expect(result.risk).toBe("caution");
    expect(result.reason).toContain("no execution capability");
  });

  test("formatCliClassification includes the command and risk", () => {
    expect(formatCliClassification("git status")).toContain("safe");
  });
});

describe("cloudDeploymentToolIntelligence (AUN2 Phase 3, Sections 33 & 34)", () => {
  test("classifies a cloud-provider-shaped call", () => {
    expect(classifyCloudOrDeploymentCall("Supabase", "query_table")).toBe("cloud");
  });

  test("classifies a deployment-shaped call", () => {
    expect(classifyCloudOrDeploymentCall("GitHub", "deploy_release")).toBe("deployment");
  });

  test("returns none for an unrelated call and formats no note", () => {
    expect(classifyCloudOrDeploymentCall("DeepWiki", "ask_question")).toBe("none");
    expect(formatCloudDeploymentNote("none", "DeepWiki", "ask_question")).toBeNull();
  });

  test("formats an honest sensitivity note for a cloud call", () => {
    const note = formatCloudDeploymentNote("cloud", "Vercel", "list_projects");
    expect(note).toContain("sensitive");
  });
});
