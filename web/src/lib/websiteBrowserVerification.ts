/**
 * AUN Website Sprint — Section 10 (Real Browser and Visual Verification).
 *
 * Honest scope, stated plainly up front: no live browser-automation harness
 * (no headless browser, no DOM, no real click/screenshot capability) exists
 * in this environment. This module does NOT claim to close that gap — it
 * closes the real, bounded portion achievable today by combining every
 * already-CLOSED static-analysis signal this sprint has built into ONE
 * aggregate verdict, so at minimum every static-checkable precondition for
 * "the browser-level behavior would work" is verified together, rather than
 * separately and easy to silently skip.
 */
import { runVisualCritique, type VisualCritiqueNote } from "@/lib/visualCritic";
import { runBrowserVerification, type BrowserVerificationNote } from "@/lib/browserVerificationAgent";
import { assess3DWebsiteExperience, type ThreeDAssessment } from "@/lib/website3DIntelligence";
import { assessMotionIntelligence, type MotionAssessment } from "@/lib/websiteMotionIntelligence";
import type { FileFunctionalReport } from "@/lib/functionalVerification";

export interface AggregateBrowserVerdict {
  passed: boolean;
  visual: VisualCritiqueNote;
  browser: BrowserVerificationNote;
  threeD: ThreeDAssessment;
  motion: MotionAssessment;
  note: string;
}

/**
 * Combines every already-CLOSED static verification signal this sprint has
 * built (visual critique, navigation/interaction wiring, 3D concerns, motion
 * concerns) into one aggregate pass/fail verdict — the real, static half of
 * "browser-level verification". Never claims to have observed a running
 * browser; states that boundary in its own output note.
 */
export function verifyBrowserLevelReadiness(
  files: { path: string; content: string }[],
  functional: FileFunctionalReport[] | null,
  allPaths: string[],
): AggregateBrowserVerdict {
  const visual = runVisualCritique(files, functional);
  const browser = runBrowserVerification(files, functional, allPaths);
  const threeD = assess3DWebsiteExperience(files);
  const motion = assessMotionIntelligence(files);
  const passed = visual.verdict.passed && browser.passed && threeD.signals.length === 0 && motion.signals.length === 0;
  const note = passed
    ? "Browser-level readiness PASSED (static aggregate): visual critique, navigation wiring, 3D and motion checks all clear. Honest scope: this is a static-analysis aggregate, not a live browser observation — no browser-automation tool exists in this environment."
    : "Browser-level readiness FAILED (static aggregate) — at least one of visual critique, navigation wiring, 3D, or motion checks found a real issue. Honest scope: this is a static-analysis aggregate, not a live browser observation.";
  return { passed, visual, browser, threeD, motion, note };
}
