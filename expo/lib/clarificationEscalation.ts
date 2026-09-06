/**
 * Real Chat Quality Sprint — reduce_scope/clarification/strategy-fallback audit.
 *
 * Enforces the user-mandated priority order BEFORE a clarifying question is
 * ever asked: BuildSession/context retrieval > Project Brain lookup > memory
 * lookup > research > tool/MCP use > agent review > bounded assumptions.
 * Clarification is the LAST resort — only allowed when none of those real
 * fallbacks give AUN enough to proceed, OR when the missing piece is a
 * genuinely unresolvable external fact (a missing secret/credential) that no
 * amount of internal reasoning can supply.
 *
 * Deliberately reuses, never duplicates: this module does not recompute
 * context/memory/research signals — it accepts already-computed booleans from
 * the real pipeline (hasActiveGoal, hasProjectContext, hasMemory,
 * researchAvailable) and only makes the escalation DECISION.
 */

const CREDENTIAL_RE = /\b(api key|secret key|access token|client secret|password|credential|auth token|private key|webhook secret)\b/i;

export interface ClarificationEscalationInput {
  /** The clarifying question AUN is about to ask. */
  question: string;
  /** Real signal: an active, unclosed BuildSession/project goal exists. */
  hasActiveGoal: boolean;
  /** Real signal: relevant project files/context were actually found. */
  hasProjectContext: boolean;
  /** Real signal: relevant recalled memory exists for this request. */
  hasMemory: boolean;
  /** Real signal: a connected research/MCP tool is available to try instead. */
  researchAvailable: boolean;
}

export type ClarificationFallback =
  | "proceed_with_context"
  | "proceed_with_memory"
  | "research_instead"
  | "proceed_with_assumptions"
  | "clarify";

export interface ClarificationEscalationResult {
  /** True only when clarification is genuinely the last resort. */
  allowClarify: boolean;
  fallback: ClarificationFallback;
  reason: string;
}

/** True when the missing piece is a genuinely unresolvable external fact (a secret/credential) — the one case clarification is always allowed. */
export function isMissingCredentialQuestion(question: string): boolean {
  return CREDENTIAL_RE.test(question);
}

/**
 * Decides whether a clarify action should actually proceed to ask the user,
 * or whether a real fallback (already available in this request) should be
 * used instead. Active project state must NEVER be downgraded to a generic
 * chat/clarify response merely because confidence is low — an active goal
 * always yields a real fallback before a genuine credential gap does.
 */
export function decideClarificationEscalation(input: ClarificationEscalationInput): ClarificationEscalationResult {
  if (isMissingCredentialQuestion(input.question)) {
    return {
      allowClarify: true,
      fallback: "clarify",
      reason: "Execution is genuinely impossible without this — it names a secret/credential/API key AUN cannot infer or fetch on its own.",
    };
  }
  if (input.hasActiveGoal || input.hasProjectContext) {
    return {
      allowClarify: false,
      fallback: "proceed_with_context",
      reason: "An active project/goal and real context already exist — continue using them instead of asking.",
    };
  }
  if (input.hasMemory) {
    return {
      allowClarify: false,
      fallback: "proceed_with_memory",
      reason: "Relevant recalled memory already answers enough of this to proceed.",
    };
  }
  if (input.researchAvailable) {
    return {
      allowClarify: false,
      fallback: "research_instead",
      reason: "A connected research/MCP tool can resolve this instead of asking the user.",
    };
  }
  return {
    allowClarify: false,
    fallback: "proceed_with_assumptions",
    reason: "No blocking external fact is missing — proceed with clearly bounded assumptions instead of asking.",
  };
}
