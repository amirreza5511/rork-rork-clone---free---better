/**
 * Critical Reliability Sprint — Priority 1 (Intent & Conversation Stability)
 * + Priority 4 (Memory Reliability), web mirror of expo/lib/feedbackSignals.ts.
 * Byte-identical detector logic; only the module doc references the web file layout.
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

export function detectNegativeFeedback(userText: string): boolean {
  return NEGATIVE_FEEDBACK.test(userText.trim());
}

export function detectRequirementOverride(userText: string): boolean {
  return REQUIREMENT_OVERRIDE.test(userText.trim());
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
 * Critical Reliability Sprint follow-up fix -- LOCAL_CHAT routing hijack.
 * A repeated complaint, dissatisfaction signal, or direction change must NEVER
 * be swallowed by the instant greeting/small-talk shortcut. Both the router
 * (classifyMessageWithConfidence) and the hard local greeting guard must run
 * this check BEFORE treating a message as a greeting.
 */
export function isConversationOwnershipOverride(userText: string): boolean {
  const t = userText.trim();
  return detectNegativeFeedback(t) || detectRequirementOverride(t) || OWNERSHIP_OVERRIDE_EXTRA.test(t);
}

export function buildInvalidationNote(userText: string): string {
  const clipped = userText.trim().slice(0, 160);
  return `User reported the previous fix/claim did NOT work ("${clipped}") — any earlier "fixed"/"resolved" memory for this issue is INVALIDATED until re-verified with real evidence.`;
}

export function buildRequirementOverrideNote(userText: string): string {
  const clipped = userText.trim().slice(0, 160);
  return `User changed direction ("${clipped}") — this OVERRIDES prior assumptions about the requirement; treat as a redesign, not a patch on the old approach.`;
}
