/**
 * AUN Website Sprint — Section 3 (Multi-Agent Website Team), Browser
 * Verification role execution logic. Reuses functionalVerification.ts's
 * per-file wiring scan and navigationIntelligence.ts's dead-link/observable-
 * outcome checks rather than duplicating them. Honest scope, stated plainly:
 * this is real, bounded STATIC analysis over generated source — there is no
 * live browser-automation tool in this environment, so this role can never
 * claim to have actually clicked a running app.
 */
import type { FileFunctionalReport } from "@/lib/functionalVerification";
import { scanNavigationLinks, formatNavigationFindings } from "@/lib/navigationIntelligence";

export interface BrowserVerificationNote {
  role: "browser_verifier";
  passed: boolean;
  note: string;
}

/** Produces the browser_verifier agent's real, static-analysis-bounded output from the actual generated files. */
export function runBrowserVerification(files: { path: string; content: string }[], functional: FileFunctionalReport[] | null, allPaths: string[]): BrowserVerificationNote {
  const linkFindings = files.flatMap((f) => scanNavigationLinks(f.path, f.content, allPaths));
  const errorCount = (functional ?? []).flatMap((r) => r.findings).filter((f) => f.severity === "error").length;
  const passed = errorCount === 0 && linkFindings.length === 0;
  const summary = formatNavigationFindings(functional ?? [], linkFindings);
  const note = `${passed ? "Browser verification PASSED" : "Browser verification FAILED"} (static analysis only, no live browser automation in this environment). ${summary}`;
  return { role: "browser_verifier", passed, note };
}
