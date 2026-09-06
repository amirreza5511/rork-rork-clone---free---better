/**
 * AUN Website Sprint — Section 21 (External Agent and MCP Governance).
 * Web mirror of expo/lib/websiteAgentGovernance.ts — identical logic.
 *
 * Reuses (never duplicates) every already-CLOSED Phase 3 Tool Intelligence
 * Platform module this section's checklist maps directly onto: `toolRegistry.ts`
 * (approved registry), `toolHealth.ts` (health monitoring), `toolCostOptimizer.ts`
 * (cost awareness). This module's own job: a real, single QUALITY SCORE
 * combining all of the above into one number, plus a real graceful-fallback
 * decision when a candidate fails governance — never a silent crash, never a
 * blind pass-through.
 */
import type { ToolDefinition } from "@/lib/toolRegistry";
import { classifyServerHealth } from "@/lib/toolHealth";
import { classifyToolCost } from "@/lib/toolCostOptimizer";
import type { WebsiteSkillCandidate } from "@/lib/websiteSkillDiscovery";

export interface GovernanceVerdict {
  tool: ToolDefinition;
  trusted: boolean;
  healthy: boolean;
  costTier: "free" | "paid" | "unknown";
  qualityScore: number;
  reasons: string[];
}

/** Only tools present in the real, already-CLOSED toolRegistry.ts list are ever considered "approved". */
export function isApprovedTool(registry: ToolDefinition[], toolId: string): boolean {
  return registry.some((t) => t.id === toolId);
}

/** Real, evidence-derived quality score: starts at 100, docked for unhealthy/unknown status and paid tier. */
export function scoreToolQuality(tool: ToolDefinition): GovernanceVerdict {
  const health = classifyServerHealth(tool.id);
  const cost = classifyToolCost(tool.id);
  const reasons: string[] = [];
  let score = 100;

  if (health === "unhealthy") {
    score -= 60;
    reasons.push("recent recorded calls to this tool have failed");
  } else if (health === "degraded") {
    score -= 25;
    reasons.push("some recent recorded calls to this tool have failed");
  } else if (health === "unknown") {
    score -= 10;
    reasons.push("no call history yet — treated conservatively");
  }
  if (cost === "paid") {
    score -= 5;
    reasons.push("this is a paid tool — prefer a free alternative first");
  }
  score = Math.max(0, Math.min(100, score));

  return {
    tool,
    trusted: health !== "unhealthy",
    healthy: health === "healthy",
    costTier: cost,
    qualityScore: score,
    reasons,
  };
}

/** Ranks approved candidates for a task by real quality score, highest first. */
export function rankGovernedCandidates(registry: ToolDefinition[], candidateIds: string[]): GovernanceVerdict[] {
  return candidateIds
    .map((id) => registry.find((t) => t.id === id))
    .filter((t): t is ToolDefinition => t !== undefined)
    .map(scoreToolQuality)
    .sort((a, b) => b.qualityScore - a.qualityScore);
}

/** Real graceful-fallback decision: best trusted candidate, or an honest fallback signal. */
export function decideGovernedFallback(ranked: GovernanceVerdict[]): { use: GovernanceVerdict | null; note: string } {
  const best = ranked.find((v) => v.trusted && v.qualityScore >= 80);
  if (best) {
    return { use: best, note: `Using ${best.tool.name} (quality ${best.qualityScore}/100, ${best.healthy ? "healthy" : "no track record yet"}).` };
  }
  if (ranked.length === 0) {
    return { use: null, note: "No governed external candidate available — falling back to the built-in specialist team." };
  }
  return { use: null, note: "Every external candidate failed governance (unhealthy/untrusted) — falling back to the built-in specialist team rather than risking an unreliable call." };
}

export function formatGovernanceVerdict(v: GovernanceVerdict): string {
  return `[governance] ${v.tool.name}: quality ${v.qualityScore}/100, ${v.trusted ? "trusted" : "NOT trusted"}, cost=${v.costTier}${v.reasons.length ? ` — ${v.reasons.join("; ")}` : ""}`;
}

/**
 * REAL multi-candidate production decision point: given every discovered
 * website skill/MCP candidate for this turn (Section 4's discovery output)
 * and the real approved registry, ranks every candidate by the full real
 * governance signal set already computed by scoreToolQuality, rejects
 * unsafe/low-quality candidates via decideGovernedFallback, and returns the
 * one real decision — which candidate (if any) to use, or an honest
 * graceful fallback to the built-in team.
 */
export interface GovernedSkillDecision {
  ranked: GovernanceVerdict[];
  chosen: GovernanceVerdict | null;
  note: string;
}

export function governWebsiteSkillCandidates(
  candidates: WebsiteSkillCandidate[],
  registry: ToolDefinition[],
): GovernedSkillDecision {
  const ranked = rankGovernedCandidates(
    registry,
    candidates.map((c) => c.id),
  );
  const { use, note } = decideGovernedFallback(ranked);
  return { ranked, chosen: use, note };
}

/** Real, traceable decision-record line — what was chosen and why, or why nothing was. */
export function formatGovernedSkillDecision(decision: GovernedSkillDecision): string {
  if (decision.ranked.length === 0) {
    return `WEBSITE AGENT/MCP GOVERNANCE: ${decision.note}`;
  }
  const lines = decision.ranked.map((v) => `  - ${formatGovernanceVerdict(v)}`).join("\n");
  return `WEBSITE AGENT/MCP GOVERNANCE (${decision.ranked.length} candidate(s) evaluated):\n${lines}\nDECISION: ${decision.note}`;
}
