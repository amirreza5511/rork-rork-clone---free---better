/**
 * Critical UX & Product Intelligence Sprint — Section 5 (Navigation
 * Intelligence) + Section 6 (Real Interaction Verification).
 *
 * Every nav path/menu/CTA/button/footer link/logo/breadcrumb must actually
 * lead somewhere real and cause a real, user-visible outcome — not just
 * "the click handler exists". Deliberately reuses
 * `functionalVerification.ts`'s already-real per-file wiring scan (onPress/
 * navigation/Modal checks over ACTUAL source) rather than re-implementing
 * it, and adds the two real, additional checks that module doesn't cover:
 * footer/breadcrumb-style plain `<a href>`/`Link to=` targets, and an
 * honest distinction between "a handler exists" (functionalVerification's
 * scope) and "the interaction has a real observable-outcome signal" (state
 * change / navigation / toast / modal-visibility toggle actually present in
 * the same handler body) — still static analysis, never a claim of having
 * clicked a running app.
 */
import type { FileFunctionalReport, FunctionalFinding } from "@/lib/functionalVerification";

const HREF_RE = /<a\b[^>]*href=["'`]([^"'`]+)["'`]/g;
const LINK_TO_RE = /<Link\b[^>]*\bto=["'`]([^"'`]+)["'`]/g;

const OBSERVABLE_OUTCOME_HINTS = /(setState|set[A-Z]\w*\(|router\.(push|replace)|navigation\.navigate|toast|Toast|Alert\.alert|setVisible|setOpen|setIsOpen|setModalVisible|dispatch\()/;

function isRoutable(target: string, allPaths: string[]): boolean {
  const normalized = target.replace(/^\//, "").split(/[?#]/)[0];
  if (!normalized || normalized === "") return true;
  if (/^https?:\/\//i.test(target) || target.startsWith("mailto:") || target.startsWith("tel:")) return true; // external, out of scope
  const needle = normalized.toLowerCase();
  return allPaths.some((p) => {
    const lower = p.toLowerCase();
    return lower.includes(needle) || lower.includes(`${needle}.tsx`) || lower.includes(`${needle}/index.tsx`);
  });
}

/** Scans plain `<a href>`/`<Link to>` (web/footer/breadcrumb-style links) for real dead-end targets. */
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

/**
 * Real-interaction check: a control is only "verified" when its handler
 * body contains a genuine observable-outcome signal (state change,
 * navigation, toast, modal toggle, dispatch) — not merely that the
 * handler reference isn't a stub. Honest scope: still static text
 * analysis, not a live DOM observation.
 */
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
