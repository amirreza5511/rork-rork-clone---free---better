/**
 * Phase 16 — catch when a new change breaks something that used to work.
 *
 * Pure decision layer over evidence already produced by Phase 15
 * (buildVerification) and the existing self-debug comparison
 * (selfDebug.compareFailures) + checkpoint history (checkpoints.ts).
 * No new capture mechanism, no new AI call — just an honest verdict on
 * "is this worse than the last known-good state" and, when the automatic
 * debug budget is exhausted without fixing it, a safe revert instead of
 * leaving the project broken.
 */

import { compareFailures, type FailureComparison } from "@/lib/selfDebug";

export interface RegressionVerdict {
  /** true when the current state is provably worse than the last known-good baseline. */
  isRegression: boolean;
  comparison: FailureComparison;
  detail: string;
}

/**
 * Compares the current error set against the last known-good baseline
 * (empty errors, or the error set recorded the last time verification
 * passed/partial). Only "worse" counts as a real regression — "same" or
 * "improved" or "fixed" are not, even if some errors remain.
 */
export function checkRegression(baselineErrors: string[], currentErrors: string[]): RegressionVerdict {
  const comparison = compareFailures(baselineErrors, currentErrors);
  if (comparison === "worse") {
    return {
      isRegression: true,
      comparison,
      detail: `this change introduced new failures that weren't present in the last known-good state (${currentErrors.length} error(s) now vs ${baselineErrors.length} before)`,
    };
  }
  return { isRegression: false, comparison, detail: "no regression vs the last known-good state" };
}

/**
 * Decides whether an automatic revert is warranted: only when the debug
 * budget for THIS session is exhausted (no more automatic rounds left) AND
 * the current state is a real regression vs. the last known-good baseline.
 * Never reverts a change that's merely "not fixed yet" if it isn't actually
 * worse than before — that would throw away real, if incomplete, progress.
 */
export function shouldAutoRevert(regression: RegressionVerdict, roundsExhausted: boolean): boolean {
  return regression.isRegression && roundsExhausted;
}

export function formatRegressionNotice(regression: RegressionVerdict, reverted: boolean): string {
  const head = regression.isRegression ? "🔻 Regression detected" : "✅ No regression";
  const action = reverted ? " — auto-reverted to the last known-good checkpoint." : "";
  return `${head}: ${regression.detail}${action}`;
}
