/**
 * AUN Autonomous Conversation & Project Leadership Sprint — Section 1
 * (Conversation Ownership).
 *
 * Distinct from, and additive to, the Critical UX Sprint's `goalOwnership.ts`
 * (which keeps every turn attached to ONE standing project goal). THIS
 * module closes the specific gap named in that sprint's own audit: AUN must
 * never ask the user to explain/decide something AUN itself already
 * decided or built this project — it owns those decisions and should act on
 * them, not defer back to the user as if they were unknown.
 *
 * Deliberately reuses, never duplicates: `decisionTimeline.ts`'s real,
 * already-recorded decision history is the evidence base — this module only
 * adds the missing check ("is this clarifying question actually about
 * something already decided?") and the resulting directive.
 */
import type { DecisionEntry } from "@/lib/decisionTimeline";

export interface OwnershipCheckResult {
  /** True when the clarifying question should be suppressed because AUN already owns this decision. */
  ownedByAun: boolean;
  /** The specific prior decision this question overlaps with, or null. */
  matchedDecision: DecisionEntry | null;
  /** Directive to inject instead of asking the user, or null when the question should proceed normally. */
  note: string | null;
}

const STOPWORDS = new Set([
  "the", "a", "an", "this", "that", "what", "which", "should", "do", "you",
  "want", "would", "like", "for", "to", "be", "is", "are", "of", "on", "in",
  "and", "or", "it", "its", "my", "your", "please", "can", "could",
]);

function meaningfulTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 3 && !STOPWORDS.has(t));
}

/**
 * Decides whether a clarifying question AUN is about to ask is actually
 * asking the user to explain/decide something AUN itself already decided
 * and recorded — e.g. asking "what should the signup button do?" after AUN
 * itself already built and recorded a signup flow. A conservative overlap
 * threshold (>=2 shared meaningful tokens) avoids false positives on
 * genuinely new, unrelated questions.
 */
export function checkConversationOwnership(
  clarifyingQuestion: string,
  recentDecisions: DecisionEntry[],
): OwnershipCheckResult {
  const questionTokens = new Set(meaningfulTokens(clarifyingQuestion));
  if (questionTokens.size === 0) {
    return { ownedByAun: false, matchedDecision: null, note: null };
  }

  // Only real, prior BUILD/REPLACE-shaped decisions count as "AUN already
  // decided this" — a rejection, rollback, or verification record isn't a
  // decision the model should now silently decide FOR the user without asking.
  const OWNED_KINDS = new Set(["build", "replace", "requirement_revision", "goal_routing"]);

  let best: { entry: DecisionEntry; overlap: number } | null = null;
  for (const entry of recentDecisions) {
    if (!OWNED_KINDS.has(entry.kind)) continue;
    const entryTokens = meaningfulTokens(`${entry.summary} ${entry.reason}`);
    let overlap = 0;
    for (const t of entryTokens) {
      if (questionTokens.has(t)) overlap += 1;
    }
    if (overlap >= 2 && (!best || overlap > best.overlap)) {
      best = { entry, overlap };
    }
  }

  if (!best) {
    return { ownedByAun: false, matchedDecision: null, note: null };
  }

  return {
    ownedByAun: true,
    matchedDecision: best.entry,
    note: `CONVERSATION OWNERSHIP: this clarifying question overlaps with a decision AUN already made and recorded — "${best.entry.summary.slice(0, 140)}". Do NOT ask the user to explain or decide this back to you; use that prior decision as the answer and proceed.`,
  };
}
