/**
 * Critical UX & Product Intelligence Sprint — Section 8 (User Satisfaction
 * Engine).
 *
 * Dissatisfaction ("I don't like it", "this looks cheap", "this still
 * isn't right", "this feels wrong", "this isn't professional") must be
 * treated as a HARD PRODUCT FAILURE, never dismissed as cosmetic feedback
 * to politely acknowledge and move past. Reuses `feedbackSignals.ts`'s
 * already-real `detectNegativeFeedback` (functional "still broken"
 * phrasing) and `architectureReplacement.ts`'s `detectArchitectureRejection`
 * (structural rejection phrasing) as the two real sub-signals already
 * proven safe, and adds the missing PRODUCT-QUALITY-shaped dissatisfaction
 * phrasing neither of those catches ("looks cheap", "isn't professional",
 * "feels wrong") as a third real signal.
 */
import { detectNegativeFeedback } from "@/lib/feedbackSignals";
import { detectArchitectureRejection } from "@/lib/architectureReplacement";

const QUALITY_DISSATISFACTION_RE = /\b(looks? cheap|isn'?t professional|not professional|feels? wrong|doesn'?t feel (right|premium)|feels? cheap|feels? amateur(ish)?|looks? amateur(ish)?)\b/i;

export interface SatisfactionVerdict {
  /** True when the user's message expresses real dissatisfaction. */
  dissatisfied: boolean;
  /** Which real signal(s) fired. */
  signals: ("functional-complaint" | "architecture-rejection" | "quality-complaint")[];
}

export function detectUserDissatisfaction(userText: string): SatisfactionVerdict {
  const signals: SatisfactionVerdict["signals"] = [];
  if (detectNegativeFeedback(userText)) signals.push("functional-complaint");
  if (detectArchitectureRejection(userText)) signals.push("architecture-rejection");
  if (QUALITY_DISSATISFACTION_RE.test(userText.trim())) signals.push("quality-complaint");
  return { dissatisfied: signals.length > 0, signals };
}

/** Builds the mandatory hard-failure directive — never a soft "noted, thanks" response. */
export function buildDissatisfactionDirective(verdict: SatisfactionVerdict): string | null {
  if (!verdict.dissatisfied) return null;
  return (
    `USER SATISFACTION ENGINE: the user expressed real dissatisfaction (signals: ${verdict.signals.join(", ")}). ` +
    `Treat this as a HARD PRODUCT FAILURE, not cosmetic feedback — do not just acknowledge it politely and move on. ` +
    `Genuinely diagnose what's actually wrong (structure, visual quality, or a still-broken feature) and fix the real cause.`
  );
}
