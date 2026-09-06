/**
 * Critical Reliability Sprint — Priority 6 (Hard Requirement Revision).
 * Web mirror of expo/lib/requirementRevision.ts — identical semantics.
 */
import { detectRequirementOverride, buildRequirementOverrideNote } from "@/lib/feedbackSignals";

export interface RedesignDecision {
  forceRedesign: boolean;
  note: string | null;
}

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
