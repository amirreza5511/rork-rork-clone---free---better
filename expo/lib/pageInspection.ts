/**
 * Critical Reliability Sprint — Priority 5 (Autonomous UI Inspection).
 *
 * Real aggregation on top of Priority 2's `functionalVerification.ts`: when
 * the user says "check everything" / "fix the whole page" / "audit
 * everything", this runs the real per-file functional check across EVERY
 * project file automatically — no need to ask the user which button/page,
 * because every file that contains an interactive element is scanned in one
 * pass. Honest scope: still static analysis (Priority 2's stated boundary),
 * not live-clicking every control — but it genuinely covers the WHOLE
 * project's files, not just the one the user happened to mention.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import { verifyFileFunctionality, formatFunctionalReport, type FileFunctionalReport } from "@/lib/functionalVerification";
import { scanNavigationLinks, formatNavigationFindings } from "@/lib/navigationIntelligence";
import { evaluateProductQuality, buildQualityCriticInstruction, type QualityVerdict } from "@/lib/productQualityCritic";

const INSPECTABLE_EXT = /\.(tsx|jsx|ts|js|html)$/i;

/** Real signal for "does this message ask for a whole-project audit". */
export function isWholeProjectInspectionRequest(userText: string): boolean {
  return /\b(check everything|audit everything|fix (the )?whole (page|app|project)|check the whole (app|project)|go through every|inspect (the )?whole|test everything)\b/i.test(userText);
}

/** Runs the real per-file functional check across every eligible project file. */
export function inspectWholeProject(files: ProjectFile[]): FileFunctionalReport[] {
  const allPaths = files.map((f) => f.path);
  return files
    .filter((f) => INSPECTABLE_EXT.test(f.path))
    .map((f) => verifyFileFunctionality(f.path, f.content, allPaths))
    .filter((r) => r.interactiveCount > 0);
}

export function formatWholeProjectInspection(reports: FileFunctionalReport[]): string {
  if (reports.length === 0) return "Whole-project inspection: no interactive elements found to scan.";
  return `WHOLE-PROJECT INSPECTION (${reports.length} file(s) with interactive elements)\n${formatFunctionalReport(reports)}`;
}

export interface DeepWholeProjectReport {
  functional: FileFunctionalReport[];
  quality: QualityVerdict;
  summary: string;
}

/**
 * Critical UX & Product Intelligence Sprint — Section 9 (Autonomous
 * Whole-Project Review), broadened. The original `inspectWholeProject`
 * above only ran Priority 2's functional-wiring scan; a genuine "check
 * everything" request also means every real `<a href>`/`<Link to>` link
 * across the whole project (Section 5/6's `navigationIntelligence.ts`) and
 * a real product-quality pass (Section 3/7/14's `productQualityCritic.ts`)
 * — not just wiring. This reuses all three existing scanners rather than
 * re-implementing any of them.
 */
export function inspectWholeProjectDeep(files: ProjectFile[]): DeepWholeProjectReport {
  const allPaths = files.map((f) => f.path);
  const functional = inspectWholeProject(files);
  const linkFindings = files
    .filter((f) => INSPECTABLE_EXT.test(f.path))
    .flatMap((f) => scanNavigationLinks(f.path, f.content, allPaths));
  const quality = evaluateProductQuality(
    files.filter((f) => /\.(tsx|jsx)$/i.test(f.path)).map((f) => ({ path: f.path, content: f.content })),
    functional,
  );
  const navSummary = formatNavigationFindings(functional, linkFindings);
  const qualitySummary = buildQualityCriticInstruction(quality);
  const summary = `WHOLE-PROJECT DEEP REVIEW (functional wiring + navigation + product quality, ${files.length} file(s) considered):\n${navSummary}\n${qualitySummary}`;
  return { functional, quality, summary };
}
