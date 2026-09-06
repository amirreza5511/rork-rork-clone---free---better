/**
 * Phase 8, Section 32 — Workspace Recommendations.
 *
 * Thin merge layer only: takes the already-real findings from health,
 * TODOs, refactoring suggestions, and missing-test detection and merges
 * them into ONE prioritized list — never recomputes any of them.
 */
import type { WorkspaceHealthReport } from "@/lib/workspaceIntelligenceRuntime";
import type { MissingTestFinding } from "@/lib/missingTestDetection";

export interface WorkspaceRecommendation {
  priority: number; // lower = more urgent
  text: string;
}

export function buildWorkspaceRecommendations(
  report: WorkspaceHealthReport,
  refactoringSuggestions: string[],
  missingTests: MissingTestFinding[],
): WorkspaceRecommendation[] {
  const recs: WorkspaceRecommendation[] = [];

  for (const s of report.secretFindings) recs.push({ priority: 1, text: `Security risk: ${s.detail} (${s.path})` });
  for (const d of report.health.deadCode.slice(0, 5)) recs.push({ priority: 2, text: `Possible dead code: ${d.path}` });
  for (const dup of report.health.duplicates.slice(0, 5)) recs.push({ priority: 2, text: `Possible duplicate logic: ${dup.paths.join(" & ")}` });
  for (const s of refactoringSuggestions.slice(0, 5)) recs.push({ priority: 3, text: s });
  for (const t of report.todos.slice(0, 5)) recs.push({ priority: 4, text: `Outstanding ${t.kind} at ${t.path}:${t.line} — ${t.text || "(no detail)"}` });
  for (const m of missingTests.slice(0, 5)) recs.push({ priority: 5, text: `No test file for ${m.path}` });

  return recs.sort((a, b) => a.priority - b.priority).slice(0, 20);
}

export function formatWorkspaceRecommendations(recs: WorkspaceRecommendation[]): string {
  if (recs.length === 0) return "";
  const lines = ["Workspace recommendations (highest priority first):"];
  for (const r of recs) lines.push(`- ${r.text}`);
  return lines.join("\n");
}
