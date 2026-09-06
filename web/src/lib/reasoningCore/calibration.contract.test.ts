/**
 * AUN1 Phase 6 — calibration.ts contract test, web mirror.
 * Identical to expo/lib/reasoningCore/calibration.contract.test.ts.
 */
import { describe, test, expect, beforeEach } from "bun:test";
import { buildCalibrationRecord, summarizeCalibrationRecord, computeThresholdAdjustment, MIN_CALIBRATION_SAMPLES, THRESHOLD_CLAMP } from "./calibration";
import { DEFAULT_HIGH_THRESHOLD, resetConfidenceThresholds, getConfidenceThresholds, setConfidenceThresholds, bandFor } from "./confidence";
import type { DimensionScore, CalibrationRecord } from "./types";

function dim(band: "high" | "medium" | "low"): DimensionScore {
  return { score: band === "high" ? 0.9 : band === "medium" ? 0.5 : 0.1, band, evidence: [], missingEvidence: [], contradictions: [], freshnessMs: null, reason: "fixture" };
}

function record(overrides: Partial<CalibrationRecord> = {}): CalibrationRecord {
  return buildCalibrationRecord({
    predicted: { intent: dim("high"), context: dim("high"), memory: dim("high"), plan: dim("high") },
    actionTaken: "proceed",
    buildResult: "success",
    verificationResult: "verified",
    ...overrides,
  });
}

describe("calibration.ts contract (web)", () => {
  beforeEach(() => resetConfidenceThresholds());

  test("buildCalibrationRecord defaults unspecified fields honestly", () => {
    const r = buildCalibrationRecord({ predicted: { intent: dim("high"), context: dim("high"), memory: dim("high"), plan: dim("high") }, actionTaken: "proceed" });
    expect(r.buildResult).toBe("not_run");
    expect(r.verificationResult).toBe("unverified");
    expect(r.userCorrection).toBe(false);
    expect(typeof r.id).toBe("string");
  });

  test("summarizeCalibrationRecord is non-generic and reflects actual fields", () => {
    const r = record({ userCorrection: true, planRevised: true });
    const summary = summarizeCalibrationRecord(r);
    expect(summary).toContain("user corrected");
    expect(summary).toContain("plan was revised");
    expect(summary).toContain("action=proceed");
  });

  test("below minimum sample size, thresholds never move", () => {
    const records = Array.from({ length: MIN_CALIBRATION_SAMPLES - 1 }, () => record());
    const result = computeThresholdAdjustment(records, getConfidenceThresholds());
    expect(result.changed).toBe(false);
    expect(result.after).toEqual(result.before);
  });

  test("consistently failing high-band predictions raise the high threshold", () => {
    const records = Array.from({ length: 8 }, () => record({ buildResult: "failure", verificationResult: "failed" }));
    const before = getConfidenceThresholds();
    const result = computeThresholdAdjustment(records, before);
    expect(result.changed).toBe(true);
    expect(result.after.high).toBeGreaterThan(before.high);
    expect(result.reason).toContain("raising the high threshold");
  });

  test("threshold adjustment is always clamped to +/- THRESHOLD_CLAMP from the default", () => {
    let thresholds = { high: DEFAULT_HIGH_THRESHOLD, medium: 0.4 };
    for (let i = 0; i < 30; i++) {
      const records = Array.from({ length: 8 }, () => record({ buildResult: "failure", verificationResult: "failed" }));
      const result = computeThresholdAdjustment(records, thresholds);
      thresholds = result.after;
    }
    expect(thresholds.high).toBeLessThanOrEqual(DEFAULT_HIGH_THRESHOLD + THRESHOLD_CLAMP + 1e-9);
  });

  test("consistently succeeding high-band predictions lower the threshold toward the clamp floor", () => {
    let thresholds = { high: DEFAULT_HIGH_THRESHOLD + THRESHOLD_CLAMP, medium: 0.4 };
    const records = Array.from({ length: 8 }, () => record());
    const result = computeThresholdAdjustment(records, thresholds);
    expect(result.changed).toBe(true);
    expect(result.after.high).toBeLessThan(thresholds.high);
  });

  test("getConfidenceThresholds/setConfidenceThresholds actually change bandFor's real behavior", () => {
    resetConfidenceThresholds();
    expect(bandFor(0.8)).toBe("high");
    setConfidenceThresholds({ high: 0.85, medium: 0.4 });
    expect(bandFor(0.8)).toBe("medium");
    resetConfidenceThresholds();
    expect(bandFor(0.8)).toBe("high");
  });
});
