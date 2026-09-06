/**
 * AUN1 reasoning core — shared types (Phase 1 + Section 13 foundation).
 * Identical shape on web (web/src/lib/reasoningCore/types.ts) and Expo.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) sections 3 and 13 — this file is the single source of truth for the
 * UnderstandingResult and RequirementChecklist schemas defined there.
 */

export const REASONING_CORE_VERSION = "1.0.0";

export type AffectedPlatform = "web" | "expo" | "both" | "backend";

/** Phase 1 — Semantic Understanding Contract output (AUN1 section 3/4). */
export interface UnderstandingResult {
  normalizedRequest: string;
  primaryGoal: string;
  requestedDeliverables: string[];
  explicitConstraints: string[];
  prohibitedChanges: string[];
  affectedPlatforms: AffectedPlatform[];
  likelyProjectAreas: string[];
  ambiguities: string[];
  assumptions: string[];
  requiresClarification: boolean;
  clarificationQuestion: string | null;
  semanticIntentConfidence: number;
  source: "fast_path" | "model_extracted";
}

/** Section 13 — Requirement Checklist (single source of truth per request). */
export type RequirementItemKind = "deliverable" | "constraint" | "prohibition";
export type RequirementItemStatus =
  | "pending"
  | "planned"
  | "in_progress"
  | "implemented"
  | "verified"
  | "dropped";

export interface RequirementItem {
  id: string;
  description: string;
  kind: RequirementItemKind;
  status: RequirementItemStatus;
  droppedReason: string | null;
  sourcePhase: "understanding";
}

export interface RequirementChecklist {
  requestId: string;
  items: RequirementItem[];
  emptyChecklistWarning: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Phase 2 — Evidence-Based Confidence Engine (AUN1 section 4, Phase 2). */
export type ConfidenceBand = "high" | "medium" | "low";

export interface DimensionScore {
  score: number;
  band: ConfidenceBand;
  evidence: string[];
  missingEvidence: string[];
  contradictions: string[];
  /** Age in ms of the underlying data this score is based on, or null when n/a. */
  freshnessMs: number | null;
  /** Human-readable, built from the actual evidence list — never a generic label. */
  reason: string;
}

export type OverallConfidenceAction =
  | "proceed"
  | "retrieve_more_context"
  | "clarify"
  | "reduce_scope"
  | "stop";

export interface ConfidenceAssessment {
  intent: DimensionScore;
  context: DimensionScore;
  memory: DimensionScore;
  plan: DimensionScore;
  /** Nullable until execution actually starts (filled in progressively, not at planning time). */
  execution: DimensionScore | null;
  /** Nullable until build/check completion. */
  verification: DimensionScore | null;
  overallAction: OverallConfidenceAction;
}

/** Phase 6 — Calibration ledger record (AUN1 section 4, Phase 6 + section 3). */
export interface CalibrationRecord {
  id: string;
  timestamp: number;
  predicted: Pick<ConfidenceAssessment, "intent" | "context" | "memory" | "plan">;
  actionTaken: OverallConfidenceAction;
  userCorrection: boolean;
  clarificationRequired: boolean;
  planRevised: boolean;
  buildResult: "success" | "failure" | "rolled_back" | "not_run";
  verificationResult: "verified" | "unverified" | "failed";
}

/** Section 25 — Root Cause Engine (symptom vs proximate cause vs root cause). */
export type RootCauseTrigger = "build_failure" | "critic_blocking_finding" | "runtime_error";
export type RootCauseLevel = "symptom" | "proximate_cause" | "root_cause";

export interface RootCauseChainLink {
  level: RootCauseLevel;
  description: string;
  /** Error text, file/line, diff, or timeline event ids — never fabricated. */
  evidence: string[];
  filePath: string | null;
}

export interface RootCauseAnalysis {
  id: string;
  triggeredBy: RootCauseTrigger;
  /** Ordered symptom -> ... -> root_cause. At least 2 links; root_cause link is present but its
   * description/evidence honestly say "undetermined" when no signal was resolvable. */
  chain: RootCauseChainLink[];
  confidence: number;
  recommendedFixLevel: "symptom_patch" | "proximate_fix" | "root_fix";
}

/** Section 26 — Strategy Layer (patch vs refactor vs rewrite vs split vs ignore vs ask). */
export type StrategyOption = "patch" | "refactor" | "rewrite" | "split_into_subtasks" | "ignore_defer" | "ask_user";

export interface StrategyEvaluation {
  option: StrategyOption;
  estimatedFilesTouched: number;
  estimatedRegressionRisk: "low" | "medium" | "high";
  /** Must reference the concrete numbers on this same evaluation — never a generic sentence. */
  rationale: string;
}

export interface StrategyDecision {
  requestId: string;
  /** Every viable option actually considered, not just the chosen one. */
  evaluated: StrategyEvaluation[];
  chosen: StrategyOption;
  /** Must reference the evaluated list's concrete numbers, e.g. "Plan A touches 72 files...; chosen touches 6". */
  reason: string;
}
