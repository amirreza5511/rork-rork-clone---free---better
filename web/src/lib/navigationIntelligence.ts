/**
 * Critical UX & Product Intelligence Sprint — Section 5 (Navigation
 * Intelligence) + Section 6 (Real Interaction Verification). Web mirror of
 * expo/lib/navigationIntelligence.ts — identical logic, `<a href>`/`<Link
 * to>` scanning is especially relevant on this platform's real router.
 */
import type { FileFunctionalReport, FunctionalFinding } from "@/lib/functionalVerification";

const HREF_RE = /<a\b[^>]*href=["'`]([^"'`]+)["'`]/g;
const LINK_TO_RE = /<Link\b[^>]*\bto=["'`]([^"'`]+)["'`]/g;

const OBSERVABLE_OUTCOME_HINTS = /(setState|set[A-Z]\w*\(|navigate\(|toast|Toast|setVisible|setOpen|setIsOpen|setModalVisible|dispatch\()/;

function isRoutable(target: string, allPaths: string[]): boolean {
  const normalized = target.replace(/^\//, "").split(/[?#]/)[0];
  if (!normalized || normalized === "") return true;
  if (/^https?:\/\//i.test(target) || target.startsWith("mailto:") || target.startsWith("tel:")) return true;
  const needle = normalized.toLowerCase();
  return allPaths.some((p) => {
    const lower = p.toLowerCase();
    return lower.includes(needle) || lower.includes(`${needle}.tsx`) || lower.includes(`${needle}/index.tsx`);
  });
}

export function scanNavigationLinks(filePath: string, content: string, allPaths: string[]): FunctionalFinding[] {
  const findings: FunctionalFinding[] = [];
  let m: RegExpExecArray | null;

  const hrefRe = new RegExp(HREF_RE.source, "g");
  while ((m = hrefRe.exec(content))) {
    const target = m[1];
    if (!isRoutable(target, allPaths)) {
      findings.push({ file: filePath, element: "link", severity: "warning", detail: `a link points to "${target}", which doesn't match any real route in the project — this may be a dead end` });
    }
  }

  const linkToRe = new RegExp(LINK_TO_RE.source, "g");
  while ((m = linkToRe.exec(content))) {
    const target = m[1];
    if (!isRoutable(target, allPaths)) {
      findings.push({ file: filePath, element: "Link", severity: "warning", detail: `a <Link> points to "${target}", which doesn't match any real route in the project — this may be a dead end` });
    }
  }

  return findings;
}

export function hasObservableOutcome(handlerBody: string): boolean {
  return OBSERVABLE_OUTCOME_HINTS.test(handlerBody);
}

export function formatNavigationFindings(reports: FileFunctionalReport[], extraLinkFindings: FunctionalFinding[]): string {
  const all = [...reports.flatMap((r) => r.findings), ...extraLinkFindings];
  if (all.length === 0) {
    return "Navigation intelligence: every nav path/CTA/link scanned resolves to a real destination.";
  }
  const lines = all.map((f) => `- [${f.severity === "error" ? "BROKEN" : "CHECK"}] ${f.file} — ${f.detail}`);
  return `Navigation intelligence: ${all.length} navigation issue(s) found:\n${lines.join("\n")}`;
}
