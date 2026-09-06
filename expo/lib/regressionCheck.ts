/**
 * Phase 16 (mobile mirror) — catch when a new change breaks something that
 * used to work. Pure decision layer over evidence already produced by
 * buildVerification + selfDebug.compareFailures. No new capture mechanism,
 * no new AI call.
 */
import { compareFailures, type FailureComparison } from "@/lib/selfDebug";

export interface RegressionVerdict {
  isRegression: boolean;
  comparison: FailureComparison;
  detail: string;
}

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

export function shouldAutoRevert(regression: RegressionVerdict, roundsExhausted: boolean): boolean {
  return regression.isRegression && roundsExhausted;
}

export function formatRegressionNotice(regression: RegressionVerdict, reverted: boolean): string {
  const head = regression.isRegression ? "🔻 Regression detected" : "✅ No regression";
  const action = reverted ? " — auto-reverted to the last known-good checkpoint." : "";
  return `${head}: ${regression.detail}${action}`;
}
