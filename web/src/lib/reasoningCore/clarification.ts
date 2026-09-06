/**
 * AUN1 Phase 5 — Persistent Clarification and User Override (web mirror).
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 4, Phase 5.
 *
 * Pure, deterministic state-machine logic — no storage, no model calls here
 * (storage lives in clarificationStore.ts). A project may only have ONE open
 * checkpoint at a time — enforced by the caller, since only the caller knows
 * when a new checkpoint is being created.
 */
import type { UnderstandingResult } from "./types";
import type { SufficiencyResult } from "./sufficiency";

export type CheckpointStatus = "awaiting_answer" | "awaiting_assumption_confirmation";

export interface PendingCheckpoint {
  id: string;
  createdAt: number;
  originalRequest: string;
  understanding: UnderstandingResult;
  missingEvidence: SufficiencyResult["missing"];
  question: string;
  status: CheckpointStatus;
}

export type OverrideChoice =
  | { type: "answer"; text: string }
  | { type: "continue_with_assumptions" }
  | { type: "minimal_safe_scope" }
  | { type: "show_assumptions_first" }
  | { type: "cancel" };

let idCounter = 0;
function makeId(): string {
  idCounter += 1;
  return `chk_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export function createCheckpoint(
  originalRequest: string,
  understanding: UnderstandingResult,
  missingEvidence: SufficiencyResult["missing"],
  question: string,
): PendingCheckpoint {
  return {
    id: makeId(),
    createdAt: Date.now(),
    originalRequest,
    understanding,
    missingEvidence,
    question,
    status: "awaiting_answer",
  };
}

const CONTINUE_ASSUMPTIONS_RE = /\b(continue anyway|just do it|use your best guess|go ahead anyway|proceed anyway|your call|you decide)\b/i;
const MINIMAL_SCOPE_RE = /\b(minimal( safe)?( scope)?|smallest( safe)?( change| version)?|just the basics|keep it minimal)\b/i;
const SHOW_ASSUMPTIONS_RE = /\b(show( me)? (your |the )?assumptions|what are you assuming|list your assumptions)\b/i;
const CANCEL_RE = /\b(cancel|never ?mind|forget it|stop|nvm)\b/i;

export function classifyOverride(text: string): OverrideChoice {
  const t = text.trim();
  if (CANCEL_RE.test(t)) return { type: "cancel" };
  if (SHOW_ASSUMPTIONS_RE.test(t)) return { type: "show_assumptions_first" };
  if (MINIMAL_SCOPE_RE.test(t)) return { type: "minimal_safe_scope" };
  if (CONTINUE_ASSUMPTIONS_RE.test(t)) return { type: "continue_with_assumptions" };
  return { type: "answer", text: t };
}

export function mergeAnswerIntoUnderstanding(understanding: UnderstandingResult, answerText: string): UnderstandingResult {
  return {
    ...understanding,
    normalizedRequest: `${understanding.normalizedRequest} (clarified: ${answerText.trim()})`,
    ambiguities: [],
    assumptions: [...understanding.assumptions, `User clarified: ${answerText.trim()}`],
    requiresClarification: false,
    clarificationQuestion: null,
  };
}

export function buildResumedRequestText(checkpoint: PendingCheckpoint, answerText: string): string {
  return `${checkpoint.originalRequest}\n\n(Answering your question "${checkpoint.question}": ${answerText.trim()})`;
}

export function describeOverride(choice: OverrideChoice): string {
  switch (choice.type) {
    case "answer":
      return `User answered: "${choice.text}"`;
    case "continue_with_assumptions":
      return "User chose to continue with the assistant's best assumptions.";
    case "minimal_safe_scope":
      return "User chose to proceed with the smallest safe scope only.";
    case "show_assumptions_first":
      return "User asked to see the assumptions before continuing.";
    case "cancel":
      return "User cancelled the pending request.";
  }
}
