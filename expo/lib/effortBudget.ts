/**
 * Effort Budget (Phase 20, phone mirror of web/src/lib/effortBudget.ts) —
 * shared allowance system sizing how much processing room a request gets
 * (tool rounds, debug rounds, agent roles, retries), from the same
 * complexity signals Phase 2's decideCapabilities already computes. Zero
 * added AI calls — pure heuristic.
 */

export type EffortLevel = "simple" | "standard" | "complex";

export interface EffortAllowance {
  level: EffortLevel;
  maxToolRounds: number;
  maxDebugRounds: number;
  maxAgentRoles: number;
  maxRetries: number;
}

/**
 * Single source of truth for "is this a big-build word" on mobile. Exported
 * so buildEngine.ts's decideCapabilities() can reuse the SAME list instead of
 * keeping a second, separately-maintained copy — two independent big-build
 * heuristics could otherwise disagree about routing/agent-delegation for the
 * exact same request (the same drift risk already fixed on web).
 */
export const BIG_BUILD_WORDS = [
  "redesign",
  "rebuild",
  "complete",
  "entire",
  "full app",
  "landing page",
  "website",
  "dashboard",
  "game",
  "shop",
  "portfolio",
  "multi-page",
  "multi page",
  "backend",
  "database",
  "architecture",
];
const MULTI_PART_HINT = /\b(and|then|also|plus)\b/i;

export function classifyEffort(
  text: string,
  opts: { needsAgentDelegation?: boolean; isFixRound?: boolean; fileCount?: number } = {},
): EffortLevel {
  const t = text.trim().toLowerCase();
  if (opts.isFixRound) return "complex";
  if (t.length === 0 || /^(hi|hey|hello|sup|yo|salam|thanks|thank you|ok|okay)\b/.test(t)) return "simple";
  const isQuestion = /[?؟]\s*$/.test(t) || /^(what|why|how|when|where|which|who|can |could |do |does |did |is |are )/.test(t);
  const bigWords = BIG_BUILD_WORDS.filter((w) => t.includes(w)).length;
  const multiPart = MULTI_PART_HINT.test(t) && t.length > 60;
  if (opts.needsAgentDelegation || bigWords >= 2 || (bigWords >= 1 && multiPart) || (opts.fileCount ?? 0) > 12) {
    return "complex";
  }
  if (isQuestion && bigWords === 0 && !multiPart) return "simple";
  if (bigWords === 1 || multiPart || t.length > 200) return "standard";
  return isQuestion ? "simple" : "standard";
}

const ALLOWANCE: Record<EffortLevel, Omit<EffortAllowance, "level">> = {
  simple: { maxToolRounds: 1, maxDebugRounds: 1, maxAgentRoles: 0, maxRetries: 1 },
  standard: { maxToolRounds: 3, maxDebugRounds: 3, maxAgentRoles: 2, maxRetries: 2 },
  complex: { maxToolRounds: 6, maxDebugRounds: 3, maxAgentRoles: 4, maxRetries: 3 },
};

export function getAllowance(level: EffortLevel): EffortAllowance {
  return { level, ...ALLOWANCE[level] };
}

export function computeAllowance(
  text: string,
  opts: { needsAgentDelegation?: boolean; isFixRound?: boolean; fileCount?: number } = {},
): EffortAllowance {
  return getAllowance(classifyEffort(text, opts));
}

export function formatBudgetStop(allowance: EffortAllowance, what: "tool rounds" | "debug rounds" | "agent roles"): string {
  const n = what === "tool rounds" ? allowance.maxToolRounds : what === "debug rounds" ? allowance.maxDebugRounds : allowance.maxAgentRoles;
  return `⏱️ Reached the ${allowance.level} effort budget for this request (${n} ${what}) — stopping here honestly instead of running unbounded.`;
}
