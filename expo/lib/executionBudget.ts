/**
 * Shared execution budget — the root-cause fix for "credits burn without a
 * finished build." Every model call this build makes (generation, tool
 * rounds, agent-team generations, repair rounds) must go through ONE counter
 * per user request. When the hard cap is hit, or the same failure repeats
 * unchanged, the build stops with an honest message — it never keeps
 * spending silently.
 */

export interface CallLogEntry {
  /** e.g. "generate", "tool:search_project", "agent:frontend", "repair" */
  label: string;
  at: number;
}

export interface ExecutionBudget {
  /** Hard cap on total model calls for one user request (generation + tools + agents + repair). */
  maxCalls: number;
  /** Hard cap on repair/self-debug rounds specifically. */
  maxRepairRounds: number;
  calls: CallLogEntry[];
  repairRounds: number;
  /** Signatures of failures already seen this request — used to stop on an unchanged repeat. */
  seenFailureSignatures: string[];
  cancelled: boolean;
}

/** Minimal build mode (default): small edits/questions get a tiny budget — no agents, no research, one repair max. */
export function newBudget(kind: "minimal" | "standard" | "big_build"): ExecutionBudget {
  const caps: Record<typeof kind, { maxCalls: number; maxRepairRounds: number }> = {
    minimal: { maxCalls: 4, maxRepairRounds: 1 },
    standard: { maxCalls: 8, maxRepairRounds: 1 },
    big_build: { maxCalls: 14, maxRepairRounds: 1 },
  } as const;
  const c = caps[kind];
  return { ...c, calls: [], repairRounds: 0, seenFailureSignatures: [], cancelled: false };
}

export class BudgetExceededError extends Error {
  constructor(public budget: ExecutionBudget, reason: string) {
    super(reason);
    this.name = "BudgetExceededError";
  }
}

/** Records one paid model call. Throws BudgetExceededError the instant the cap would be crossed — never silently over-spends. */
export function recordCall(budget: ExecutionBudget, label: string): void {
  if (budget.cancelled) throw new BudgetExceededError(budget, "cancelled by user — no further calls made");
  if (budget.calls.length >= budget.maxCalls) {
    throw new BudgetExceededError(
      budget,
      `hard stop — ${budget.maxCalls} model call budget for this request reached (${budget.calls.map((c) => c.label).join(", ")}). Stopping honestly instead of continuing to spend credits.`,
    );
  }
  budget.calls.push({ label, at: Date.now() });
}

/** Normalizes an error/failure message so repeated-but-cosmetically-different failures are still detected. */
export function failureSignature(text: string): string {
  return text
    .toLowerCase()
    .replace(/\d+/g, "#")
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

/** True when this exact failure was already seen this request — the caller must stop, not retry the same broken thing again. */
export function isRepeatFailure(budget: ExecutionBudget, text: string): boolean {
  const sig = failureSignature(text);
  if (budget.seenFailureSignatures.includes(sig)) return true;
  budget.seenFailureSignatures.push(sig);
  return false;
}

/** Human-readable cost/activity summary — shown to the user, never hidden. */
export function formatBudgetSummary(budget: ExecutionBudget): string {
  const byLabel = new Map<string, number>();
  for (const c of budget.calls) byLabel.set(c.label, (byLabel.get(c.label) ?? 0) + 1);
  const parts = [...byLabel.entries()].map(([label, n]) => `${label}${n > 1 ? ` x${n}` : ""}`);
  return `${budget.calls.length} model call(s) this request: ${parts.join(", ") || "none"}`;
}
