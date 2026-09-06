/**
 * Build Coordinator — Phase 1 of the Final Architecture Reliability Plan.
 *
 * This module does NOT replace or rewrite Workspace.tsx's pipeline. It gives
 * the existing pipeline three small, shared primitives that the audit found
 * missing, so the same logic can't drift into two disagreeing copies again:
 *
 * 1. computeFinalVerdict() — the ONE function allowed to turn
 *    (BuildOutcome, VerificationVerdict | undefined, cancelled) into a final
 *    job status. buildOutcome.ts and buildVerification.ts each stay
 *    responsible for classifying their own evidence; this is the single
 *    place their two verdicts are combined. No other code path may compute a
 *    final status by re-deriving it from raw evidence.
 *
 * 2. createExecutionBudget() / noteNetworkAttempt() — one shared counter for
 *    ALL real network attempts made while producing one chat response
 *    (initial build + every silent pre-release repair round + every
 *    reviewer/fix round it triggers). Previously each streamBuild() call had
 *    its OWN local ceiling (see aiEngine.ts), so a build that needed 3 fix
 *    rounds could legitimately make 4x the intended ceiling of real network
 *    attempts before failing honestly. Passing one budget object through
 *    every streamBuild() call for the same user turn closes that gap.
 *
 * 3. createAsyncGuard() — generalizes the per-build smoke-test id-tagging
 *    fix (Workspace.tsx's activeSmokeTestIdRef) into one reusable pattern:
 *    tag every async operation for a job with that job's id, and ignore any
 *    result whose id doesn't match the CURRENTLY active one. Used by the
 *    smoke test today; available for reviewer output / delayed callbacks /
 *    postMessage events that want the same protection.
 */

import type { BuildOutcome } from "@/lib/buildOutcome";
import type { VerificationVerdict } from "@/lib/buildVerification";

export type FinalJobVerdict = "succeeded" | "partial" | "failed" | "cancelled";

/**
 * Single authoritative combination of the two independent classifiers found
 * by the audit. Nothing else may decide "succeeded" vs "failed" — every call
 * site that used to set that status directly should route through here.
 */
export function computeFinalVerdict(input: {
  cancelled: boolean;
  outcome: BuildOutcome;
  verification?: VerificationVerdict;
}): FinalJobVerdict {
  if (input.cancelled) return "cancelled";
  if (input.outcome !== "committed") {
    // chat-reply / fix-round-no-changes are not build failures; everything
    // else (text-only-failure, empty-failure) is an honest failure.
    return input.outcome === "chat-reply" || input.outcome === "fix-round-no-changes" ? "succeeded" : "failed";
  }
  if (!input.verification) return "partial"; // files committed, nothing verified yet
  switch (input.verification.status) {
    case "passed":
      return "succeeded";
    case "partial":
    case "unverified":
      return "partial";
    case "blocked":
    case "failed":
      return "failed";
    default:
      return "partial";
  }
}

/** One shared network-attempt ceiling for every streamBuild() call in a single user turn. */
export interface ExecutionBudget {
  readonly jobId: string;
  readonly maxAttempts: number;
  used: number;
}

export function createExecutionBudget(jobId: string, maxAttempts = 24): ExecutionBudget {
  return { jobId, maxAttempts, used: 0 };
}

/**
 * Call before every real network attempt. Throws once the shared ceiling for
 * this job is exceeded, so the pipeline stops honestly instead of the
 * initial build, silent repair rounds, and reviewer rounds each getting
 * their own full ceiling and multiplying the real worst case.
 */
export function noteNetworkAttempt(budget: ExecutionBudget | undefined, providerLabel: string): void {
  if (!budget) return; // no shared budget passed — caller keeps its own local ceiling
  budget.used++;
  if (budget.used > budget.maxAttempts) {
    throw new Error(
      `Reached the shared network-attempt ceiling (${budget.maxAttempts}) for this entire request across the build, all repair rounds, and reviewer rounds — stopping honestly instead of retrying forever. Last provider tried: ${providerLabel}.`,
    );
  }
}

/**
 * Generalizes the per-build smoke-test id-tagging fix into one reusable
 * guard: tag an async dispatch with the job's current id, and ignore any
 * result that arrives after a NEWER id has become active.
 */
export interface AsyncGuard {
  current: string | null;
}

export function createAsyncGuard(): AsyncGuard {
  return { current: null };
}

/** Call right before dispatching the async op, with a fresh unique id for THIS dispatch. */
export function beginAsync(guard: AsyncGuard, id: string): void {
  guard.current = id;
}

/** Call when a result arrives — true only if it matches the currently active dispatch (or nothing is tracked). */
export function isActiveAsync(guard: AsyncGuard, incomingId: string | undefined): boolean {
  if (guard.current === null) return true; // untagged dispatch — accept unconditionally (documented opt-out)
  if (incomingId === undefined) return true; // caller didn't tag its result — can't compare, accept
  return incomingId === guard.current;
}
