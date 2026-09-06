/**
 * AUN1 Section 31 — Explainability (structured comparative reasoning traces).
 * Not a new reasoning phase — a mandatory rendering contract over data that
 * already exists in StrategyDecision/CriticVerdict/ConfidenceAssessment/
 * RootCauseAnalysis/goal-routing matches. Never invents alternatives that
 * weren't actually evaluated.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 31.
 */
import type { StrategyDecision } from "./types";
import type { CriticVerdict } from "./critic";
import type { ConfidenceAssessment } from "./types";
import type { RootCauseAnalysis } from "./types";

export type ExplanationDecisionType = "strategy_choice" | "critic_verdict" | "confidence_action" | "goal_routing" | "root_cause";

export interface ExplanationTrace {
  decisionId: string;
  decisionType: ExplanationDecisionType;
  chosen: string;
  alternativesConsidered: { option: string; whyNotChosen: string }[];
  supportingEvidence: string[];
}

function degraded(decisionId: string, decisionType: ExplanationDecisionType, chosen: string): ExplanationTrace {
  return { decisionId, decisionType, chosen, alternativesConsidered: [], supportingEvidence: ["detailed comparison unavailable for this decision"] };
}

export function explainStrategyChoice(decisionId: string, decision: StrategyDecision | null): ExplanationTrace {
  if (!decision || decision.evaluated.length === 0) return degraded(decisionId, "strategy_choice", decision?.chosen ?? "unknown");
  const alternatives = decision.evaluated
    .filter((e: { option: string }) => e.option !== decision.chosen)
    .map((e: { option: string; estimatedFilesTouched: number; estimatedRegressionRisk: string; rationale: string }) => ({ option: e.option, whyNotChosen: `${e.estimatedFilesTouched} file(s), ${e.estimatedRegressionRisk} regression risk — ${e.rationale}` }));
  return {
    decisionId,
    decisionType: "strategy_choice",
    chosen: decision.chosen,
    alternativesConsidered: alternatives,
    supportingEvidence: [decision.reason],
  };
}

export function explainCriticVerdict(decisionId: string, verdict: CriticVerdict | null): ExplanationTrace {
  if (!verdict) return degraded(decisionId, "critic_verdict", "unknown");
  const blocking = verdict.findings.filter((f) => f.severity === "blocking");
  const warnings = verdict.findings.filter((f) => f.severity === "warning");
  return {
    decisionId,
    decisionType: "critic_verdict",
    chosen: verdict.verdict,
    alternativesConsidered: blocking.map((f) => ({ option: `approve despite ${f.rubric}`, whyNotChosen: f.detail })),
    supportingEvidence: [...blocking.map((f) => `[blocking] ${f.rubric}: ${f.detail}`), ...warnings.map((f) => `[warning] ${f.rubric}: ${f.detail}`)],
  };
}

export function explainConfidenceAction(decisionId: string, assessment: ConfidenceAssessment | null): ExplanationTrace {
  if (!assessment) return degraded(decisionId, "confidence_action", "unknown");
  const dims = [
    { name: "intent", d: assessment.intent },
    { name: "context", d: assessment.context },
    { name: "memory", d: assessment.memory },
    { name: "plan", d: assessment.plan },
  ];
  const worst = dims.reduce((w, cur) => (cur.d.score < w.d.score ? cur : w));
  return {
    decisionId,
    decisionType: "confidence_action",
    chosen: assessment.overallAction,
    alternativesConsidered: [{ option: "proceed", whyNotChosen: `${worst.name} scored ${worst.d.band} (${worst.d.score.toFixed(2)}): ${worst.d.reason}` }],
    supportingEvidence: dims.map((d) => `${d.name}: ${d.d.band} (${d.d.score.toFixed(2)}) — ${d.d.reason}`),
  };
}

export function explainGoalRouting(decisionId: string, matchedGoalTitle: string | null, missionTitle: string | null, similarityScore: number | null): ExplanationTrace {
  if (!matchedGoalTitle) return degraded(decisionId, "goal_routing", "no matching goal — new unlinked request");
  return {
    decisionId,
    decisionType: "goal_routing",
    chosen: matchedGoalTitle,
    alternativesConsidered: [{ option: "treat as unlinked new request", whyNotChosen: `title/description similarity score ${similarityScore?.toFixed(2) ?? "n/a"} exceeded the auto-link threshold${missionTitle ? ` (part of ${missionTitle})` : ""}` }],
    supportingEvidence: [`matched via title/description similarity${similarityScore !== null ? ` (score ${similarityScore.toFixed(2)})` : ""}`],
  };
}

export function explainRootCause(decisionId: string, analysis: RootCauseAnalysis | null): ExplanationTrace {
  if (!analysis || analysis.chain.length === 0) return degraded(decisionId, "root_cause", "root cause undetermined");
  const rootLink = analysis.chain.find((l: { level: string }) => l.level === "root_cause") ?? analysis.chain[analysis.chain.length - 1];
  return {
    decisionId,
    decisionType: "root_cause",
    chosen: rootLink.description,
    alternativesConsidered: analysis.chain.filter((l: { level: string; description: string }) => l !== rootLink).map((l: { level: string; description: string }) => ({ option: l.description, whyNotChosen: `only a ${l.level}, not the underlying origin` })),
    supportingEvidence: analysis.chain.flatMap((l: { evidence: string[] }) => l.evidence),
  };
}

/**
 * Single shared dispatch point (Section 31's only genuinely new work) that
 * converts whichever already-existing structured decision object a caller
 * has on hand into the one common ExplanationTrace shape, so every UI
 * surface renders decisions the same consistent way instead of each caller
 * hand-picking which explain* function to call. Never invents data — each
 * branch is a thin pass-through to the specific explain* function above.
 */
export type ExplanationSource =
  | { decisionType: "strategy_choice"; decisionId: string; source: StrategyDecision | null }
  | { decisionType: "critic_verdict"; decisionId: string; source: CriticVerdict | null }
  | { decisionType: "confidence_action"; decisionId: string; source: ConfidenceAssessment | null }
  | { decisionType: "goal_routing"; decisionId: string; matchedGoalTitle: string | null; missionTitle: string | null; similarityScore: number | null }
  | { decisionType: "root_cause"; decisionId: string; source: RootCauseAnalysis | null };

export function renderExplanation(input: ExplanationSource): ExplanationTrace {
  switch (input.decisionType) {
    case "strategy_choice":
      return explainStrategyChoice(input.decisionId, input.source);
    case "critic_verdict":
      return explainCriticVerdict(input.decisionId, input.source);
    case "confidence_action":
      return explainConfidenceAction(input.decisionId, input.source);
    case "goal_routing":
      return explainGoalRouting(input.decisionId, input.matchedGoalTitle, input.missionTitle, input.similarityScore);
    case "root_cause":
      return explainRootCause(input.decisionId, input.source);
  }
}

/**
 * Renders an ExplanationTrace into the exact worked-example plain-language
 * format the user specified: "chosen because: X -> ...; alternative -> ...".
 * Shared by both platforms' detailed-view UI so wording never drifts between
 * web and Expo, and so every decisionType renders through one formatter
 * instead of five separate ad hoc string templates.
 */
export function formatExplanationTrace(trace: ExplanationTrace): string {
  const chosenLine = `Chosen: ${trace.chosen}`;
  if (trace.alternativesConsidered.length === 0) {
    return `${chosenLine}. ${trace.supportingEvidence.join(" ")}`.trim();
  }
  const alternativesLine = trace.alternativesConsidered.map((a) => `${a.option} -> ${a.whyNotChosen}`).join("; ");
  return `${chosenLine} because the alternative(s) were worse: ${alternativesLine}.`;
}
