/**
 * AUN Website Sprint — Section 9 (Multi-Page and Route Verification).
 *
 * Ties the already-CLOSED `websitePlanningEngine.ts`'s planned page count to
 * the already-CLOSED `completionGate.ts`'s `multiPageClaim` enforcement, and
 * reuses the already-CLOSED `navigationIntelligence.ts`'s dead-link scan for
 * the "no dead links" requirement — never re-deriving either signal. Honest
 * scope, stated plainly: real, checkable static requirements (page files
 * exist, no dead nav links) are enforced here; the requirements this section
 * names that need a LIVE browser (direct URL access, browser back/forward,
 * active-nav-state highlighting) are explicitly NOT claimed as covered — no
 * such runtime-browser harness exists in this environment.
 */
import type { WebsitePlan } from "@/lib/websitePlanningEngine";
import { scanNavigationLinks, formatNavigationFindings } from "@/lib/navigationIntelligence";
import type { FileFunctionalReport } from "@/lib/functionalVerification";

export interface RouteVerificationResult {
  requiredPages: number;
  actualPageFiles: number;
  passed: boolean;
  deadLinkCount: number;
  note: string;
}

const PAGE_FILE_RE = /\.(tsx|jsx|html)$/i;

/** Counts real, distinct page/route files among generated files — never a guess, only files that literally exist. */
function countPageFiles(files: { path: string }[]): number {
  return files.filter((f) => PAGE_FILE_RE.test(f.path) && !/\/(components|hooks|lib|utils)\//i.test(f.path)).length;
}

/**
 * Verifies a website build against its own real plan: enough real page
 * files were committed, and no dead navigation links exist among them.
 */
export function verifyMultiPageRoutes(
  plan: WebsitePlan | null,
  files: { path: string; content: string }[],
  functional: FileFunctionalReport[] | null,
): RouteVerificationResult {
  const requiredPages = plan ? plan.pages.length : 0;
  const actualPageFiles = countPageFiles(files);
  const allPaths = files.map((f) => f.path);
  const linkFindings = files.flatMap((f) => scanNavigationLinks(f.path, f.content, allPaths));
  const deadLinkCount = linkFindings.length;
  const passed = actualPageFiles >= requiredPages && deadLinkCount === 0;
  const note = passed
    ? `Route verification PASSED: ${actualPageFiles} real page file(s) committed (${requiredPages} required), no dead navigation links.`
    : `Route verification FAILED: ${actualPageFiles} real page file(s) committed vs ${requiredPages} required; ${deadLinkCount} dead navigation link(s) found. ${formatNavigationFindings(functional ?? [], linkFindings)}`;
  return { requiredPages, actualPageFiles, passed, deadLinkCount, note };
}
