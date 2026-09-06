/**
 * AUN1 Phase 6 — Calibration ledger persistence + periodic threshold-tuning cycle (web mirror).
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 4, Phase 6: "every CalibrationRecord is appended to the same
 * decisionTimeline.ts store... a periodic calibration pass... computes, per
 * dimension, the actual proceed-success rate... every threshold change itself
 * is logged with before/after values."
 *
 * decisionTimeline.ts's DecisionEntry only carries free-text summary/reason —
 * it is the human-readable announcement log, not a structured data store. This
 * module is the actual structured ledger (bounded array of real
 * CalibrationRecord objects) that the periodic cycle computes real threshold
 * math from; decisionTimeline.ts stays the append-only "why did this happen"
 * narrative, unchanged in shape.
 */
import type { CalibrationRecord } from "./types";
import { computeThresholdAdjustment, MIN_CALIBRATION_SAMPLES } from "./calibration";
import { getConfidenceThresholds, setConfidenceThresholds, type ConfidenceThresholds } from "./confidence";
import { recordDecision } from "../decisionTimeline";

const KEY_PREFIX = "aun.calibrationLedger.v1.";
const MAX_LEDGER_ENTRIES = 50;
/** Run a recalibration cycle every N appended records — bounds cost, matches the plan's "periodic, not per-request" rule. */
const CYCLE_EVERY_N_RECORDS = MIN_CALIBRATION_SAMPLES;

function hasLocalStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function loadCalibrationLedger(projectId: string): CalibrationRecord[] {
  try {
    if (!hasLocalStorage()) return [];
    const raw = window.localStorage.getItem(`${KEY_PREFIX}${projectId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CalibrationRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCalibrationLedger(projectId: string, records: CalibrationRecord[]): void {
  try {
    if (!hasLocalStorage()) return;
    window.localStorage.setItem(`${KEY_PREFIX}${projectId}`, JSON.stringify(records.slice(-MAX_LEDGER_ENTRIES)));
  } catch (err) {
    console.log("[calibrationLedger] save failed (degrades gracefully)", err);
  }
}

function describeThresholdAdjustment(before: ConfidenceThresholds, after: ConfidenceThresholds, reason: string, sampleSize: number): string {
  return `Calibration cycle over ${sampleSize} record(s): high threshold ${before.high.toFixed(3)} -> ${after.high.toFixed(3)}. ${reason}`;
}

/**
 * Appends one CalibrationRecord to the durable ledger, then — only every
 * CYCLE_EVERY_N_RECORDS records, never per-request — runs a real threshold
 * recalibration cycle against the accumulated ledger and applies/logs any
 * change. Never throws; a persistence or calibration failure must never
 * break the caller's chat flow.
 */
export function appendCalibrationRecordAndMaybeRecalibrate(projectId: string, record: CalibrationRecord): void {
  try {
    const existing = loadCalibrationLedger(projectId);
    const next = [...existing, record].slice(-MAX_LEDGER_ENTRIES);
    saveCalibrationLedger(projectId, next);
    if (next.length > 0 && next.length % CYCLE_EVERY_N_RECORDS === 0) {
      const before = getConfidenceThresholds();
      const result = computeThresholdAdjustment(next, before);
      if (result.changed) {
        setConfidenceThresholds(result.after);
        recordDecision(
          projectId,
          "calibration_record",
          describeThresholdAdjustment(result.before, result.after, result.reason, result.sampleSize),
          result.reason,
        );
      }
    }
  } catch (err) {
    console.log("[calibrationLedger] recalibration cycle failed (chat itself unaffected)", err);
  }
}
