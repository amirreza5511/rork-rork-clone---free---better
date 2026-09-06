/**
 * Real Chat Quality Sprint — final response-generation layer audit.
 *
 * A senior technical lead does not pepper every reply with permission-seeking
 * filler ("Want me to continue?", "Let me know which one.", "Should I
 * proceed?", "Would you like me to...?") when the work can safely continue
 * autonomously. This module detects those scripted phrases and, when no real
 * blocker exists (no genuine clarification-worthy gap), strips them so the
 * reply reads like a decision-maker, not a chatbot fishing for permission.
 *
 * It also strips scope-reduction and vague-clarify filler ("can you simplify
 * this", "what specific area should I start with"): AUN owns scoping and
 * already holds the project context, so handing that work back to the user is
 * exactly the scripted behavior this filter exists to remove. Callers with a
 * GENUINE blocker (a missing credential, an unrecoverable failure) must pass
 * `canContinueAutonomously: false` so their legitimate ask survives intact.
 */

const PERMISSION_SEEKING_RE = new RegExp(
  [
    "want me to continue\\??",
    "let me know which (one|option|path)[.!]?",
    "should i proceed\\??",
    "would you like me to [^.!?]*[.!?]?",
    "do you want me to [^.!?]*[.!?]?",
    "shall i (continue|proceed|go ahead)\\??",
    "let me know if you('d| would) like me to [^.!?]*[.!?]?",
    "just let me know[.!]?",
    // Scope-reduction filler — AUN sizes the work itself (requestPlanner/tiers).
    "(can|could) you (simplify|shorten|reduce|narrow|break (this|it) (down|up))[^.!?]*[.!?]?",
    "(try|consider) (simplifying|narrowing|reducing)[^.!?]*[.!?]?",
    // Vague-clarify filler — AUN already has the project context.
    "what specific (area|part|section|page|screen|feature)[^.!?]*[.!?]?",
    "which (part|section|area|page|screen|feature) (would you like|do you want|should i)[^.!?]*[.!?]?",
    "what exactly (don'?t you like|do you want|would you like)[^.!?]*[.!?]?",
    "where (would you like|do you want) me to start\\??",
    "let me know how you('d| would) like to proceed[.!]?",
  ].join("|"),
  "gi",
);

export interface ResponseQualityResult {
  filtered: string;
  removedPhrases: string[];
}

/**
 * Strips scripted permission-seeking phrases from a reply when work can
 * safely continue autonomously (no genuine blocker exists). Never call this
 * when a real clarification is actually required — that's decided upstream
 * by the clarification-escalation gate, not by this filter.
 */
export function filterPermissionSeeking(text: string, canContinueAutonomously: boolean): ResponseQualityResult {
  if (!canContinueAutonomously) {
    return { filtered: text, removedPhrases: [] };
  }
  const removedPhrases: string[] = [];
  const filtered = text
    .replace(PERMISSION_SEEKING_RE, (match) => {
      removedPhrases.push(match.trim());
      return "";
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  return { filtered, removedPhrases };
}

/** True when the text contains at least one scripted permission-seeking phrase. */
export function containsPermissionSeeking(text: string): boolean {
  PERMISSION_SEEKING_RE.lastIndex = 0;
  return PERMISSION_SEEKING_RE.test(text);
}
