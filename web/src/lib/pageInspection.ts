/**
 * Critical Reliability Sprint — Priority 5 (Autonomous UI Inspection).
 * Web mirror of expo/lib/pageInspection.ts.
 */
import type { ProjectFile } from "@/lib/types";
import { verifyFileFunctionality, formatFunctionalReport, type FileFunctionalReport } from "@/lib/functionalVerification";
import { scanNavigationLinks, formatNavigationFindings } from "@/lib/navigationIntelligence";
import { evaluateProductQuality, buildQualityCriticInstruction, type QualityVerdict } from "@/lib/productQualityCritic";

const INSPECTABLE_EXT = /\.(tsx|jsx|ts|js|html)$/i;

export function isWholeProjectInspectionRequest(userText: string): boolean {
  return /\b(check everything|audit everything|fix (the )?whole (page|app|project)|check the whole (app|project)|go through every|inspect (the )?whole|test everything)\b/i.test(userText);
}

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
 * Whole-Project Review), broadened. Mirrors expo/lib/pageInspection.ts's
 * `inspectWholeProjectDeep` exactly: reuses `navigationIntelligence.ts`'s
 * link scan and `productQualityCritic.ts`'s quality score on top of the
 * existing functional-wiring scan, so a genuine "check everything" request
 * covers wiring + navigation + product quality, not just wiring.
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
