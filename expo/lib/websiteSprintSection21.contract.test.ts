/**
 * AUN Website Sprint — Section 21 (External Agent and MCP Governance).
 * Real, unmocked assertions against websiteAgentGovernance.ts.
 */
import { describe, expect, test } from "bun:test";
import { isApprovedTool, scoreToolQuality, rankGovernedCandidates, decideGovernedFallback } from "@/lib/websiteAgentGovernance";
import type { ToolDefinition } from "@/lib/toolRegistry";

const registry: ToolDefinition[] = [
  { id: "search_project", kind: "builtin", name: "search_project", description: "x" },
  { id: "docs.ask", kind: "mcp", name: "docs.ask", description: "y", serverName: "docs" },
];

describe("Website Sprint Section 21 — External Agent and MCP Governance", () => {
  test("only registry-listed tools are approved", () => {
    expect(isApprovedTool(registry, "search_project")).toBe(true);
    expect(isApprovedTool(registry, "unknown.tool")).toBe(false);
  });

  test("an unknown-health tool scores conservatively but is still trusted", () => {
    const v = scoreToolQuality(registry[0]);
    expect(v.trusted).toBe(true);
    expect(v.qualityScore).toBeLessThan(100);
  });

  test("ranks candidates by quality score, highest first", () => {
    const ranked = rankGovernedCandidates(registry, ["docs.ask", "search_project"]);
    expect(ranked.length).toBe(2);
    expect(ranked[0].qualityScore).toBeGreaterThanOrEqual(ranked[1].qualityScore);
  });

  test("falls back honestly when no candidates are available", () => {
    const fallback = decideGovernedFallback([]);
    expect(fallback.use).toBeNull();
    expect(fallback.note).toContain("No governed external candidate");
  });

  test("uses the best trusted candidate when one exists", () => {
    const ranked = rankGovernedCandidates(registry, ["search_project"]);
    const fallback = decideGovernedFallback(ranked);
    expect(fallback.use).not.toBeNull();
  });
});
