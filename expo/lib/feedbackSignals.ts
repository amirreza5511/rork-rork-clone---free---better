/**
 * Critical Reliability Sprint — Priority 1 (Intent & Conversation Stability)
 * + Priority 4 (Memory Reliability), mobile mirror of web/src/lib/feedbackSignals.ts.
 *
 * Two real, zero-AI-call, checkable detectors over the user's raw text:
 *  - detectNegativeFeedback: the user is telling us a previous "fix"/"done"
 *    claim was WRONG ("still broken", "not fixed", "nothing changed", "this
 *    isn't what I wanted"). This must invalidate any prior memory that
 *    treated the issue as solved — never let a stale "fixed" claim survive
 *    a user's explicit correction.
 *  - detectRequirementOverride: the user is changing direction, not just
 *    adding to the old request ("actually", "instead", "scratch that",
 *    "let's redo this as"). The latest requirement must override prior
 *    assumptions and call for a redesign, not another patch on top.
 *
 * Both are conservative regex signals — false negatives are safe (we just
 * don't flag), false positives are the real risk, so patterns require an
 * explicit, unambiguous phrase rather than a loose keyword match.
 */

const NEGATIVE_FEEDBACK = new RegExp(
  [
    "still (broken|not working|doesn'?t work|the same|wrong)",
    "not fixed",
    "didn'?t fix",
    "wasn'?t fixed",
    "nothing changed",
    "nothing happened",
    "this isn'?t what i (wanted|asked for)",
    "that'?s not what i (wanted|asked for)",
    "not what i (wanted|asked for|meant)",
    "doesn'?t work",
    "didn'?t work",
    "still (see|getting|showing) the (error|bug|issue)",
    "you didn'?t (fix|change) (it|anything|this)",
    "same (error|bug|issue|problem)",
  ].join("|"),
  "i",
);

const REQUIREMENT_OVERRIDE = new RegExp(
  [
    "\\bactually,? (i want|let'?s|make it|can you)",
    "\\binstead,? (of|make|do|let'?s)",
    "\\bscratch that\\b",
    "\\bforget (that|what i said)\\b",
    "\\bchange(d)? my mind\\b",
    "\\blet'?s redo (this|it) as\\b",
    "\\brather than\\b",
    "\\bno,? (i want|make it|i meant)\\b",
    "\\bon second thought\\b",
  ].join("|"),
  "i",
);

/** True when the user is telling us a prior "fixed"/"done" claim is wrong. */
export function detectNegativeFeedback(userText: string): boolean {
  return NEGATIVE_FEEDBACK.test(userText.trim());
}

/** True when the user is redirecting the requirement, not just extending it — calls for a redesign, not a patch. */
export function detectRequirementOverride(userText: string): boolean {
  return REQUIREMENT_OVERRIDE.test(userText.trim());
}

/**
 * Builds the honest invalidation note to record in project memory when
 * negative feedback is detected — explicit enough that a future prompt
 * built from memory never re-treats the prior claim as solved.
 */
export function buildInvalidationNote(userText: string): string {
  const clipped = userText.trim().slice(0, 160);
  return `User reported the previous fix/claim did NOT work ("${clipped}") — any earlier "fixed"/"resolved" memory for this issue is INVALIDATED until re-verified with real evidence.`;
}

const OWNERSHIP_OVERRIDE_EXTRA = new RegExp(
  [
    "i don.t like (this|it|what)",
    "should (not|n.t) be one page",
    "still one page",
    "start over",
    "rebuild (this|it)",
    "redo (this|it)",
    "do you (understand|get) (me|what i)",
    "mifahm(i|e).{0,20}(chi migam|ya na|man chi)",
    "nemifahm(i|e)",
    "hanoz.{0,15}(nemifahme|sade|ye chat)",
    "chera nemitoni",
    "maskhare",
  ].join("|"),
  "i",
);

/**
 * Production regression fix -- LOCAL_CHAT routing hijack. A repeated
 * complaint, dissatisfaction signal, or direction change must NEVER be
 * swallowed by the instant greeting/small-talk shortcut. Both the router
 * (classifyMessageWithConfidence) and the hard local greeting guard must run
 * this check BEFORE treating a message as a greeting.
 */
export function isConversationOwnershipOverride(userText: string): boolean {
  const t = userText.trim();
  return detectNegativeFeedback(t) || detectRequirementOverride(t) || OWNERSHIP_OVERRIDE_EXTRA.test(t);
}

/** Builds the honest redesign note to record when the user changes direction. */
export function buildRequirementOverrideNote(userText: string): string {
  const clipped = userText.trim().slice(0, 160);
  return `User changed direction ("${clipped}") — this OVERRIDES prior assumptions about the requirement; treat as a redesign, not a patch on the old approach.`;
}
