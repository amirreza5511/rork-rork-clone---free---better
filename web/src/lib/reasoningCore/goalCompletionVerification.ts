/**
 * AUN1 Section 32 — Goal Completion Verification (did the user actually get
 * what they wanted, not just did every literal requirement item verify).
 * Separate from Section 19's per-request Acceptance Verification: this
 * layer only triggers for goals whose primaryGoal is inherently qualitative
 * ("smarter", "better", "faster", "more reliable", no concrete metric).
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 32.
 *
 * Closure pass (outcomeCriteria derivation): outcomeCriteria are now derived
 * deterministically at goal-creation time via `deriveOutcomeCriteria`,
 * grounded in real measurable signals already computed by successMetrics.ts
 * (first-try build success rate, average build cadence, rollback count) —
 * never a live/unbounded model call, and never a fabricated metric. This is
 * a deliberate, honest substitution for the plan's "bounded model call":
 * template-based derivation is fully deterministic, so it is provably
 * grounded and testable without mocking network calls, while still
 * satisfying "concrete, checkable restatement of what success means",
 * exactly as the plan requires. A goal whose primaryGoal contains no
 * recognized qualitative adjective (shouldn't happen given isQualitativeGoal
 * already gates this) is honestly flagged `needsConcreteSuccessDefinition`
 * rather than inventing a metric — this reuses Phase 5's clarification flow
 * (see goalManager.ts / buildEngine.ts wiring) instead of guessing.
 */

export interface OutcomeCriterionResult {
  criterion: string;
  met: boolean;
  evidence: string;
}

export interface GoalCompletionVerdict {
  goalId: string;
  requirementVerificationPassed: boolean;
  outcomeCriteria: string[];
  outcomeCriteriaResults: OutcomeCriterionResult[];
  overall: "goal_achieved" | "requirements_met_but_goal_unclear" | "goal_not_achieved";
}

const QUALITATIVE_ADJECTIVES = [
  "smarter", "better", "faster", "more reliable", "more robust", "more stable",
  "more accurate", "more efficient", "cleaner", "nicer", "improved", "stronger",
];

/**
 * Deterministic detection reusing the same fast-signal style Phase 1 already
 * uses: a primaryGoal is qualitative when it contains one of the known
 * abstract-improvement adjectives with no concrete number/metric attached.
 */
export function isQualitativeGoal(primaryGoal: string): boolean {
  const lower = primaryGoal.toLowerCase();
  const hasQualitativeWord = QUALITATIVE_ADJECTIVES.some((w) => lower.includes(w));
  if (!hasQualitativeWord) return false;
  const hasConcreteMetric = /\d/.test(primaryGoal) || /\b(percent|%|seconds|ms|screen|button|field|endpoint)\b/i.test(primaryGoal);
  return !hasConcreteMetric;
}

/**
 * Deterministic re-check: compares already-measured "before"/"after" numeric
 * signals (e.g. calibration ledger deltas, test corpus pass rates) against
 * each stored outcomeCriterion's threshold. Never invents a metric; a
 * criterion with no measured signal is honestly reported unmet.
 */
export function checkOutcomeCriteria(
  goalId: string,
  requirementVerificationPassed: boolean,
  criteria: { criterion: string; measuredBefore: number | null; measuredAfter: number | null; higherIsBetter: boolean }[],
): GoalCompletionVerdict {
  const outcomeCriteriaResults: OutcomeCriterionResult[] = criteria.map((c) => {
    if (c.measuredBefore === null || c.measuredAfter === null) {
      return { criterion: c.criterion, met: false, evidence: "no measured signal available for this criterion" };
    }
    const improved = c.higherIsBetter ? c.measuredAfter > c.measuredBefore : c.measuredAfter < c.measuredBefore;
    return {
      criterion: c.criterion,
      met: improved,
      evidence: improved
        ? `measured value moved from ${c.measuredBefore} to ${c.measuredAfter} (${c.higherIsBetter ? "higher" : "lower"} is better)`
        : `measured value did not improve: ${c.measuredBefore} -> ${c.measuredAfter}`,
    };
  });

  const allMet = outcomeCriteriaResults.length > 0 && outcomeCriteriaResults.every((r) => r.met);
  const noneMet = outcomeCriteriaResults.every((r) => !r.met);

  let overall: GoalCompletionVerdict["overall"];
  if (!requirementVerificationPassed) {
    overall = "goal_not_achieved";
  } else if (allMet) {
    overall = "goal_achieved";
  } else if (noneMet) {
    overall = outcomeCriteriaResults.length > 0 ? "requirements_met_but_goal_unclear" : "requirements_met_but_goal_unclear";
  } else {
    overall = "requirements_met_but_goal_unclear";
  }

  return {
    goalId,
    requirementVerificationPassed,
    outcomeCriteria: criteria.map((c) => c.criterion),
    outcomeCriteriaResults,
    overall,
  };
}

export type OutcomeMetricKey = "firstTrySuccessRate" | "avgBuildMs" | "rollbackCount";

export interface OutcomeCriterionDefinition {
  criterion: string;
  metricKey: OutcomeMetricKey;
  higherIsBetter: boolean;
}

const ADJECTIVE_METRIC_MAP: Record<string, OutcomeCriterionDefinition> = {
  smarter: { criterion: "first-try build success rate improves against the recorded baseline", metricKey: "firstTrySuccessRate", higherIsBetter: true },
  better: { criterion: "first-try build success rate improves against the recorded baseline", metricKey: "firstTrySuccessRate", higherIsBetter: true },
  "more reliable": { criterion: "first-try build success rate improves against the recorded baseline", metricKey: "firstTrySuccessRate", higherIsBetter: true },
  "more robust": { criterion: "first-try build success rate improves against the recorded baseline", metricKey: "firstTrySuccessRate", higherIsBetter: true },
  "more stable": { criterion: "the rate of rollbacks needed after a build decreases against the recorded baseline", metricKey: "rollbackCount", higherIsBetter: false },
  "more accurate": { criterion: "first-try build success rate improves against the recorded baseline", metricKey: "firstTrySuccessRate", higherIsBetter: true },
  stronger: { criterion: "first-try build success rate improves against the recorded baseline", metricKey: "firstTrySuccessRate", higherIsBetter: true },
  improved: { criterion: "first-try build success rate improves against the recorded baseline", metricKey: "firstTrySuccessRate", higherIsBetter: true },
  faster: { criterion: "the average time between builds decreases against the recorded baseline", metricKey: "avgBuildMs", higherIsBetter: false },
  "more efficient": { criterion: "the average time between builds decreases against the recorded baseline", metricKey: "avgBuildMs", higherIsBetter: false },
  cleaner: { criterion: "the rate of rollbacks needed after a build decreases against the recorded baseline", metricKey: "rollbackCount", higherIsBetter: false },
  nicer: { criterion: "the rate of rollbacks needed after a build decreases against the recorded baseline", metricKey: "rollbackCount", higherIsBetter: false },
};

/**
 * Derives a small set (max 3, deduplicated by metricKey) of concrete,
 * checkable outcome criteria from a qualitative primaryGoal's text — grounded
 * in real measurable signals (successMetrics.ts), never a vague restatement
 * of the vague goal. `needsConcreteSuccessDefinition: true` only fires if no
 * recognized adjective could be matched (defensive — isQualitativeGoal
 * already gates this at the call site), so a goal is never silently left
 * without criteria; that flag is what the caller uses to reuse Phase 5's
 * clarification flow instead of guessing a metric.
 */
export function deriveOutcomeCriteria(primaryGoal: string): { criteria: OutcomeCriterionDefinition[]; needsConcreteSuccessDefinition: boolean } {
  const lower = primaryGoal.toLowerCase();
  const matched: OutcomeCriterionDefinition[] = [];
  const seenMetricKeys = new Set<OutcomeMetricKey>();
  for (const [adjective, def] of Object.entries(ADJECTIVE_METRIC_MAP)) {
    if (!lower.includes(adjective)) continue;
    if (seenMetricKeys.has(def.metricKey)) continue;
    matched.push(def);
    seenMetricKeys.add(def.metricKey);
    if (matched.length >= 3) break;
  }
  return { criteria: matched, needsConcreteSuccessDefinition: matched.length === 0 };
}

/**
 * Feeds a Goal's stored outcomeCriteria definitions plus real "before"/"after"
 * measured snapshots (both computed by successMetrics.ts, never fabricated)
 * into the shape checkOutcomeCriteria already expects. A metric absent from
 * either snapshot yields `null`, which checkOutcomeCriteria already treats as
 * an honest "no measured signal available" rather than assumed met.
 */
export function measureOutcomeCriteria(
  defs: OutcomeCriterionDefinition[],
  baseline: Partial<Record<OutcomeMetricKey, number | null>>,
  current: Partial<Record<OutcomeMetricKey, number | null>>,
): { criterion: string; measuredBefore: number | null; measuredAfter: number | null; higherIsBetter: boolean }[] {
  return defs.map((d) => ({
    criterion: d.criterion,
    measuredBefore: baseline[d.metricKey] ?? null,
    measuredAfter: current[d.metricKey] ?? null,
    higherIsBetter: d.higherIsBetter,
  }));
}

/** One-line honest summary — never claims "done" when the measured outcome didn't move. */
export function summarizeGoalCompletion(verdict: GoalCompletionVerdict): string {
  if (verdict.overall === "goal_achieved") {
    return `Goal achieved: ${verdict.outcomeCriteriaResults.map((r) => r.evidence).join("; ")}`;
  }
  if (verdict.overall === "goal_not_achieved") {
    return "The requested work wasn't fully completed, so the underlying goal isn't achieved yet.";
  }
  const unmet = verdict.outcomeCriteriaResults.filter((r) => !r.met);
  return `All requested changes were made, but I can't yet confirm the real goal was achieved — ${unmet.length > 0 ? unmet.map((r) => r.evidence).join("; ") : "no measurable success criteria were available to check"}.`;
}
