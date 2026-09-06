/**
 * Critical UX & Product Intelligence Sprint — Section 8 (User Satisfaction
 * Engine). Web mirror of expo/lib/userSatisfactionEngine.ts — identical
 * logic.
 */
import { detectNegativeFeedback } from "@/lib/feedbackSignals";
import { detectArchitectureRejection } from "@/lib/architectureReplacement";

const QUALITY_DISSATISFACTION_RE = /\b(looks? cheap|isn'?t professional|not professional|feels? wrong|doesn'?t feel (right|premium)|feels? cheap|feels? amateur(ish)?|looks? amateur(ish)?)\b/i;

export interface SatisfactionVerdict {
  dissatisfied: boolean;
  signals: ("functional-complaint" | "architecture-rejection" | "quality-complaint")[];
}

export function detectUserDissatisfaction(userText: string): SatisfactionVerdict {
  const signals: SatisfactionVerdict["signals"] = [];
  if (detectNegativeFeedback(userText)) signals.push("functional-complaint");
  if (detectArchitectureRejection(userText)) signals.push("architecture-rejection");
  if (QUALITY_DISSATISFACTION_RE.test(userText.trim())) signals.push("quality-complaint");
  return { dissatisfied: signals.length > 0, signals };
}

export function buildDissatisfactionDirective(verdict: SatisfactionVerdict): string | null {
  if (!verdict.dissatisfied) return null;
  return (
    `USER SATISFACTION ENGINE: the user expressed real dissatisfaction (signals: ${verdict.signals.join(", ")}). ` +
    `Treat this as a HARD PRODUCT FAILURE, not cosmetic feedback — do not just acknowledge it politely and move on. ` +
    `Genuinely diagnose what's actually wrong (structure, visual quality, or a still-broken feature) and fix the real cause.`
  );
}
