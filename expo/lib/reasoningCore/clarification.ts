/**
 * AUN1 Phase 5 — Persistent Clarification and User Override.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 4, Phase 5.
 *
 * Pure, deterministic state-machine logic — no storage, no model calls here
 * (storage lives in clarificationStore.ts, kept separate per Section 20's
 * per-phase contract discipline). A project may only have ONE open
 * checkpoint at a time; a new clarification-worthy request replaces the
 * stale one rather than stacking (enforced by the caller, since only the
 * caller knows when a new checkpoint is being created).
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

/** Builds a fresh checkpoint from the exact evidence available at the moment a clarify action fires — never guesses missing fields. */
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

// Explicit override phrasing recognized regardless of whether it was typed as
// a later free-text message or produced by a UI tap sending the equivalent
// canonical phrase — the mapping is not solely dependent on exact keyword
// matching in the ORIGINAL ambiguous message (that would defeat the point).
const CONTINUE_ASSUMPTIONS_RE = /\b(continue anyway|just do it|use your best guess|go ahead anyway|proceed anyway|your call|you decide)\b/i;
const MINIMAL_SCOPE_RE = /\b(minimal( safe)?( scope)?|smallest( safe)?( change| version)?|just the basics|keep it minimal)\b/i;
const SHOW_ASSUMPTIONS_RE = /\b(show( me)? (your |the )?assumptions|what are you assuming|list your assumptions)\b/i;
const CANCEL_RE = /\b(cancel|never ?mind|forget it|stop|nvm)\b/i;

/**
 * Classifies the user's next message against an OPEN checkpoint's question.
 * Order matters: explicit override phrases are checked before falling back
 * to "treat as a direct answer" — a genuine answer is the default, not the
 * exception, since most responses to a targeted question are just answers.
 */
export function classifyOverride(text: string): OverrideChoice {
  const t = text.trim();
  if (CANCEL_RE.test(t)) return { type: "cancel" };
  if (SHOW_ASSUMPTIONS_RE.test(t)) return { type: "show_assumptions_first" };
  if (MINIMAL_SCOPE_RE.test(t)) return { type: "minimal_safe_scope" };
  if (CONTINUE_ASSUMPTIONS_RE.test(t)) return { type: "continue_with_assumptions" };
  return { type: "answer", text: t };
}

/**
 * Deterministically merges a direct answer into the held UnderstandingResult
 * WITHOUT a new model call — clears requiresClarification/clarificationQuestion
 * (the question this answer responds to), folds the answer text into
 * assumptions (since we don't re-run full Phase 1 extraction here; a bounded
 * re-extraction is the caller's job only when the answer itself is
 * substantial free text needing re-interpretation, per Phase 5's spec — this
 * function is the deterministic, always-available baseline merge).
 */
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

/** Builds the combined "original request + answer" text used to resume the pipeline without ever asking the user to retype anything. */
export function buildResumedRequestText(checkpoint: PendingCheckpoint, answerText: string): string {
  return `${checkpoint.originalRequest}\n\n(Answering your question "${checkpoint.question}": ${answerText.trim()})`;
}

/** Human-readable summary of what happens for each override choice — used both for logging (decisionTimeline) and for the compact-view note shown to the user. */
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
