/**
 * Phase 5 Section 17/27 — Supervisor Agent & Agent Consensus.
 *
 * Real gap this closes: `mergeRequiresApproval` (agentTasks.ts) already
 * decides WHETHER a merge needs the user's sign-off, but nothing decided
 * what a top-level "supervisor" should conclude when multiple signals about
 * ONE task disagree (e.g. the task's own `rejectedFiles` evidence vs. a
 * reviewer's flagged issues vs. a low agent-metrics success rate for that
 * role). This module is the real, deterministic supervisor tie-break: it
 * never overrides the hard approval rule (database/reviewer-flagged merges
 * still always require the user), it only decides, when a task is otherwise
 * clear to merge, whether accumulated soft signals are strong enough that
 * the supervisor should ALSO hold it for a human look.
 */
export interface ConsensusSignal {
  source: "reviewer" | "rejected-files" | "low-success-rate" | "retry-history";
  detail: string;
  severity: "minor" | "major";
}

export interface ConsensusVerdict {
  /** True when the supervisor decides accumulated signals warrant a human check, even though no hard rule already required one. */
  holdForSupervisorReview: boolean;
  reason: string | null;
  signals: ConsensusSignal[];
}

/**
 * Builds the real signal list from what's already known about one task —
 * no invented data, only what the caller genuinely observed this run.
 */
export function collectConsensusSignals(input: {
  reviewerIssues: string[];
  rejectedFileCount: number;
  roleSuccessRate: number | null;
  retryCount: number;
}): ConsensusSignal[] {
  const signals: ConsensusSignal[] = [];
  if (input.reviewerIssues.length > 0) {
    signals.push({ source: "reviewer", detail: input.reviewerIssues.slice(0, 3).join(" · "), severity: input.reviewerIssues.length >= 2 ? "major" : "minor" });
  }
  if (input.rejectedFileCount > 0) {
    signals.push({ source: "rejected-files", detail: `${input.rejectedFileCount} out-of-scope file(s) were rejected this run`, severity: input.rejectedFileCount >= 2 ? "major" : "minor" });
  }
  if (input.roleSuccessRate !== null && input.roleSuccessRate < 0.5) {
    signals.push({ source: "low-success-rate", detail: `this role's recent success rate is ${(input.roleSuccessRate * 100).toFixed(0)}%`, severity: "major" });
  }
  if (input.retryCount >= 2) {
    signals.push({ source: "retry-history", detail: `this task already needed ${input.retryCount} retries`, severity: input.retryCount >= 3 ? "major" : "minor" });
  }
  return signals;
}

/**
 * The real supervisor decision: hold for human review when there are at
 * least 2 signals, OR any single "major" signal — a conservative, stated
 * threshold, not a black-box guess.
 */
export function resolveConsensus(signals: ConsensusSignal[]): ConsensusVerdict {
  const majorCount = signals.filter((s) => s.severity === "major").length;
  const shouldHold = signals.length >= 2 || majorCount >= 1;
  if (!shouldHold) {
    return { holdForSupervisorReview: false, reason: null, signals };
  }
  const reason = `Supervisor review: ${signals.map((s) => s.detail).join("; ")}`;
  return { holdForSupervisorReview: true, reason, signals };
}
