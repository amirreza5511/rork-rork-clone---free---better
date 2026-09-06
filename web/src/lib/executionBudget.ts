/**
 * Shared execution budget (web) — same contract as the phone port
 * (expo/lib/executionBudget.ts). Root-cause fix for "credits burn without a
 * finished build": every model call for one user request is counted here,
 * repeated identical failures are detected, and the totals are always shown
 * to the user — never spent silently.
 */

export interface CallLogEntry {
  label: string;
  at: number;
}

export interface ExecutionBudget {
  maxCalls: number;
  calls: CallLogEntry[];
  seenFailureSignatures: string[];
  cancelled: boolean;
}

const CAPS: Record<"minimal" | "standard" | "big_build", number> = {
  minimal: 6,
  standard: 12,
  big_build: 22,
};

/** Sized once per user request; big builds already legitimately need more calls
 *  (team prework + build + prerelease repair + debug rounds) — this is a HARD
 *  ceiling on top of all the existing per-stage caps, so nothing can loop past
 *  it even if two independent stages each think they still have room. */
export function newBudget(kind: "minimal" | "standard" | "big_build"): ExecutionBudget {
  return { maxCalls: CAPS[kind], calls: [], seenFailureSignatures: [], cancelled: false };
}

export class BudgetExceededError extends Error {
  constructor(public budget: ExecutionBudget, reason: string) {
    super(reason);
    this.name = "BudgetExceededError";
  }
}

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

export function failureSignature(text: string): string {
  return text
    .toLowerCase()
    .replace(/\d+/g, "#")
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

export function isRepeatFailure(budget: ExecutionBudget, text: string): boolean {
  const sig = failureSignature(text);
  if (budget.seenFailureSignatures.includes(sig)) return true;
  budget.seenFailureSignatures.push(sig);
  return false;
}

export function formatBudgetSummary(budget: ExecutionBudget): string {
  const byLabel = new Map<string, number>();
  for (const c of budget.calls) byLabel.set(c.label, (byLabel.get(c.label) ?? 0) + 1);
  const parts = [...byLabel.entries()].map(([label, n]) => `${label}${n > 1 ? ` x${n}` : ""}`);
  return `${budget.calls.length}/${budget.maxCalls} model call(s) this request: ${parts.join(", ") || "none"}`;
}
