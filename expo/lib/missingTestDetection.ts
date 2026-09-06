/**
 * Phase 8, Section 29 — Missing Test Detection.
 *
 * Real, bounded scan: a source file is flagged when no sibling test file
 * (same base name + .test./.contract.test. suffix, anywhere in the project)
 * exists for it. Heuristic naming-convention check, not a coverage-tool
 * integration (none is available in this sandbox).
 */
import type { ProjectFile } from "./buildProjects";

const TESTABLE_RE = /\.(ts|tsx)$/;
const TEST_RE = /\.(test|spec)\.(ts|tsx)$/;
const SKIP_RE = /(^|\/)(index|_layout|App|main|_app)\.[jt]sx?$/;

export interface MissingTestFinding {
  path: string;
  reason: string;
}

export function detectMissingTests(files: ProjectFile[]): MissingTestFinding[] {
  const testBaseNames = new Set(
    files.filter((f) => TEST_RE.test(f.path)).map((f) => f.path.split("/").pop()?.split(".")[0]),
  );
  const findings: MissingTestFinding[] = [];
  for (const f of files) {
    if (!TESTABLE_RE.test(f.path) || TEST_RE.test(f.path) || SKIP_RE.test(f.path)) continue;
    const base = f.path.split("/").pop()?.replace(/\.(ts|tsx)$/, "");
    if (base && !testBaseNames.has(base)) {
      findings.push({ path: f.path, reason: `No test file found for ${f.path} (looked for a matching .test./.spec. file by base name).` });
    }
  }
  return findings.slice(0, 30);
}

export function formatMissingTestFindings(findings: MissingTestFinding[]): string {
  if (findings.length === 0) return "";
  const lines = [`Files with no matching test file (${findings.length}), naming-convention check only:`];
  for (const f of findings.slice(0, 10)) lines.push(`- ${f.path}`);
  return lines.join("\n");
}
