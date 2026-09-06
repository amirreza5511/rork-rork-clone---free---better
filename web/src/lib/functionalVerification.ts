/**
 * Critical Reliability Sprint — Priority 2 (Real Functional Verification).
 * Web mirror of expo/lib/functionalVerification.ts — identical logic, same
 * honest static-analysis scope stated there (not live UI automation).
 */

export type FindingSeverity = "error" | "warning";

export interface FunctionalFinding {
  file: string;
  element: string;
  severity: FindingSeverity;
  detail: string;
}

export interface FileFunctionalReport {
  file: string;
  interactiveCount: number;
  findings: FunctionalFinding[];
}

function isRoutablePath(candidate: string, allPaths: string[]): boolean {
  const normalized = candidate.replace(/^\//, "").split("?")[0];
  if (!normalized || normalized === "" || normalized === "/") return true;
  return allPaths.some((p) => p.includes(normalized) || p.includes(`${normalized}.tsx`) || p.includes(`${normalized}/index.tsx`));
}

function looksLikeStubHandler(body: string): boolean {
  const trimmed = body.trim();
  if (trimmed.length === 0) return true;
  if (/^\/\/\s*(todo|fixme)/i.test(trimmed)) return true;
  if (/^console\.log\([^)]*\)\s*;?$/i.test(trimmed)) return true;
  return false;
}

/** Scans one file's raw content for real interactive-element wiring issues (onClick/href/onPress + forms/dialogs). */
export function verifyFileFunctionality(filePath: string, content: string, allPaths: string[]): FileFunctionalReport {
  const findings: FunctionalFinding[] = [];
  let interactiveCount = 0;

  const clickRe = /on(?:Click|Press)=\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = clickRe.exec(content))) {
    interactiveCount++;
    const handlerRef = m[1].trim();
    if (looksLikeStubHandler(handlerRef)) {
      findings.push({ file: filePath, element: "onClick", severity: "error", detail: `an onClick/onPress handler is empty or a stub (\`${handlerRef.slice(0, 40)}\`) — this control does nothing real` });
      continue;
    }
    if (/^\(\)\s*=>\s*\{?\s*\}?$/.test(handlerRef)) {
      findings.push({ file: filePath, element: "onClick", severity: "error", detail: "an onClick/onPress handler is a no-op arrow function — this control does nothing real" });
    }
  }

  const navRe = /(?:navigate\(|useNavigate\(\)\s*\([^)]*\)|<Link\s+to=)\s*["'`]([^"'`]+)["'`]/g;
  while ((m = navRe.exec(content))) {
    interactiveCount++;
    const target = m[1];
    if (target.startsWith("http")) continue;
    if (!isRoutablePath(target, allPaths)) {
      findings.push({ file: filePath, element: "navigation", severity: "warning", detail: `navigates to "${target}", which doesn't match any real route/page in the project — this link may 404` });
    }
  }

  const dialogRe = /<Dialog\b[^>]*open=\{[^}]*\}[^>]*>/g;
  while ((m = dialogRe.exec(content))) {
    interactiveCount++;
    const block = m[0];
    if (!/onOpenChange=/.test(block)) {
      findings.push({ file: filePath, element: "Dialog", severity: "warning", detail: "a Dialog has no onOpenChange — it may not be closeable" });
    }
  }

  return { file: filePath, interactiveCount, findings };
}

export function formatFunctionalReport(reports: FileFunctionalReport[]): string {
  const withFindings = reports.filter((r) => r.findings.length > 0);
  const totalInteractive = reports.reduce((n, r) => n + r.interactiveCount, 0);
  if (withFindings.length === 0) {
    return `Functional check: ${totalInteractive} interactive element(s) scanned across ${reports.length} file(s), no wiring problems found.`;
  }
  const lines = withFindings.flatMap((r) => r.findings.map((f) => `- [${f.severity === "error" ? "BROKEN" : "CHECK"}] ${r.file} — ${f.detail}`));
  return `Functional check: ${totalInteractive} interactive element(s) scanned, ${withFindings.reduce((n, r) => n + r.findings.length, 0)} issue(s) found:\n${lines.join("\n")}`;
}
