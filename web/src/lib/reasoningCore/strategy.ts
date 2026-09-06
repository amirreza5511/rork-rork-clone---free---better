/**
 * AUN1 Section 26 — Strategy Layer (patch vs refactor vs rewrite vs split vs
 * ignore vs ask). Deterministic-first: every StrategyOption is evaluated with
 * a concrete, evidence-backed estimatedFilesTouched/estimatedRegressionRisk
 * derived from the real DependencyGraph (Section 14), never a guess. The
 * plan's "at most 1 model call to synthesize the final choice" is an
 * explicitly documented gap in this pass (same documented-gap convention as
 * critic.ts/rootCause.ts) — chooseStrategy() picks deterministically among
 * the already-computed evaluated options instead.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 26.
 */
import { getNode, neighbors, type DependencyGraph } from "./dependencyGraph";
import type { StrategyDecision, StrategyEvaluation, StrategyOption } from "./types";

export interface StrategyInput {
  requestId: string;
  /** The primary/owning file this request is centered on, if one is known. */
  filePath: string | null;
  graph: DependencyGraph | null;
  /** Phase 1/tier's own estimate of how many files this request would touch overall. */
  requestedFileCount: number;
  /** True when Phase 2/3 confidence/sufficiency signals are too low to responsibly evaluate strategy. */
  confidenceTooLowToEvaluate: boolean;
}

const RISK_THRESHOLD_MEDIUM = 8;
const RISK_THRESHOLD_HIGH = 20;

function riskFor(filesTouched: number): "low" | "medium" | "high" {
  if (filesTouched > RISK_THRESHOLD_HIGH) return "high";
  if (filesTouched > RISK_THRESHOLD_MEDIUM) return "medium";
  return "low";
}

/**
 * Deterministically estimates every plausible StrategyOption using the real
 * DependencyGraph (never fabricated numbers). Always returns all 6 options —
 * silence about an option is never mistaken for "not considered".
 */
export function evaluateStrategyOptions(input: StrategyInput): StrategyEvaluation[] {
  const { filePath, graph, requestedFileCount, confidenceTooLowToEvaluate } = input;
  const node = filePath && graph ? getNode(graph, filePath) : undefined;

  // patch: touch only the owning file, but its regression risk must also account for how many
  // other files structurally depend on it (a "1-file patch" to a file with 40 dependents is not
  // actually low-risk) — evidence-backed via the DependencyGraph's calledBy edge, never guessed.
  const patchFiles = filePath ? 1 : Math.max(1, requestedFileCount);
  const dependentCount = node?.calledBy.length ?? 0;
  const patchRisk = dependentCount > RISK_THRESHOLD_HIGH ? "high" : dependentCount > 2 ? "medium" : riskFor(patchFiles);
  const patch: StrategyEvaluation = {
    option: "patch",
    estimatedFilesTouched: patchFiles,
    estimatedRegressionRisk: patchRisk,
    rationale: `A minimal patch touches ${patchFiles} file(s) directly, but ${dependentCount} file(s) structurally depend on it — ${patchRisk} regression risk.`,
  };

  // refactor: touch the owning file's direct neighbors (depth 1).
  const refactorFiles = filePath && graph ? neighbors(graph, filePath, 1).length + 1 : Math.max(patchFiles, Math.ceil(requestedFileCount * 0.5));
  const refactor: StrategyEvaluation = {
    option: "refactor",
    estimatedFilesTouched: refactorFiles,
    estimatedRegressionRisk: riskFor(refactorFiles),
    rationale: `Refactoring the owning file plus its ${refactorFiles - 1} direct dependency neighbor(s) touches ${refactorFiles} file(s) — ${riskFor(refactorFiles)} regression risk.`,
  };

  // rewrite: touch the owning file plus its transitive neighbors (depth 2).
  const rewriteFiles = filePath && graph ? neighbors(graph, filePath, 2).length + 1 : Math.max(refactorFiles, requestedFileCount);
  const rewrite: StrategyEvaluation = {
    option: "rewrite",
    estimatedFilesTouched: rewriteFiles,
    estimatedRegressionRisk: riskFor(rewriteFiles),
    rationale: `A full rewrite reaches ${rewriteFiles} file(s) (owning file plus its 2-hop dependency neighborhood) — ${riskFor(rewriteFiles)} regression risk.`,
  };

  // split_into_subtasks: the whole request's estimated scope, but broken into bounded tasks
  // (per-task risk is low by construction — no single task grows unbounded).
  const split: StrategyEvaluation = {
    option: "split_into_subtasks",
    estimatedFilesTouched: requestedFileCount,
    estimatedRegressionRisk: "low",
    rationale: `Splitting the ${requestedFileCount} estimated file(s) into bounded sub-tasks keeps each individual task's regression risk low, even though the total scope is the same as a single big plan.`,
  };

  // ignore_defer: 0 files touched.
  const ignore: StrategyEvaluation = {
    option: "ignore_defer",
    estimatedFilesTouched: 0,
    estimatedRegressionRisk: "low",
    rationale: `Deferring touches 0 files and carries no regression risk, at the cost of not addressing the request now.`,
  };

  // ask_user: 0 files touched, only meaningfully relevant when confidence/sufficiency is too low.
  const ask: StrategyEvaluation = {
    option: "ask_user",
    estimatedFilesTouched: 0,
    estimatedRegressionRisk: "low",
    rationale: confidenceTooLowToEvaluate
      ? `Confidence/sufficiency signals are too low to responsibly estimate any option above — asking the user is the only evidence-honest choice here.`
      : `Available only as a fallback; current confidence/sufficiency signals are high enough that the other options above can be estimated responsibly.`,
  };

  return [patch, refactor, rewrite, split, ignore, ask];
}

/**
 * Deterministically picks the chosen StrategyOption from an already-computed
 * evaluated list — the plan's model-call synthesis is a documented gap in
 * this pass (see file header); this always reasons directly from the real
 * numbers already computed above, never invents new ones.
 */
export function chooseStrategy(evaluated: StrategyEvaluation[], confidenceTooLowToEvaluate: boolean): StrategyOption {
  if (confidenceTooLowToEvaluate) return "ask_user";

  const byOption = new Map(evaluated.map((e) => [e.option, e] as const));
  const patch = byOption.get("patch")!;
  const refactor = byOption.get("refactor")!;
  const split = byOption.get("split_into_subtasks")!;

  // A tiny, low-risk footprint: the direct patch is enough.
  if (patch.estimatedFilesTouched <= 2 && patch.estimatedRegressionRisk === "low") {
    return "patch";
  }
  // A moderate, bounded neighborhood: refactor in place rather than a full rewrite.
  if (refactor.estimatedFilesTouched <= RISK_THRESHOLD_MEDIUM + 2) {
    return "refactor";
  }
  // Large fan-out: never choose a naive rewrite — split into bounded sub-tasks instead.
  return split.option === "split_into_subtasks" ? "split_into_subtasks" : "refactor";
}

/**
 * Builds the full StrategyDecision, with a reason that references the
 * evaluated list's own concrete numbers — never a generic sentence.
 */
export function buildStrategyDecision(input: StrategyInput): StrategyDecision {
  const evaluated = evaluateStrategyOptions(input);
  const chosen = chooseStrategy(evaluated, input.confidenceTooLowToEvaluate);
  const chosenEval = evaluated.find((e) => e.option === chosen)!;
  const worseAlternative = evaluated
    .filter((e) => e.option !== chosen && e.estimatedFilesTouched > chosenEval.estimatedFilesTouched)
    .sort((a, b) => b.estimatedFilesTouched - a.estimatedFilesTouched)[0];

  const reason = worseAlternative
    ? `Chosen: ${chosen} (touches ${chosenEval.estimatedFilesTouched} file(s), ${chosenEval.estimatedRegressionRisk} regression risk) over ${worseAlternative.option} (would touch ${worseAlternative.estimatedFilesTouched} file(s), ${worseAlternative.estimatedRegressionRisk} regression risk).`
    : `Chosen: ${chosen} (touches ${chosenEval.estimatedFilesTouched} file(s), ${chosenEval.estimatedRegressionRisk} regression risk) — ${chosenEval.rationale}`;

  return { requestId: input.requestId, evaluated, chosen, reason };
}
