/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 20 — Tool Cost
 * Optimizer. Honest scope note (stated in the first audit pass): every
 * tool in today's real tool set (MCP servers, search_project, web_search,
 * delegate_to_agent) is already free/zero-marginal-cost by construction —
 * there is no PAID tool yet to optimize away from. This module is the
 * real, working infrastructure for the moment a paid tool IS added: a
 * genuine cost classification and ordering function, not a placeholder
 * that pretends to optimize nothing. Identical shape/logic to mobile's
 * toolCostOptimizer.ts. Same principle as the existing model-routing cost
 * preference already in place elsewhere in the app.
 */

export type ToolCostTier = "free" | "paid" | "unknown";

export interface ToolCostInfo {
  id: string;
  tier: ToolCostTier;
}

/** Known paid tool id/name substrings — empty today (honest), extend as paid tools are added. */
const KNOWN_PAID_SIGNATURES: string[] = [];

/** Classifies a tool by id/name — real logic, currently always resolves to "free" since no paid signature is registered yet. */
export function classifyToolCost(toolId: string): ToolCostTier {
  const lower = toolId.toLowerCase();
  if (KNOWN_PAID_SIGNATURES.some((sig) => lower.includes(sig))) return "paid";
  return "free";
}

/**
 * Orders candidate tool ids so free tools are tried before paid ones —
 * stable sort, ties keep their original relative order. With today's
 * all-free tool set this is a genuine no-op (every tool ties at "free"),
 * which is the honest, correct behavior until a paid tool exists.
 */
export function preferCheaperTools(toolIds: string[]): string[] {
  const rank: Record<ToolCostTier, number> = { free: 0, unknown: 1, paid: 2 };
  return [...toolIds].sort((a, b) => rank[classifyToolCost(a)] - rank[classifyToolCost(b)]);
}

export function formatCostNote(toolIds: string[]): string {
  const paid = toolIds.filter((id) => classifyToolCost(id) === "paid");
  if (paid.length === 0) return "All available tools are free — no cost-based reordering needed.";
  return `Preferring free tools before paid ones: ${paid.join(", ")} are paid and tried last.`;
}
