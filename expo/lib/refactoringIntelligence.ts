/**
 * AUN2 Project Brain phase (mobile) — Section 17: Refactoring Intelligence.
 *
 * Distinct from the raw findings it consumes (Section 15 `detectDuplicateLogic`,
 * Section 16 `detectDeadCode`, Section 14 `detectArchitectureDrift`): this
 * module turns those RAW findings into concrete, actionable recommendations
 * — "consolidate X into Y", "remove Y", "move Z to match convention" — with
 * a stated safety caveat that these are advisory suggestions requiring human
 * confirmation, never auto-applied. It does not detect anything new itself.
 */
import type { DuplicateLogicFinding, DeadCodeFinding } from "@/lib/projectHealth";
import type { DriftFinding } from "@/lib/driftDetection";

export interface RefactoringSuggestion {
  kind: "consolidate" | "remove" | "relocate";
  targets: string[];
  suggestion: string;
}

/**
 * Section 17 — real, bounded suggestion generation from already-detected
 * findings. Every suggestion traces back to one specific finding; nothing
 * is invented beyond what Sections 14/15/16 already found.
 */
export function buildRefactoringSuggestions(
  duplicates: DuplicateLogicFinding[],
  deadCode: DeadCodeFinding[],
  drift: DriftFinding[],
): RefactoringSuggestion[] {
  const suggestions: RefactoringSuggestion[] = [];

  for (const d of duplicates.slice(0, 10)) {
    suggestions.push({
      kind: "consolidate",
      targets: d.paths,
      suggestion: `Consider consolidating ${d.paths.join(" and ")} into one shared module — they export the same ${d.sharedExports.slice(0, 3).join(", ")}. Confirm behavior is actually identical before merging.`,
    });
  }

  for (const dc of deadCode.slice(0, 10)) {
    suggestions.push({
      kind: "remove",
      targets: [dc.path],
      suggestion: `${dc.path} appears unused project-wide — safe to remove after confirming it isn't an external entry point or dynamically referenced.`,
    });
  }

  for (const df of drift.slice(0, 10)) {
    suggestions.push({
      kind: "relocate",
      targets: [df.path],
      suggestion: `Consider moving ${df.path} under "${df.expectedLocation}/" to match the project's own established convention for ${df.role} files.`,
    });
  }

  return suggestions.slice(0, 20);
}

export function formatRefactoringSuggestions(suggestions: RefactoringSuggestion[]): string {
  if (suggestions.length === 0) return "";
  return suggestions.map((s) => `- [${s.kind}] ${s.suggestion}`).join("\n");
}
