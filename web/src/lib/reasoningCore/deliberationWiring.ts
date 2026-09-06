/**
 * AUN2 — production wiring for the deliberation engine.
 *
 * This module is the ONLY bridge between the real production pipeline and the
 * deliberation engine, and it exists so that BOTH platforms wire the engine
 * identically (this file is byte-identical on web and expo).
 *
 * Its job is the demotion contract from the plan, made mechanical:
 *   - existing deterministic modules are read ONLY to produce
 *     `DeliberationEvidence` (facts), `DeliberationVeto` (blocking-only safety),
 *     budgets, and the honest `deterministicFallback`;
 *   - the DECISION itself always comes back from `deliberate()`.
 *
 * Every helper here returns the engine's decision, never a rule ladder's, and
 * every one of them persists its full trace into the canonical BuildSession.
 */

import {
  deliberate,
  DEFAULT_DELIBERATION_BUDGET,
  FAST_DELIBERATION_BUDGET,
  createTurnLedger,
  turnLedgerExhausted,
  TURN_MAX_MODEL_CALLS,
  TURN_MAX_MS,
  type TurnDeliberationLedger,
  buildInvalidatedDirections,
  type DeliberationBudget,
  type DeliberationCandidate,
  type DeliberationDecision,
  type DeliberationDeps,
  type DeliberationDomain,
  type DeliberationEvidence,
  type DeliberationTrace,
  type DeliberationVeto,
} from "./deliberation";
import { recordDeliberation, type DeliberationRecord } from "@/lib/buildSession";
import type { UnderstandingResult } from "./types";

/** Projects a full trace onto the durable BuildSession record (requirement 6). */
export function traceToRecord(trace: DeliberationTrace, requestText: string): Omit<DeliberationRecord, "decidedAt"> {
  return {
    domain: trace.domain,
    requestText,
    evidence: trace.evidence.map((e) => ({ kind: e.kind, source: e.source, detail: e.detail })),
    candidates: trace.candidates.map((c) => ({
      id: c.id,
      approach: c.approach,
      assumptions: c.assumptions,
      sacrifices: c.sacrifices,
      fromFirstPrinciples: c.fromFirstPrinciples,
    })),
    critiques: trace.critiques.map((c) => ({
      candidateId: c.candidateId,
      dimension: c.dimension,
      severity: c.severity,
      argument: c.argument,
    })),
    rejected: trace.rejected.map((r) => ({ candidateId: r.candidateId, approach: r.approach, reason: r.reason, vetoed: r.vetoed })),
    winningCandidateId: trace.winner?.id ?? null,
    winningApproach: trace.winner?.approach ?? null,
    winningReason: trace.winningReason,
    confidence: trace.confidence,
    source: trace.source,
    budget: {
      modelCalls: trace.budget.modelCalls,
      approxTokens: trace.budget.approxTokens,
      elapsedMs: trace.budget.elapsedMs,
      rounds: trace.budget.rounds,
      stoppedBy: trace.budget.stoppedBy,
    },
    invalidatedDirections: trace.invalidatedDirections,
    unresolvedAmbiguity: trace.unresolvedAmbiguity,
    // Honest: a real verification has not run at decision time.
    verificationOutcome: "unverified",
  };
}

/** Evidence helper — keeps `source` truthful (the real module the fact came from). */
export function evidence(kind: string, source: string, detail: string): DeliberationEvidence {
  return { kind, source, detail };
}

/**
 * The standing safety vetoes, built from the SAME deterministic modules that
 * always enforced them. They can only block — see `DeliberationVeto`.
 */
export function standardVetoes(input: {
  understanding: UnderstandingResult | null;
  boundaryFlags: string[];
  fileBudget: number | null;
  invalidatedDirections: string[];
}): DeliberationVeto[] {
  const vetoes: DeliberationVeto[] = [];

  // Prohibited changes the user explicitly forbade ("don't touch the database").
  const prohibited = input.understanding?.prohibitedChanges ?? [];
  if (prohibited.length > 0) {
    vetoes.push({
      name: "prohibited_changes",
      check: (c: DeliberationCandidate) => {
        const text = `${c.approach} ${c.reasoning}`.toLowerCase();
        for (const p of prohibited) {
          // Match on the concrete nouns the user protected, not the whole sentence.
          const nouns = p
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length > 4 && !["dont", "don", "not", "touch", "change", "without", "except"].includes(w));
          const hit = nouns.find((n) => text.includes(n));
          if (hit && /\b(rewrite|replace|drop|delete|migrate|remove|restructure)\b/.test(text)) {
            return { blocked: true, reason: `the approach would modify "${hit}", which the user explicitly prohibited ("${p}")` };
          }
        }
        return null;
      },
    });
  }

  // Architecture/file-ownership boundaries from architectureModel.detectBoundaryFlags.
  if (input.boundaryFlags.length > 0) {
    vetoes.push({
      name: "architecture_boundary",
      check: () => ({ blocked: true, reason: input.boundaryFlags.join(" ") }),
    });
  }

  // A globally rejected direction can never be revived, even if the model likes it.
  if (input.invalidatedDirections.length > 0) {
    vetoes.push({
      name: "globally_rejected_direction",
      check: (c: DeliberationCandidate) => {
        const approach = c.approach.toLowerCase();
        for (const d of input.invalidatedDirections) {
          const core = d
            .toLowerCase()
            .replace(/^previous (interpretation of the goal|architecture|design direction):\s*/, "")
            .trim();
          if (core.length >= 12 && approach.includes(core)) {
            return { blocked: true, reason: `this restates a direction the user globally rejected ("${core.slice(0, 80)}")` };
          }
        }
        return null;
      },
    });
  }

  return vetoes;
}

export interface DeliberationCallContext {
  projectId: string;
  requestText: string;
  deps: DeliberationDeps;
  /** Set when the user has globally rejected the previous direction (requirement 5). */
  invalidatedDirections?: string[];
  vetoes?: DeliberationVeto[];
  budget?: DeliberationBudget;
  /**
   * The ONE shared ceiling for this whole turn. Every domain spends from it, so
   * eleven decisions can never serialize eleven separate budgets and leave the
   * user staring at a silent screen.
   */
  turnLedger?: TurnDeliberationLedger;
  /**
   * Hard ceiling for a SINGLE model call. The transport's own stall timeout is
   * 90s, which is far longer than a turn can afford, so each deliberation call
   * is time-boxed independently and treated as "model unavailable" if it hangs.
   */
  perCallTimeoutMs?: number;
}

/** Default per-call ceiling: slow enough for a real answer, fast enough to stay interactive. */
export const DELIBERATION_CALL_TIMEOUT_MS = 12000;

/**
 * Wraps a model transport so a hung provider degrades honestly instead of
 * freezing the turn. A rejection here is caught by the engine and recorded as
 * `model_unavailable`, which routes to the deterministic fallback.
 */
function withCallTimeout(complete: DeliberationDeps["complete"], timeoutMs: number): DeliberationDeps["complete"] {
  return (prompt: string) =>
    new Promise<string>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`deliberation model call exceeded ${timeoutMs}ms`));
      }, timeoutMs);
      complete(prompt).then(
        (value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(value);
        },
        (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err instanceof Error ? err : new Error(String(err)));
        },
      );
    });
}

/**
 * Runs one deliberated decision and persists it. This is the function every
 * production call site uses — so "did this decision go through the engine?" is
 * answerable by grep, which is what the bypass audit relies on.
 */
export async function decideByDeliberation(
  domain: DeliberationDomain,
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
  deterministicFallback: { chosen: string; mappedOption: string | null; reason: string },
  candidateCount?: number,
): Promise<DeliberationDecision> {
  const timeoutMs = ctx.perCallTimeoutMs ?? DELIBERATION_CALL_TIMEOUT_MS;
  const decision = await deliberate(
    {
      domain,
      requestText: ctx.requestText,
      evidence: evidenceList,
      invalidatedDirections: ctx.invalidatedDirections ?? [],
      vetoes: ctx.vetoes ?? [],
      deterministicFallback,
      budget: ctx.budget,
      turnLedger: ctx.turnLedger,
      candidateCount,
    },
    { ...ctx.deps, complete: withCallTimeout(ctx.deps.complete, timeoutMs) },
  );

  try {
    await recordDeliberation(ctx.projectId, traceToRecord(decision.trace, ctx.requestText));
  } catch {
    // Persistence is best-effort: a storage failure must never abort a real turn.
  }

  return decision;
}

/** Domain-specific wrappers. Each one is a real decision point that used to be a rule ladder. */

export async function deliberateIntent(
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
  deterministicGoal: string,
): Promise<DeliberationDecision> {
  return decideByDeliberation("intent_interpretation", ctx, evidenceList, {
    chosen: deterministicGoal,
    mappedOption: null,
    reason: "deterministic extraction echoed the user's own sentence as the goal",
  });
}

export async function deliberateUnstatedRequirements(
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
): Promise<DeliberationDecision> {
  return decideByDeliberation("unstated_requirement_inference", ctx, evidenceList, {
    chosen: "no unstated requirements inferred",
    mappedOption: null,
    reason: "the deterministic path never inferred unstated requirements at all",
  });
}

export async function deliberateQuestionNecessity(
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
  deterministicWouldAsk: boolean,
  deterministicQuestion: string | null,
): Promise<DeliberationDecision> {
  return decideByDeliberation("question_necessity", ctx, evidenceList, {
    chosen: deterministicWouldAsk ? `ask the user: ${deterministicQuestion ?? "(unspecified)"}` : "proceed without asking",
    mappedOption: deterministicWouldAsk ? "ask" : "proceed",
    reason: deterministicWouldAsk
      ? "a regex matched an ambiguity/credential pattern in the request text"
      : "no ambiguity/credential regex matched",
  });
}

export async function deliberateExecutionStrategy(
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
  deterministicChoice: string,
  deterministicReason: string,
): Promise<DeliberationDecision> {
  return decideByDeliberation("execution_strategy", ctx, evidenceList, {
    chosen: deterministicChoice,
    mappedOption: deterministicChoice,
    reason: deterministicReason,
  });
}

export async function deliberateArchitecture(
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
  deterministicSummary: string,
): Promise<DeliberationDecision> {
  return decideByDeliberation(
    "architecture_selection",
    ctx,
    evidenceList,
    { chosen: deterministicSummary, mappedOption: null, reason: "structural defaults derived from the existing file layout" },
    3,
  );
}

export async function deliberateDesignDirection(
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
  deterministicDirection: string,
): Promise<DeliberationDecision> {
  return decideByDeliberation(
    "design_direction",
    ctx,
    evidenceList,
    {
      chosen: deterministicDirection,
      mappedOption: null,
      reason: "a business-type regex selected one hardcoded design-direction sentence",
    },
    3,
  );
}

export async function deliberatePlanning(
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
  deterministicPlan: string,
): Promise<DeliberationDecision> {
  return decideByDeliberation("planning", ctx, evidenceList, {
    chosen: deterministicPlan,
    mappedOption: null,
    reason: "tier/file-count arithmetic produced the plan shape",
  });
}

export async function deliberateRejectionHandling(
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
): Promise<DeliberationDecision> {
  return decideByDeliberation(
    "rejection_handling",
    ctx,
    evidenceList,
    {
      chosen: "full redesign of the rejected direction",
      mappedOption: "redesign",
      reason: "a rejection keyword matched, so the deterministic path flipped to redesign",
    },
    3,
  );
}

export async function deliberateAgentSelection(
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
  deterministicRole: string,
): Promise<DeliberationDecision> {
  return decideByDeliberation(
    "agent_selection",
    { ...ctx, budget: ctx.budget ?? FAST_DELIBERATION_BUDGET },
    evidenceList,
    { chosen: deterministicRole, mappedOption: deterministicRole, reason: "static role table lookup" },
  );
}

export async function deliberateToolSelection(
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
  deterministicTool: string,
): Promise<DeliberationDecision> {
  return decideByDeliberation(
    "tool_selection",
    { ...ctx, budget: ctx.budget ?? FAST_DELIBERATION_BUDGET },
    evidenceList,
    { chosen: deterministicTool, mappedOption: deterministicTool, reason: "keyword-triggered tool table lookup" },
  );
}

export async function deliberateResponsePlan(
  ctx: DeliberationCallContext,
  evidenceList: DeliberationEvidence[],
  deterministicShape: string,
): Promise<DeliberationDecision> {
  return decideByDeliberation(
    "response_planning",
    { ...ctx, budget: ctx.budget ?? FAST_DELIBERATION_BUDGET },
    evidenceList,
    { chosen: deterministicShape, mappedOption: null, reason: "fixed reply template for this outcome kind" },
  );
}

export {
  buildInvalidatedDirections,
  createTurnLedger,
  turnLedgerExhausted,
  DEFAULT_DELIBERATION_BUDGET,
  FAST_DELIBERATION_BUDGET,
  TURN_MAX_MODEL_CALLS,
  TURN_MAX_MS,
};
export type { TurnDeliberationLedger };
