/**
 * AUN1 Section 29 — Resource Manager (multi-dimensional budget, not cost-only).
 * Extends the per-tier token/call ceiling (tiers.ts) with the remaining
 * resource dimensions: time, context size, file count, and tool-call count,
 * checked explicitly before committing to expensive actions.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 29.
 */
import type { TierBudget } from "./tiers";

export interface ResourceUsage {
  tokensUsed: number;
  elapsedMs: number;
  contextItemsLoaded: number;
  filesTouched: number;
  toolCallsMade: number;
}

export type ResourceDimension = keyof TierBudget;

export type ResourceAction = "proceed" | "trim_context" | "reduce_scope_via_strategy" | "ask_user_to_confirm_large_operation";

export interface ResourceDecision {
  withinBudget: boolean;
  overBudgetDimensions: ResourceDimension[];
  action: ResourceAction;
}

const DIMENSION_TO_USAGE: Record<ResourceDimension, keyof ResourceUsage | null> = {
  tokenBudget: "tokensUsed",
  timeBudgetMs: "elapsedMs",
  contextItemBudget: "contextItemsLoaded",
  fileBudget: "filesTouched",
  toolCallBudget: "toolCallsMade",
  fullSufficiencyLoop: null,
  criticEnabled: null,
  criticRevisionAllowed: null,
};

/**
 * Explicit multi-dimensional budget check. `isLargeCriticalTier` distinguishes
 * the honest "ask the user" fallback (only offered at the tier where an
 * oversized operation is plausible and worth confirming) from lower tiers,
 * where trimming/splitting alone is always the answer.
 */
export function checkResourceBudget(usage: ResourceUsage, budget: TierBudget, isLargeCriticalTier: boolean): ResourceDecision {
  const overBudgetDimensions: ResourceDimension[] = [];
  for (const key of Object.keys(DIMENSION_TO_USAGE) as ResourceDimension[]) {
    const usageKey = DIMENSION_TO_USAGE[key];
    if (!usageKey) continue;
    const budgetValue = budget[key];
    if (typeof budgetValue !== "number") continue;
    if (usage[usageKey] > budgetValue) overBudgetDimensions.push(key);
  }

  if (overBudgetDimensions.length === 0) {
    return { withinBudget: true, overBudgetDimensions: [], action: "proceed" };
  }

  const contextOverrun = overBudgetDimensions.includes("contextItemBudget") || overBudgetDimensions.includes("fileBudget");
  if (contextOverrun && !isLargeCriticalTier) {
    return { withinBudget: false, overBudgetDimensions, action: "trim_context" };
  }
  if (contextOverrun && isLargeCriticalTier) {
    // Trimming alone may not be enough at this tier — but a genuinely oversized
    // large_critical operation is surfaced to the user, never silently truncated.
    return { withinBudget: false, overBudgetDimensions, action: "ask_user_to_confirm_large_operation" };
  }
  // toolCallBudget/tokenBudget/timeBudgetMs overrun without a context-size cause:
  // the real fix is scope reduction (Section 26's Strategy Layer), not trimming files.
  return { withinBudget: false, overBudgetDimensions, action: "reduce_scope_via_strategy" };
}

export function emptyUsage(): ResourceUsage {
  return { tokensUsed: 0, elapsedMs: 0, contextItemsLoaded: 0, filesTouched: 0, toolCallsMade: 0 };
}

export function recordUsage(usage: ResourceUsage, delta: Partial<ResourceUsage>): ResourceUsage {
  return {
    tokensUsed: usage.tokensUsed + (delta.tokensUsed ?? 0),
    elapsedMs: usage.elapsedMs + (delta.elapsedMs ?? 0),
    contextItemsLoaded: usage.contextItemsLoaded + (delta.contextItemsLoaded ?? 0),
    filesTouched: usage.filesTouched + (delta.filesTouched ?? 0),
    toolCallsMade: usage.toolCallsMade + (delta.toolCallsMade ?? 0),
  };
}

/** Compact-view note, only rendered when trim/split/ask fires — never shown when silently within budget. */
export function summarizeResourceDecision(decision: ResourceDecision, budget: TierBudget): string | null {
  if (decision.action === "proceed") return null;
  if (decision.action === "trim_context") {
    return `Limited context to the most relevant ${budget.contextItemBudget} item(s) instead of loading everything, to stay efficient.`;
  }
  if (decision.action === "ask_user_to_confirm_large_operation") {
    return `This operation would exceed the normal budget (${decision.overBudgetDimensions.join(", ")}) — confirm before proceeding with the larger scope.`;
  }
  return `Reducing scope (${decision.overBudgetDimensions.join(", ")} over budget) rather than proceeding at full size.`;
}

/**
 * AUN1 Section 29 follow-up (continuous mid-run enforcement) - a single
 * human-readable name for whichever real-time dimension tripped the stop,
 * shared by the required stop message and the activity log below so the two
 * never drift out of sync.
 */
function primaryOverrunDimensionLabel(overBudgetDimensions: ResourceDimension[]): "time" | "tool-call" | "token" {
  if (overBudgetDimensions.includes("timeBudgetMs")) return "time";
  if (overBudgetDimensions.includes("toolCallBudget")) return "tool-call";
  return "token";
}

/**
 * Required exact user-facing stop message for a mid-run continuous-enforcement
 * stop (never used for the pre-execution-only context/file trim, which keeps
 * its existing summarizeResourceDecision() wording). Always states, honestly,
 * that no files were changed, the preview was not reloaded, and input is
 * unlocked - true only because the caller discards any staged files instead
 * of committing them (see buildEngine.ts's atomic-commit handling around the
 * mid-run break).
 */
export function formatBudgetStopMessage(overBudgetDimensions: ResourceDimension[]): string {
  return `Execution stopped because the ${primaryOverrunDimensionLabel(overBudgetDimensions)} budget was exceeded. No files were changed. Preview was not reloaded. Input is unlocked.`;
}

/**
 * Required activity-log entries for a mid-run budget stop, in order. Every
 * caller that stops execution on a continuous budget check emits these (via
 * its own emit()/onEvent() mechanism) so the user can see, step by step, that
 * the stop was safe: the budget was actually checked, it was actually
 * exceeded, any staged output was discarded (never partially committed),
 * input was unlocked, and the preview was left untouched.
 */
export function budgetStopActivityLog(overBudgetDimensions: ResourceDimension[]): string[] {
  const dim = primaryOverrunDimensionLabel(overBudgetDimensions);
  return [
    `budget checked - ${overBudgetDimensions.join(", ")}`,
    `budget exceeded - ${dim} budget over limit, stopping execution`,
    "staged files discarded - nothing produced this round was committed",
    "input unlocked - you can send another message now",
    "preview unchanged - no reload, previous files are untouched",
  ];
}
