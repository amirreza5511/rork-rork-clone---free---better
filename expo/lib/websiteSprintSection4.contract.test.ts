/**
 * AUN Website Sprint — Section 4 (Skills and MCP-First Execution).
 * Real, unmocked assertions against websiteSkillDiscovery.ts, itself a thin
 * consumer of the already-CLOSED Phase 3 toolRegistry/toolSelector/toolHealth.
 */
import { describe, expect, test } from "bun:test";
import { discoverWebsiteSkills, buildSkillFirstDirective } from "@/lib/websiteSkillDiscovery";
import type { ToolDefinition } from "@/lib/toolRegistry";

describe("Website Sprint Section 4 — Skills and MCP-First Execution", () => {
  test("no connected tools yields an honest empty-directive", () => {
    const candidates = discoverWebsiteSkills("build a booking website", []);
    expect(candidates).toHaveLength(0);
    expect(buildSkillFirstDirective(candidates)).toContain("no connected MCP tool/skill matches");
  });

  test("relevant connected MCP tool is discovered and recommended", () => {
    const registry: ToolDefinition[] = [
      { id: "Figma.get_design", kind: "mcp", name: "Figma.get_design", description: "fetch a design/booking layout", serverName: "Figma" },
    ];
    const candidates = discoverWebsiteSkills("build a booking website with a design", registry);
    expect(candidates.length).toBeGreaterThan(0);
    const directive = buildSkillFirstDirective(candidates);
    expect(directive).toContain("prefer these existing");
  });

  test("built-in tools are never surfaced as MCP skill candidates", () => {
    const registry: ToolDefinition[] = [
      { id: "search_project", kind: "builtin", name: "search_project", description: "search files" },
    ];
    const candidates = discoverWebsiteSkills("build a website", registry);
    expect(candidates).toHaveLength(0);
  });
});
