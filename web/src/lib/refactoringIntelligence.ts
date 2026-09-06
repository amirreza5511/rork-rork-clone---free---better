/**
 * AUN2 Project Brain phase (web mirror) — Section 17: Refactoring
 * Intelligence. See expo/lib/refactoringIntelligence.ts for the full
 * header — logic is byte-identical aside from import paths.
 */
import type { DuplicateLogicFinding, DeadCodeFinding } from "@/lib/projectHealth";
import type { DriftFinding } from "@/lib/driftDetection";

export interface RefactoringSuggestion {
  kind: "consolidate" | "remove" | "relocate";
  targets: string[];
  suggestion: string;
}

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
