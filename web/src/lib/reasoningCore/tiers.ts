/**
 * AUN1 — shared complexity tier selection (Phase 6, used by Phases 1/3/4), web mirror.
 * Deterministic, 0 model calls. Also carries Section 29's resource budget
 * fields per tier so gating logic has one source of truth.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 4 Phase 6 and section 29.
 */
import type { AffectedPlatform } from "./types";

export type ComplexityTier = "trivial" | "small_patch" | "medium" | "large_critical";

export interface TierBudget {
  tokenBudget: number;
  timeBudgetMs: number;
  contextItemBudget: number;
  fileBudget: number;
  toolCallBudget: number;
  /** Whether Phase 3's full 2-pass sufficiency loop runs, vs a single lightweight pass. */
  fullSufficiencyLoop: boolean;
  /** Whether Phase 4's critic runs at all for this tier. */
  criticEnabled: boolean;
  /** Whether critic gets a revision cycle (2 reviews) vs single-pass only. */
  criticRevisionAllowed: boolean;
}

export const TIER_BUDGETS: Record<ComplexityTier, TierBudget> = {
  trivial: { tokenBudget: 500, timeBudgetMs: 3000, contextItemBudget: 3, fileBudget: 2, toolCallBudget: 1, fullSufficiencyLoop: false, criticEnabled: false, criticRevisionAllowed: false },
  small_patch: { tokenBudget: 4000, timeBudgetMs: 20000, contextItemBudget: 15, fileBudget: 8, toolCallBudget: 10, fullSufficiencyLoop: false, criticEnabled: false, criticRevisionAllowed: false },
  medium: { tokenBudget: 20000, timeBudgetMs: 90000, contextItemBudget: 40, fileBudget: 25, toolCallBudget: 40, fullSufficiencyLoop: true, criticEnabled: true, criticRevisionAllowed: false },
  large_critical: { tokenBudget: 80000, timeBudgetMs: 300000, contextItemBudget: 120, fileBudget: 60, toolCallBudget: 150, fullSufficiencyLoop: true, criticEnabled: true, criticRevisionAllowed: true },
};

export interface TierSelectionInput {
  requestedDeliverablesCount: number;
  affectedPlatforms: AffectedPlatform[];
  likelyProjectAreasCount: number;
  /** From requestPlanner.ts's existing size/risk classification, reused not reinvented. */
  existingSizeLabel: "trivial" | "small" | "medium" | "large" | "unknown";
  existingRiskLabel: "low" | "medium" | "high" | "unknown";
}

/**
 * Deterministic tier selection built from existing requestPlanner.ts size/risk
 * signals plus Phase 1's deliverable/platform counts — no new size logic
 * invented, only combined and made explicit.
 */
export function selectTier(input: TierSelectionInput): ComplexityTier {
  const { requestedDeliverablesCount, affectedPlatforms, likelyProjectAreasCount, existingSizeLabel, existingRiskLabel } = input;

  if (existingSizeLabel === "trivial" && requestedDeliverablesCount <= 1 && likelyProjectAreasCount <= 1) {
    return "trivial";
  }

  const spansBoth = affectedPlatforms.includes("both");
  const highRisk = existingRiskLabel === "high";

  if (existingSizeLabel === "large" || (spansBoth && likelyProjectAreasCount >= 4) || highRisk) {
    return "large_critical";
  }

  if (existingSizeLabel === "medium" || likelyProjectAreasCount >= 2 || requestedDeliverablesCount >= 3) {
    return "medium";
  }

  return "small_patch";
}

export function budgetFor(tier: ComplexityTier): TierBudget {
  return TIER_BUDGETS[tier];
}

/**
 * Section 6 safety check: if actual execution touched more files/areas than
 * the selected tier's expected bound, the tier is retroactively escalated
 * for calibration purposes only — logged as tier_escalated by the caller,
 * never used to redo already-completed work.
 */
export function escalateIfUnderestimated(tier: ComplexityTier, actualFilesTouched: number): ComplexityTier {
  const budget = TIER_BUDGETS[tier];
  if (actualFilesTouched <= budget.fileBudget) return tier;
  const order: ComplexityTier[] = ["trivial", "small_patch", "medium", "large_critical"];
  const idx = order.indexOf(tier);
  for (let i = idx + 1; i < order.length; i++) {
    if (actualFilesTouched <= TIER_BUDGETS[order[i]].fileBudget) return order[i];
  }
  return "large_critical";
}
