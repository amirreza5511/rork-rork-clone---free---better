/**
 * AUN1 Phase 6 — calibrationLedger.ts contract test (web).
 * Verifies the actual structured ledger + periodic recalibration cycle: real
 * persistence, a real threshold move on synthetic data, and a real logged
 * before/after decisionTimeline event — not just the pure math in
 * calibration.contract.test.ts.
 */
import { describe, test, expect, beforeEach } from "bun:test";

const backing = new Map<string, string>();
(globalThis as unknown as { window: { localStorage: Storage } }).window = {
  localStorage: {
    getItem: (k: string) => (backing.has(k) ? backing.get(k)! : null),
    setItem: (k: string, v: string) => { backing.set(k, v); },
    removeItem: (k: string) => { backing.delete(k); },
  } as Storage,
};
(globalThis as unknown as { localStorage: Storage }).localStorage = (globalThis as unknown as { window: { localStorage: Storage } }).window.localStorage;

import { appendCalibrationRecordAndMaybeRecalibrate, loadCalibrationLedger } from "./calibrationLedger";
import { buildCalibrationRecord } from "./calibration";
import { getConfidenceThresholds, resetConfidenceThresholds, DEFAULT_HIGH_THRESHOLD } from "./confidence";
import { loadTimeline } from "../decisionTimeline";
import type { DimensionScore } from "./types";

function dim(band: "high" | "medium" | "low"): DimensionScore {
  return { score: band === "high" ? 0.9 : 0.1, band, evidence: [], missingEvidence: [], contradictions: [], freshnessMs: null, reason: "fixture" };
}

const PROJECT_ID = "calibration-ledger-test-project-web";

describe("calibrationLedger.ts contract (web)", () => {
  beforeEach(() => {
    resetConfidenceThresholds();
    backing.delete(`aun.calibrationLedger.v1.${PROJECT_ID}`);
    backing.delete(`aun.timeline.v1.${PROJECT_ID}`);
  });

  test("appended records actually persist to the ledger", () => {
    const r = buildCalibrationRecord({ predicted: { intent: dim("high"), context: dim("high"), memory: dim("high"), plan: dim("high") }, actionTaken: "proceed", buildResult: "success", verificationResult: "verified" });
    appendCalibrationRecordAndMaybeRecalibrate(PROJECT_ID, r);
    const ledger = loadCalibrationLedger(PROJECT_ID);
    expect(ledger.length).toBe(1);
    expect(ledger[0].id).toBe(r.id);
  });

  test("a full synthetic calibration cycle shifts the high threshold within bounds and logs before/after", () => {
    const before = getConfidenceThresholds().high;
    expect(before).toBe(DEFAULT_HIGH_THRESHOLD);
    for (let i = 0; i < 5; i++) {
      const r = buildCalibrationRecord({
        predicted: { intent: dim("high"), context: dim("high"), memory: dim("high"), plan: dim("high") },
        actionTaken: "proceed",
        buildResult: "failure",
        verificationResult: "failed",
      });
      appendCalibrationRecordAndMaybeRecalibrate(PROJECT_ID, r);
    }
    const after = getConfidenceThresholds().high;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThanOrEqual(DEFAULT_HIGH_THRESHOLD + 0.1 + 1e-9);
    const timeline = loadTimeline(PROJECT_ID);
    const cycleEvents = timeline.entries.filter((e) => e.kind === "calibration_record" && e.summary.includes("Calibration cycle"));
    expect(cycleEvents.length).toBe(1);
    expect(cycleEvents[0].summary).toContain(before.toFixed(3));
    expect(cycleEvents[0].summary).toContain(after.toFixed(3));
  });

  test("fewer than the cycle threshold of records never triggers a recalibration or a logged cycle", () => {
    const before = getConfidenceThresholds().high;
    for (let i = 0; i < 4; i++) {
      const r = buildCalibrationRecord({
        predicted: { intent: dim("high"), context: dim("high"), memory: dim("high"), plan: dim("high") },
        actionTaken: "proceed",
        buildResult: "failure",
        verificationResult: "failed",
      });
      appendCalibrationRecordAndMaybeRecalibrate(PROJECT_ID, r);
    }
    expect(getConfidenceThresholds().high).toBe(before);
    const timeline = loadTimeline(PROJECT_ID);
    expect(timeline.entries.filter((e) => e.summary.includes("Calibration cycle")).length).toBe(0);
  });
});
