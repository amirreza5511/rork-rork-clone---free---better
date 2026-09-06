/**
 * Effort Budget (Phase 20) — one shared allowance system deciding how much
 * processing room a request gets: thinking/tool rounds, agent delegation,
 * debug rounds, retries. Sized by the same complexity signals the router
 * (Phase 2) already computes from the message text — zero added AI calls,
 * pure heuristic classification.
 *
 * Simple requests (greetings, small questions) stay fast/cheap. Complex ones
 * (big builds, multi-part requests) get proportionally more room. When a
 * limit is hit, callers must say so honestly (see selfDebug's "stop" action,
 * Workspace's fixRound===maxRounds branch) rather than silently truncating.
 */

export type EffortLevel = "simple" | "standard" | "complex";

export interface EffortAllowance {
  level: EffortLevel;
  /** Max sequential tool-call rounds (Phase 6 multi-tool loop) before forcing a final answer. */
  maxToolRounds: number;
  /** Max automatic self-debug rounds (Phase 15/16/17/18) before an honest hard stop. */
  maxDebugRounds: number;
  /** Max helper-role delegations (Phase 4) for one request. */
  maxAgentRoles: number;
  /** Max same-provider retries per network attempt before failing over. */
  maxRetries: number;
}

const BIG_BUILD_WORDS = [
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

/**
 * Classifies effort from the request text alone plus optional known context
 * (already-computed capability flags / project size) — no new AI call.
 */
export function classifyEffort(
  text: string,
  opts: { needsAgentDelegation?: boolean; needsPlan?: boolean; isFixRound?: boolean; fileCount?: number } = {},
): EffortLevel {
  const t = text.trim().toLowerCase();
  if (opts.isFixRound) return "complex"; // debug rounds already proved this needs real room
  if (t.length === 0 || /^(hi|hey|hello|sup|yo|salam|thanks|thank you|ok|okay)\b/.test(t)) return "simple";
  const isQuestion = /[?؟]\s*$/.test(t) || /^(what|why|how|when|where|which|who|can |could |do |does |did |is |are )/.test(t);
  const bigWords = BIG_BUILD_WORDS.filter((w) => t.includes(w)).length;
  const multiPart = MULTI_PART_HINT.test(t) && t.length > 60;
  if (opts.needsAgentDelegation || opts.needsPlan || bigWords >= 2 || (bigWords >= 1 && multiPart) || (opts.fileCount ?? 0) > 12) {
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

/** Convenience: classify + look up in one call. */
export function computeAllowance(
  text: string,
  opts: { needsAgentDelegation?: boolean; needsPlan?: boolean; isFixRound?: boolean; fileCount?: number } = {},
): EffortAllowance {
  return getAllowance(classifyEffort(text, opts));
}

/** Honest "limit reached" note — never silently cuts work off without saying so. */
export function formatBudgetStop(allowance: EffortAllowance, what: "tool rounds" | "debug rounds" | "agent roles"): string {
  const n = what === "tool rounds" ? allowance.maxToolRounds : what === "debug rounds" ? allowance.maxDebugRounds : allowance.maxAgentRoles;
  return `⏱️ Reached the ${allowance.level} effort budget for this request (${n} ${what}) — stopping here honestly instead of running unbounded.`;
}
