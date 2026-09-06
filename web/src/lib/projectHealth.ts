/**
 * AUN2 Project Brain phase — Sections 15/16/18: Duplicate Logic Detection,
 * Dead Code Detection, and the Project Health Engine rollup.
 *
 * Built entirely on top of the Phase 7 index (`projectIndex.ts`) that
 * already exists — zero added AI calls, deterministic, never throws. This
 * is intentionally heuristic (not a real static analyzer): it flags real,
 * checkable signals (identical exported-function-name sets across two
 * unrelated files; an exported name that's never referenced by any other
 * file's `dependsOn`/text) and is honest about the false positives that
 * approach can produce (e.g. an intentionally-shared name pattern, or an
 * entry point no other file needs to reference). Findings are advisory,
 * never auto-applied. Mirrors expo/lib/projectHealth.ts.
 */
import type { ProjectIndex } from "@/lib/projectIndex";
import type { ArchitectureModel } from "@/lib/architectureModel";
import { classifyFileRole } from "@/lib/architectureModel";

export interface DuplicateLogicFinding {
  paths: string[];
  sharedExports: string[];
  reason: string;
}

/**
 * Section 15 — flags pairs/groups of files whose exported-name sets overlap
 * heavily (>=2 shared names) AND aren't already related via dependsOn (so
 * this doesn't just flag a file and the thing that legitimately re-exports
 * it).
 */
export function detectDuplicateLogic(index: ProjectIndex): DuplicateLogicFinding[] {
  const entries = Object.values(index.files).filter((e) => e.exports.length > 0);
  const findings: DuplicateLogicFinding[] = [];
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (a.dependsOn.includes(b.path) || b.dependsOn.includes(a.path)) continue;
      const shared = a.exports.filter((e) => b.exports.includes(e) && e.length > 3);
      const isGeneric = (n: string) => /^(default|index|main|Component|Screen|Page|View)$/i.test(n);
      const meaningfulShared = shared.filter((n) => !isGeneric(n));
      if (meaningfulShared.length >= 2) {
        findings.push({
          paths: [a.path, b.path],
          sharedExports: meaningfulShared,
          reason: `Both files export the same ${meaningfulShared.length} name(s) (${meaningfulShared.slice(0, 4).join(", ")}) without either depending on the other — possibly duplicated logic worth consolidating.`,
        });
      }
    }
  }
  return findings.slice(0, 25);
}

export interface DeadCodeFinding {
  path: string;
  unreferencedExports: string[];
  reason: string;
}

const ENTRY_POINT_RE = /(^|\/)(index|main|App)\.[jt]sx?$/;

/**
 * Section 16 — flags files whose exports are never referenced by any other
 * file's `dependsOn`. Skips likely entry-point files (index/main/App) since
 * those are legitimately unreferenced by design — an honest exclusion,
 * stated directly in the finding's absence, not a loophole.
 */
export function detectDeadCode(index: ProjectIndex): DeadCodeFinding[] {
  const entries = Object.values(index.files);
  const findings: DeadCodeFinding[] = [];
  for (const entry of entries) {
    if (ENTRY_POINT_RE.test(entry.path) || entry.exports.length === 0) continue;
    const hasAnyDependent = entries.some((other) => other.path !== entry.path && other.dependsOn.some((d) => entry.path.includes(d.replace(/^\.\.?\//, "").replace(/^@\//, ""))));
    if (!hasAnyDependent) {
      findings.push({
        path: entry.path,
        unreferencedExports: entry.exports.slice(0, 10),
        reason: `No other file in the project depends on ${entry.path} or its exports — may be unused. (Excludes app entry points, which are legitimately called by the runtime, not by other files.)`,
      });
    }
  }
  return findings.slice(0, 25);
}

export interface ProjectHealthReport {
  projectId: string;
  fileCount: number;
  duplicates: DuplicateLogicFinding[];
  deadCode: DeadCodeFinding[];
  architectureGaps: string[];
  score: number; // 0..100, higher = healthier. Heuristic, not a certification.
  updatedAt: number;
}

/**
 * Section 18 — Project Health Engine: a single rollup composing duplicate
 * logic, dead code, and a structural-coverage check. Score is a simple,
 * transparent formula so it's inspectable, not a black box.
 */
export function buildProjectHealthReport(index: ProjectIndex, architecture: ArchitectureModel): ProjectHealthReport {
  const duplicates = detectDuplicateLogic(index);
  const deadCode = detectDeadCode(index);
  const fileCount = Object.keys(index.files).length;

  const architectureGaps: string[] = [];
  if (fileCount > 5 && !architecture.roles.frontend?.length) {
    architectureGaps.push("No files classified as frontend/UI — unusual for a project this size, worth confirming that's intentional.");
  }

  const penalty = duplicates.length * 3 + deadCode.length * 2 + architectureGaps.length * 5;
  const score = Math.max(0, Math.min(100, 100 - penalty));

  return { projectId: index.projectId, fileCount, duplicates, deadCode, architectureGaps, score, updatedAt: index.updatedAt };
}

/** Compact prompt block — for injection into any agent's context, mirrors formatArchitectureModel's style. */
export function formatProjectHealthReport(report: ProjectHealthReport): string {
  if (report.duplicates.length === 0 && report.deadCode.length === 0 && report.architectureGaps.length === 0) return "";
  const lines: string[] = [`Project health score: ${report.score}/100 (heuristic — advisory only, never auto-applied)`];
  for (const d of report.duplicates.slice(0, 5)) lines.push(`- Possible duplicate logic: ${d.paths.join(" & ")} — ${d.reason}`);
  for (const dc of report.deadCode.slice(0, 5)) lines.push(`- Possible dead code: ${dc.path} — ${dc.reason}`);
  for (const g of report.architectureGaps) lines.push(`- ${g}`);
  return lines.join("\n");
}

// Re-export so callers only need one import for role classification alongside health.
export { classifyFileRole };
