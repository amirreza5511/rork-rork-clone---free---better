/**
 * AUN1 Phase 6 — Calibration ledger + threshold tuning, web mirror.
 * Identical to expo/lib/reasoningCore/calibration.ts except for import paths.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 4, Phase 6.
 *
 * Pure, deterministic (0 model calls). Persistence itself is handled by the
 * caller via decisionTimeline.ts's existing `calibration_record` event (this
 * module never talks to storage directly, matching how confidence_assessed/
 * context_recheck/plan_reviewed are logged inline at the call site, not
 * inside their own phase module).
 */
import type { CalibrationRecord, OverallConfidenceAction } from "./types";
import type { ConfidenceThresholds } from "./confidence";
import { DEFAULT_HIGH_THRESHOLD } from "./confidence";

export const THRESHOLD_CLAMP = 0.1;
export const THRESHOLD_STEP = 0.02;
export const MIN_CALIBRATION_SAMPLES = 5;
const LOW_SUCCESS_RATE = 0.8;
const HIGH_SUCCESS_RATE = 0.95;

let idCounter = 0;
function makeId(): string {
  idCounter += 1;
  return `cal_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export interface BuildCalibrationRecordInput {
  predicted: CalibrationRecord["predicted"];
  actionTaken: OverallConfidenceAction;
  userCorrection?: boolean;
  clarificationRequired?: boolean;
  planRevised?: boolean;
  buildResult?: CalibrationRecord["buildResult"];
  verificationResult?: CalibrationRecord["verificationResult"];
}

/** Constructs one CalibrationRecord at the exact moment its fields are known — never guessed ahead of time. */
export function buildCalibrationRecord(input: BuildCalibrationRecordInput): CalibrationRecord {
  return {
    id: makeId(),
    timestamp: Date.now(),
    predicted: input.predicted,
    actionTaken: input.actionTaken,
    userCorrection: input.userCorrection ?? false,
    clarificationRequired: input.clarificationRequired ?? false,
    planRevised: input.planRevised ?? false,
    buildResult: input.buildResult ?? "not_run",
    verificationResult: input.verificationResult ?? "unverified",
  };
}

/** One-line, evidence-based summary for the decisionTimeline event — never a generic label. */
export function summarizeCalibrationRecord(r: CalibrationRecord): string {
  const bits = [`action=${r.actionTaken}`, `build=${r.buildResult}`, `verification=${r.verificationResult}`];
  if (r.userCorrection) bits.push("user corrected the result");
  if (r.clarificationRequired) bits.push("clarification was required");
  if (r.planRevised) bits.push("plan was revised by the critic");
  return `Calibration record: ${bits.join(", ")}`;
}

function outcomeSucceeded(r: CalibrationRecord): boolean {
  return r.buildResult === "success" && r.verificationResult === "verified" && !r.userCorrection;
}

/** Worst predicted band across the four actionable dimensions — mirrors confidence.ts's own worst-dimension rule. */
function worstPredictedBand(r: CalibrationRecord): "low" | "medium" | "high" {
  const bands = [r.predicted.intent.band, r.predicted.context.band, r.predicted.memory.band, r.predicted.plan.band];
  if (bands.includes("low")) return "low";
  if (bands.includes("medium")) return "medium";
  return "high";
}

export interface ThresholdAdjustmentResult {
  before: ConfidenceThresholds;
  after: ConfidenceThresholds;
  changed: boolean;
  reason: string;
  sampleSize: number;
}

/**
 * Computes whether/how the `high` band threshold should move, based on the
 * real proceed-success rate of past `high`-band predictions. Requires a
 * minimum sample size before ever adjusting (one bad outcome can't swing
 * behavior). Every adjustment is clamped to +/- THRESHOLD_CLAMP from the
 * documented default (never drifts unboundedly over many calibration
 * cycles) and moves by at most THRESHOLD_STEP per cycle.
 */
export function computeThresholdAdjustment(records: CalibrationRecord[], current: ConfidenceThresholds): ThresholdAdjustmentResult {
  if (records.length < MIN_CALIBRATION_SAMPLES) {
    return {
      before: current,
      after: current,
      changed: false,
      reason: `only ${records.length} calibration record(s) available, need at least ${MIN_CALIBRATION_SAMPLES} before adjusting thresholds`,
      sampleSize: records.length,
    };
  }
  const highRecords = records.filter((r) => worstPredictedBand(r) === "high");
  let high = current.high;
  let reason = `${highRecords.length} high-band record(s) among ${records.length} total — no adjustment: success rate within expected range`;
  if (highRecords.length >= MIN_CALIBRATION_SAMPLES) {
    const successRate = highRecords.filter(outcomeSucceeded).length / highRecords.length;
    if (successRate < LOW_SUCCESS_RATE && high < DEFAULT_HIGH_THRESHOLD + THRESHOLD_CLAMP) {
      high = Math.min(DEFAULT_HIGH_THRESHOLD + THRESHOLD_CLAMP, Math.round((high + THRESHOLD_STEP) * 1000) / 1000);
      reason = `high-band predictions only succeeded ${(successRate * 100).toFixed(0)}% of the time across ${highRecords.length} sample(s) — raising the high threshold to be more conservative`;
    } else if (successRate > HIGH_SUCCESS_RATE && high > DEFAULT_HIGH_THRESHOLD - THRESHOLD_CLAMP) {
      high = Math.max(DEFAULT_HIGH_THRESHOLD - THRESHOLD_CLAMP, Math.round((high - THRESHOLD_STEP) * 1000) / 1000);
      reason = `high-band predictions succeeded ${(successRate * 100).toFixed(0)}% of the time across ${highRecords.length} sample(s) — lowering the high threshold since it has proven reliable`;
    } else {
      reason = `high-band predictions succeeded ${(successRate * 100).toFixed(0)}% of the time across ${highRecords.length} sample(s) — within the expected 80-95% range, no adjustment`;
    }
  }
  return { before: current, after: { high, medium: current.medium }, changed: high !== current.high, reason, sampleSize: records.length };
}
