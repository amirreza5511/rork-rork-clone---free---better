/**
 * AUN1 Section 29 — Resource Manager contract test.
 */
import { describe, test, expect } from "bun:test";
import { checkResourceBudget, emptyUsage, recordUsage, summarizeResourceDecision, formatBudgetStopMessage, budgetStopActivityLog } from "./resourceManager";
import { budgetFor } from "./tiers";

describe("Section 29 — Resource Manager", () => {
  test("usage within every dimension of a tier's budget -> proceed, no note", () => {
    const budget = budgetFor("small_patch");
    const usage = recordUsage(emptyUsage(), { tokensUsed: 100, elapsedMs: 500, contextItemsLoaded: 3, filesTouched: 2, toolCallsMade: 1 });
    const decision = checkResourceBudget(usage, budget, false);
    expect(decision.withinBudget).toBe(true);
    expect(decision.action).toBe("proceed");
    expect(summarizeResourceDecision(decision, budget)).toBeNull();
  });

  test("oversized context at a non-large_critical tier -> trim_context, capped at the tier's contextItemBudget", () => {
    const budget = budgetFor("small_patch");
    const usage = recordUsage(emptyUsage(), { contextItemsLoaded: 300 });
    const decision = checkResourceBudget(usage, budget, false);
    expect(decision.action).toBe("trim_context");
    expect(decision.overBudgetDimensions).toContain("contextItemBudget");
    expect(summarizeResourceDecision(decision, budget)).toContain(String(budget.contextItemBudget));
  });

  test("oversized context/file count at large_critical tier even after considering trimming -> ask_user_to_confirm_large_operation", () => {
    const budget = budgetFor("large_critical");
    const usage = recordUsage(emptyUsage(), { fileBudget: 0, filesTouched: 500 });
    const decision = checkResourceBudget(usage, budget, true);
    expect(decision.action).toBe("ask_user_to_confirm_large_operation");
  });

  test("toolCallBudget/tokenBudget overrun without a context-size cause -> reduce_scope_via_strategy", () => {
    const budget = budgetFor("medium");
    const usage = recordUsage(emptyUsage(), { toolCallsMade: budget.toolCallBudget + 20 });
    const decision = checkResourceBudget(usage, budget, false);
    expect(decision.action).toBe("reduce_scope_via_strategy");
  });

  test("a normal small fixture never triggers any budget action across all dimensions", () => {
    const budget = budgetFor("trivial");
    const usage = recordUsage(emptyUsage(), { tokensUsed: 10, elapsedMs: 100, contextItemsLoaded: 1, filesTouched: 1, toolCallsMade: 0 });
    const decision = checkResourceBudget(usage, budget, false);
    expect(decision.action).toBe("proceed");
  });

  test("recordUsage accumulates across multiple calls rather than overwriting", () => {
    let usage = emptyUsage();
    usage = recordUsage(usage, { tokensUsed: 100 });
    usage = recordUsage(usage, { tokensUsed: 50 });
    expect(usage.tokensUsed).toBe(150);
  });

  test("exactly at the budget boundary is still within budget (strictly greater-than triggers overage)", () => {
    const budget = budgetFor("small_patch");
    const usage = recordUsage(emptyUsage(), { filesTouched: budget.fileBudget });
    const decision = checkResourceBudget(usage, budget, false);
    expect(decision.withinBudget).toBe(true);
  });

  test("ask_user_to_confirm_large_operation summary always names the estimated overrun dimensions before proceeding", () => {
    const budget = budgetFor("large_critical");
    const usage = recordUsage(emptyUsage(), { contextItemsLoaded: budget.contextItemBudget + 50 });
    const decision = checkResourceBudget(usage, budget, true);
    const summary = summarizeResourceDecision(decision, budget);
    expect(summary).toContain("exceed");
  });

  // --- Section 29 required patch: continuous mid-run enforcement + atomic commit ---

  test("provider/tool loop exceeding elapsed time mid-run -> timeBudgetMs flagged over budget", () => {
    const budget = budgetFor("medium");
    // Simulate the loop's per-round recordUsage(elapsedMs: real clock delta) accumulating
    // past the tier's timeBudgetMs, exactly like buildEngine.ts's mid-run check does.
    let usage = emptyUsage();
    usage = recordUsage(usage, { elapsedMs: budget.timeBudgetMs + 5000, toolCallsMade: 1 });
    const decision = checkResourceBudget(usage, budget, false);
    expect(decision.withinBudget).toBe(false);
    expect(decision.overBudgetDimensions).toContain("timeBudgetMs");
  });

  test("tool-call count exceeding budget mid-run -> toolCallBudget flagged over budget", () => {
    const budget = budgetFor("small_patch");
    let usage = emptyUsage();
    for (let round = 0; round < budget.toolCallBudget + 3; round++) {
      usage = recordUsage(usage, { toolCallsMade: 1 });
    }
    const decision = checkResourceBudget(usage, budget, false);
    expect(decision.withinBudget).toBe(false);
    expect(decision.overBudgetDimensions).toContain("toolCallBudget");
  });

  test("budget stop message names the exact overrun dimension and states no files changed, no preview reload, input unlocked", () => {
    const timeMsg = formatBudgetStopMessage(["timeBudgetMs"]);
    expect(timeMsg).toBe("Execution stopped because the time budget was exceeded. No files were changed. Preview was not reloaded. Input is unlocked.");
    const toolMsg = formatBudgetStopMessage(["toolCallBudget"]);
    expect(toolMsg).toContain("tool-call budget was exceeded");
    expect(toolMsg).toContain("No files were changed");
    expect(toolMsg).toContain("Preview was not reloaded");
    expect(toolMsg).toContain("Input is unlocked");
  });

  test("budget stop activity log lists checked -> exceeded -> staged files discarded -> input unlocked -> preview unchanged, in that order", () => {
    const log = budgetStopActivityLog(["timeBudgetMs"]);
    expect(log).toHaveLength(5);
    expect(log[0]).toContain("budget checked");
    expect(log[1]).toContain("budget exceeded");
    expect(log[2]).toContain("staged files discarded");
    expect(log[3]).toContain("input unlocked");
    expect(log[4]).toContain("preview unchanged");
  });

  test("a within-budget usage produces no stop message/activity log need (proceed action, no dimensions to report)", () => {
    const budget = budgetFor("medium");
    const usage = recordUsage(emptyUsage(), { elapsedMs: 500, toolCallsMade: 1 });
    const decision = checkResourceBudget(usage, budget, false);
    expect(decision.action).toBe("proceed");
    expect(decision.overBudgetDimensions).toHaveLength(0);
  });
});
