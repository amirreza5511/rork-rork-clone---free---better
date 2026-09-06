/**
 * AUN1 Phase 2 — Evidence-Based Confidence Engine.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 4, Phase 2.
 *
 * Six independently scored dimensions, each backed by real evidence and a
 * non-generic reason string — never one decorative number. Purely
 * deterministic (0 model calls): every input here is data already produced
 * by Phase 1 / the existing pipeline (understanding, memory recall,
 * project index). `execution`/`verification` are nullable until those real
 * events actually happen (progressive fill-in, never guessed at plan time).
 *
 * Phase 3 (context sufficiency) and Phase 4 (critic) are not built yet — the
 * `context`/`plan` dimensions honestly degrade to a documented, non-blocking
 * baseline until those phases exist, per AUN1's fallback rule ("if any
 * upstream phase's output is missing, score low/neutral with an explicit
 * reason rather than defaulting to high").
 *
 * Identical to expo/lib/reasoningCore/confidence.ts except for import paths.
 */
import type { ConfidenceAssessment, ConfidenceBand, DimensionScore, UnderstandingResult } from "./types";
import { fastSignals } from "./understanding";

export const DEFAULT_HIGH_THRESHOLD = 0.75;
export const DEFAULT_MEDIUM_THRESHOLD = 0.4;

export interface ConfidenceThresholds {
  high: number;
  medium: number;
}

// AUN1 Phase 6 (Calibration): thresholds are mutable at runtime so a
// calibration cycle can tune them within a clamped range against real
// outcomes — but they always start at the documented defaults above, and
// every change is made only through setConfidenceThresholds() (called from
// calibration.ts), never by editing these module-level values directly.
let thresholds: ConfidenceThresholds = { high: DEFAULT_HIGH_THRESHOLD, medium: DEFAULT_MEDIUM_THRESHOLD };

export function getConfidenceThresholds(): ConfidenceThresholds {
  return { ...thresholds };
}

export function setConfidenceThresholds(next: ConfidenceThresholds): void {
  thresholds = { ...next };
}

/** Test-only escape hatch so contract tests never leak threshold state between cases. */
export function resetConfidenceThresholds(): void {
  thresholds = { high: DEFAULT_HIGH_THRESHOLD, medium: DEFAULT_MEDIUM_THRESHOLD };
}

export function bandFor(score: number): ConfidenceBand {
  if (score >= thresholds.high) return "high";
  if (score >= thresholds.medium) return "medium";
  return "low";
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/**
 * Agreement signal between the deterministic fast-path ambiguity read and
 * the model-extracted requiresClarification verdict (Phase 2 spec, `intent`
 * dimension weight 0.4). 1.0 = agree, 0.0 = conflict, 0.5 = fast-path had no
 * opinion (trivial/style-only input never flags ambiguity either way).
 */
export function computeFastPathAgreement(userText: string, understanding: UnderstandingResult): number {
  if (understanding.source === "fast_path") return 0.5;
  const signals = fastSignals(userText);
  if (!signals.isAmbiguous && !understanding.requiresClarification) return 1;
  if (signals.isAmbiguous === understanding.requiresClarification) return 1;
  return 0;
}

export interface ContextEvidenceInput {
  /** How many of Phase 3's required evidence kinds were found present — Phase 3 doesn't exist yet, so both default to 0/0 (honest "no sufficiency check available"). */
  requiredEvidenceKinds: number;
  presentEvidenceKinds: number;
  /** ProjectIndex.updatedAt (ms epoch) — the existing field already used as a "last indexed" timestamp; null when no index exists yet. */
  projectIndexUpdatedAt: number | null;
  now: number;
}

function freshnessScore(projectIndexUpdatedAt: number | null, now: number): { score: number; ageMs: number | null } {
  if (projectIndexUpdatedAt === null) return { score: 0.3, ageMs: null };
  const ageMs = Math.max(0, now - projectIndexUpdatedAt);
  const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
  if (ageMs <= 0) return { score: 1, ageMs };
  if (ageMs >= SEVEN_DAYS) return { score: 0.3, ageMs };
  // Linear decay from 1.0 (just rebuilt) to 0.3 (>= 7 days stale).
  const score = 1 - (ageMs / SEVEN_DAYS) * 0.7;
  return { score, ageMs };
}

export function assessContext(input: ContextEvidenceInput): DimensionScore {
  const { score: fScore, ageMs } = freshnessScore(input.projectIndexUpdatedAt, input.now);
  const hasSufficiencyCheck = input.requiredEvidenceKinds > 0;
  const evidenceFraction = hasSufficiencyCheck ? clamp01(input.presentEvidenceKinds / input.requiredEvidenceKinds) : 1;
  const score = clamp01(evidenceFraction * 0.7 + fScore * 0.3);
  const evidence: string[] = [];
  const missingEvidence: string[] = [];
  if (hasSufficiencyCheck) {
    evidence.push(`${input.presentEvidenceKinds} of ${input.requiredEvidenceKinds} required evidence kinds found`);
    if (input.presentEvidenceKinds < input.requiredEvidenceKinds) {
      missingEvidence.push(`${input.requiredEvidenceKinds - input.presentEvidenceKinds} evidence kind(s) not yet retrieved`);
    }
  } else {
    evidence.push("no Phase 3 sufficiency check available yet (not built) \u2014 scored from index freshness only");
  }
  if (input.projectIndexUpdatedAt === null) {
    missingEvidence.push("no project index built yet");
  } else {
    evidence.push(ageMs !== null ? `project index is ${Math.round((ageMs ?? 0) / 60000)} minute(s) old` : "project index freshness unknown");
  }
  const reason = evidence.join("; ");
  return { score, band: bandFor(score), evidence, missingEvidence, contradictions: [], freshnessMs: ageMs, reason };
}

export interface MemoryEvidenceInput {
  /** Relevance scores already computed by projectMemory.ts's recall for this request. */
  entryScores: number[];
  /** The existing relevance floor above which an entry counts as "relevant". */
  relevanceFloor: number;
  /** Phase 3 memory_vs_code conflicts \u2014 Phase 3 doesn't exist yet, so this defaults to 0 (honest: "no conflict check available yet"). */
  unresolvedConflicts: number;
}

export function assessMemory(input: MemoryEvidenceInput): DimensionScore {
  const total = input.entryScores.length;
  const aboveFloor = input.entryScores.filter((s) => s > input.relevanceFloor).length;
  // No recalled entries means nothing to conflict with (neutral-high, fraction
  // treated as 1); fully-relevant recalled entries with no conflicts should
  // score just as high — the fraction alone (not scaled down to a 0.6 cap)
  // is the base, only reduced by real unresolved conflicts.
  const fraction = total === 0 ? 1 : aboveFloor / total;
  const conflictPenalty = input.unresolvedConflicts * 0.3;
  const score = clamp01(fraction - conflictPenalty);
  const evidence: string[] = [];
  const contradictions: string[] = [];
  if (total === 0) {
    evidence.push("no memory entries were recalled for this request (nothing to conflict with)");
  } else {
    evidence.push(`${aboveFloor} of ${total} recalled memory entries scored above the relevance floor`);
  }
  if (input.unresolvedConflicts > 0) {
    contradictions.push(`${input.unresolvedConflicts} unresolved memory-vs-code conflict(s)`);
  } else {
    evidence.push("no Phase 3 memory-vs-code conflict check available yet (not built) \u2014 assumed no conflicts");
  }
  const reason = [...evidence, ...contradictions].join("; ");
  return { score, band: bandFor(score), evidence, missingEvidence: [], contradictions, freshnessMs: null, reason };
}

export interface PlanEvidenceInput {
  /** Phase 4 critic findings \u2014 Phase 4 doesn't exist yet, so both default to null (honest: "no critic review available yet"). */
  criticBlockingFindings: number | null;
  criticWarningFindings: number | null;
}

export function assessPlan(input: PlanEvidenceInput): DimensionScore {
  const criticRan = input.criticBlockingFindings !== null || input.criticWarningFindings !== null;
  const blocking = input.criticBlockingFindings ?? 0;
  const warning = input.criticWarningFindings ?? 0;
  let score = 1 - blocking * 0.34 - warning * 0.1;
  if (warning > 0 && blocking === 0) score = Math.max(score, 0.5);
  score = clamp01(score);
  const evidence: string[] = [];
  if (!criticRan) {
    evidence.push("no Phase 4 critic review available yet (not built) \u2014 plan dimension defaults to an unreduced baseline");
  } else {
    evidence.push(`${blocking} blocking finding(s), ${warning} warning finding(s) from critic review`);
  }
  const reason = evidence.join("; ");
  return { score, band: bandFor(score), evidence, missingEvidence: criticRan ? [] : ["critic review (Phase 4)"], contradictions: [], freshnessMs: null, reason };
}

export function assessIntent(understanding: UnderstandingResult | null, fastPathAgreement: number): DimensionScore {
  if (!understanding) {
    return {
      score: 0,
      band: "low",
      evidence: [],
      missingEvidence: ["UnderstandingResult (Phase 1 did not run)"],
      contradictions: [],
      freshnessMs: null,
      reason: "required input unavailable: Phase 1 understanding was not produced for this request",
    };
  }
  let score = clamp01(understanding.semanticIntentConfidence * 0.6 + fastPathAgreement * 0.4);
  const evidence = [
    `semanticIntentConfidence=${understanding.semanticIntentConfidence.toFixed(2)} (source: ${understanding.source})`,
    `fast-path/model agreement=${fastPathAgreement.toFixed(1)}`,
  ];
  // Phase 1 already determined this request is genuinely ambiguous — that's
  // itself the strongest possible signal that intent isn't understood yet, so
  // it forces this dimension low regardless of the numeric confidence value
  // (a capped-but-not-below-0.4 degraded confidence must never mask a real,
  // already-detected ambiguity).
  if (understanding.requiresClarification) {
    score = Math.min(score, 0.35);
    evidence.push("requiresClarification=true from Phase 1 (forces this dimension low)");
  }
  return { score, band: bandFor(score), evidence, missingEvidence: [], contradictions: [], freshnessMs: null, reason: evidence.join("; ") };
}

export interface ExecutionEvidenceInput {
  toolCallFailures: number;
  toolCallsMade: number;
}

export function assessExecution(input: ExecutionEvidenceInput): DimensionScore {
  const score = clamp01(1 - input.toolCallFailures * 0.4);
  const evidence = [`${input.toolCallFailures} tool-call failure(s) of ${input.toolCallsMade} made`];
  return { score, band: bandFor(score), evidence, missingEvidence: [], contradictions: [], freshnessMs: null, reason: evidence.join("; ") };
}

export function assessVerification(buildOutcome: "clean" | "warnings" | "failed"): DimensionScore {
  const score = buildOutcome === "clean" ? 1 : buildOutcome === "warnings" ? 0.5 : 0;
  const evidence = [`build/check result: ${buildOutcome}`];
  return { score, band: bandFor(score), evidence, missingEvidence: [], contradictions: [], freshnessMs: null, reason: evidence.join("; ") };
}

/**
 * overallAction: derived from the WORST actionable dimension among
 * intent/context/memory/plan (execution/verification never gate proceeding
 * at plan time \u2014 they're filled in post-hoc for calibration only).
 * No averaging that could hide a genuine low, per AUN1's fallback matrix.
 */
export function deriveOverallAction(intent: DimensionScore, context: DimensionScore, memory: DimensionScore, plan: DimensionScore): ConfidenceAssessment["overallAction"] {
  if (intent.band === "low") return "clarify";
  if (plan.band === "low") return "stop";
  if (context.band === "low" || memory.band === "low") return "retrieve_more_context";
  return "proceed";
}

export interface AssessConfidenceInput {
  userText: string;
  understanding: UnderstandingResult | null;
  context: ContextEvidenceInput;
  memory: MemoryEvidenceInput;
  plan: PlanEvidenceInput;
  execution?: ExecutionEvidenceInput;
  buildOutcome?: "clean" | "warnings" | "failed";
}

/** Phase 2 entry point \u2014 pure, deterministic, 0 model calls. */
export function assessConfidence(input: AssessConfidenceInput): ConfidenceAssessment {
  const fastPathAgreement = input.understanding ? computeFastPathAgreement(input.userText, input.understanding) : 0.5;
  const intent = assessIntent(input.understanding, fastPathAgreement);
  const context = assessContext(input.context);
  const memory = assessMemory(input.memory);
  const plan = assessPlan(input.plan);
  const execution = input.execution ? assessExecution(input.execution) : null;
  const verification = input.buildOutcome ? assessVerification(input.buildOutcome) : null;
  const overallAction = deriveOverallAction(intent, context, memory, plan);
  return { intent, context, memory, plan, execution, verification, overallAction };
}

/** Compact, one-line summary \u2014 only mentions dimensions that aren't uniformly high (per AUN1's compact-view rule). */
export function formatConfidenceCompact(assessment: ConfidenceAssessment): string {
  const dims: Array<[string, DimensionScore]> = [
    ["Intent", assessment.intent],
    ["Context", assessment.context],
    ["Memory", assessment.memory],
    ["Plan", assessment.plan],
  ];
  const notable = dims.filter(([, d]) => d.band !== "high");
  if (notable.length === 0) return "";
  return notable.map(([name, d]) => `${name}: ${d.band} \u2014 ${d.reason}`).join(" | ");
}
