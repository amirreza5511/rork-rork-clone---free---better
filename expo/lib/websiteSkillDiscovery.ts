/**
 * AUN Website Sprint — Section 4 (Skills and MCP-First Execution).
 *
 * Before implementing a website capability, real available capacity —
 * connected MCP tools/skills — must be inspected and preferred over
 * rebuilding from scratch. This module does not invent a second tool
 * platform: it is a thin, website-scoped consumer of the already-CLOSED
 * Phase 3 Tool Intelligence Platform (`toolRegistry.ts`, `toolSelector.ts`,
 * `toolHealth.ts`) — real ranking/discovery/health data, never re-derived.
 */
import type { ToolDefinition } from "@/lib/toolRegistry";
import { relevantMcpTools, type McpToolRef } from "@/lib/toolSelector";
import { classifyServerHealth } from "@/lib/toolHealth";

export interface WebsiteSkillCandidate {
  id: string;
  serverName?: string;
  description: string;
  health: ReturnType<typeof classifyServerHealth>;
}

/**
 * Given the real tool registry for this turn and the user's website request,
 * ranks connected MCP tools/skills relevant to the requested website
 * capability, annotated with real recorded health — so a degraded/unhealthy
 * tool is visibly deprioritized rather than blindly reused.
 */
export function discoverWebsiteSkills(userText: string, registry: ToolDefinition[]): WebsiteSkillCandidate[] {
  const mcpRefs: McpToolRef[] = registry
    .filter((t) => t.kind === "mcp")
    .map((t) => ({ serverName: t.serverName ?? "", toolName: t.name, description: t.description }));
  const ranked = relevantMcpTools(userText, mcpRefs, 8);
  return ranked.map((r) => ({
    id: `${r.serverName}.${r.toolName}`,
    serverName: r.serverName,
    description: r.description ?? "",
    health: classifyServerHealth(r.serverName),
  }));
}

/** Honest directive: prefer a healthy, relevant existing skill/tool over rebuilding, when one genuinely exists. */
export function buildSkillFirstDirective(candidates: WebsiteSkillCandidate[]): string {
  if (candidates.length === 0) {
    return "SKILLS/MCP-FIRST CHECK: no connected MCP tool/skill matches this website request — proceed with the built-in specialist team.";
  }
  const usable = candidates.filter((c) => c.health !== "unhealthy");
  if (usable.length === 0) {
    return `SKILLS/MCP-FIRST CHECK: ${candidates.length} matching tool(s) found but all are recorded unhealthy — do not rely on them, proceed with the built-in specialist team instead.`;
  }
  const lines = usable.map((c) => `- ${c.id} (${c.health}): ${c.description}`).join("\n");
  return `SKILLS/MCP-FIRST CHECK: prefer these existing, relevant, healthy tool(s)/skill(s) over rebuilding equivalent functionality:\n${lines}`;
}
