/**
 * Critical Reliability Sprint — Priority 6 (Hard Requirement Revision).
 *
 * When the user explicitly changes direction or rejects the current solution,
 * this must not be treated as "one more incremental patch on the existing
 * architecture" — the latest accepted requirement becomes the authoritative
 * goal and a real redesign (not a small patch-sized plan) must be triggered.
 *
 * Reuses `feedbackSignals.ts`'s `detectRequirementOverride` (already-real,
 * tested direction-change detector) rather than duplicating the regex —
 * this module adds the missing downstream half: forcing the planner's
 * size/scope decision to "large" and recording the prior architecture as
 * invalidated in project memory, instead of leaving the override note as
 * purely advisory prompt text.
 */
import { detectRequirementOverride, buildRequirementOverrideNote } from "@/lib/feedbackSignals";

export interface RedesignDecision {
  /** True when this turn's request must be treated as a redesign, not a patch. */
  forceRedesign: boolean;
  /** Honest note to record in memory + surface to the model, explaining WHY. */
  note: string | null;
}

/**
 * Decides whether the user's message this turn is a genuine direction change
 * that must invalidate the current architecture and start a redesign.
 * Conservative: only fires on the same explicit override phrasing already
 * proven safe by `feedbackSignals.contract.test.ts` — no new guessing.
 */
export function decideRequirementRevision(userText: string): RedesignDecision {
  const isOverride = detectRequirementOverride(userText);
  if (!isOverride) {
    return { forceRedesign: false, note: null };
  }
  return {
    forceRedesign: true,
    note: buildRequirementOverrideNote(userText),
  };
}

/**
 * Builds the mandatory system-prompt directive when a redesign is forced —
 * tells the model the OLD architecture/approach is no longer authoritative
 * and the LATEST requirement below is what must be built instead.
 */
export function buildRedesignDirective(userText: string): string {
  const clipped = userText.trim().slice(0, 200);
  return (
    `HARD REQUIREMENT REVISION (Priority 6): the user just changed direction — "${clipped}". ` +
    `The PREVIOUS architecture/approach is INVALIDATED for this request. Do not keep patching the old ` +
    `structure incrementally: treat this as a REDESIGN — replan the affected structure/screens/files from ` +
    `the new requirement as the authoritative goal, then implement it consistently, rather than layering ` +
    `the new ask on top of the old shape.`
  );
}
