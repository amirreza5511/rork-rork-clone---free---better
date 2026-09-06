/**
 * Real Chat Quality Sprint — reduce_scope/clarification/strategy-fallback audit.
 * Web mirror of expo/lib/clarificationEscalation.ts — identical logic.
 *
 * Enforces the user-mandated priority order BEFORE a clarifying question is
 * ever asked: BuildSession/context retrieval > Project Brain lookup > memory
 * lookup > research > tool/MCP use > agent review > bounded assumptions.
 * Clarification is the LAST resort — only allowed when none of those real
 * fallbacks give AUN enough to proceed, OR when the missing piece is a
 * genuinely unresolvable external fact (a missing secret/credential) that no
 * amount of internal reasoning can supply.
 */

const CREDENTIAL_RE = /\b(api key|secret key|access token|client secret|password|credential|auth token|private key|webhook secret)\b/i;

export interface ClarificationEscalationInput {
  question: string;
  hasActiveGoal: boolean;
  hasProjectContext: boolean;
  hasMemory: boolean;
  researchAvailable: boolean;
}

export type ClarificationFallback =
  | "proceed_with_context"
  | "proceed_with_memory"
  | "research_instead"
  | "proceed_with_assumptions"
  | "clarify";

export interface ClarificationEscalationResult {
  allowClarify: boolean;
  fallback: ClarificationFallback;
  reason: string;
}

export function isMissingCredentialQuestion(question: string): boolean {
  return CREDENTIAL_RE.test(question);
}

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
