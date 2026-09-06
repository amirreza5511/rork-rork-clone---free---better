/**
 * AUN2 Phase 4 (Autonomous Research Engine), Section 26 — Research Budget
 * Management.
 *
 * Reuse-not-rebuild: this does NOT create a second, separate spend counter.
 * It wraps the SAME `ExecutionBudget`/`recordCall` mechanism every other
 * call in a request already draws from (Phase 1's shared budget), adding
 * only a real, research-specific sub-cap (a request should not spend its
 * ENTIRE tool budget on research alone) — checked against the same
 * underlying calls array, not a second competing tally.
 */
import type { ExecutionBudget } from "@/lib/executionBudget";
import { recordCall, BudgetExceededError } from "@/lib/executionBudget";

const MAX_RESEARCH_CALLS_FRACTION = 0.5;

/**
 * Records a research call against the shared budget, honestly refusing once
 * research alone would exceed half of the request's total call budget —
 * leaving room for generation/other tools even on a research-heavy request.
 */
export function recordResearchCall(budget: ExecutionBudget, label: string): void {
  const researchCallsSoFar = budget.calls.filter((c) => c.label.startsWith("research:")).length;
  const researchCap = Math.max(1, Math.floor(budget.maxCalls * MAX_RESEARCH_CALLS_FRACTION));
  if (researchCallsSoFar >= researchCap) {
    throw new BudgetExceededError(budget, `research budget reached (${researchCallsSoFar}/${researchCap} of this request's ${budget.maxCalls}-call total) — stopping research honestly instead of crowding out the rest of the request`);
  }
  recordCall(budget, `research:${label}`);
}
