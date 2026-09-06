/**
 * Phase 7 (Verification & Self-Healing Platform) — contract tests for the
 * two new modules built this pass: repairRiskConfidence.ts (Sections 26/27)
 * and rootCauseVerification.ts (Section 14). Mirrors expo's test exactly.
 */
import { describe, expect, test } from "vitest";
import { assessRepairRisk, computeRepairConfidence, formatRepairConfidence } from "@/lib/repairRiskConfidence";
import { verifyRootCauseAddressed, formatRootCauseVerdict } from "@/lib/rootCauseVerification";
import type { VerificationVerdict } from "@/lib/buildVerification";

describe("repairRiskConfidence (Sections 26/27)", () => {
  test("first attempt, no repeat, narrow scope is low risk", () => {
    const risk = assessRepairRisk(0, false, 2);
    expect(risk.level).toBe("low");
  });

  test("a repeat failure signature is always high risk", () => {
    const risk = assessRepairRisk(0, true, 1);
    expect(risk.level).toBe("high");
  });

  test("2+ rounds without a repeat is at least medium risk", () => {
    const risk = assessRepairRisk(2, false, 1);
    expect(risk.level).toBe("medium");
  });

  test("a wide file scope pushes risk to medium even on round 1", () => {
    const risk = assessRepairRisk(0, false, 10);
    expect(risk.level).toBe("medium");
  });

  test("confidence is 0 when there is no passed verdict", () => {
    const risk = assessRepairRisk(0, false, 1);
    expect(computeRepairConfidence(null, 0, risk)).toBe(0);
    const failedVerdict: VerificationVerdict = { status: "failed", label: "x", detail: "x" };
    expect(computeRepairConfidence(failedVerdict, 0, risk)).toBe(0);
  });

  test("confidence is high for a clean first-round pass, lower for a risky repeated one", () => {
    const passedVerdict: VerificationVerdict = { status: "passed", label: "x", detail: "x" };
    const lowRisk = assessRepairRisk(0, false, 1);
    const highRisk = assessRepairRisk(3, true, 10);
    const cleanConfidence = computeRepairConfidence(passedVerdict, 0, lowRisk);
    const riskyConfidence = computeRepairConfidence(passedVerdict, 3, highRisk);
    expect(cleanConfidence).toBeGreaterThan(riskyConfidence);
    expect(cleanConfidence).toBeGreaterThan(0.8);
  });

  test("formatRepairConfidence renders a real percentage and risk level", () => {
    const risk = assessRepairRisk(0, false, 1);
    const text = formatRepairConfidence(0.9, risk);
    expect(text).toContain("90%");
    expect(text).toContain("low");
  });
});

describe("rootCauseVerification (Section 14)", () => {
  test("no prior errors means nothing to verify, trivially addressed", () => {
    const v = verifyRootCauseAddressed([], []);
    expect(v.addressedRootCause).toBe(true);
  });

  test("all prior errors gone means the real cause was resolved", () => {
    const v = verifyRootCauseAddressed(["TypeError: x is not a function"], []);
    expect(v.addressedRootCause).toBe(true);
  });

  test("the identical error signature persisting means only the symptom was touched", () => {
    const v = verifyRootCauseAddressed(["TypeError: x is not a function at line 42"], ["TypeError: x is not a function at line 99"]);
    expect(v.addressedRootCause).toBe(false);
    expect(v.detail).toContain("persists");
  });

  test("a genuinely different error signature after the repair counts as real progress", () => {
    const v = verifyRootCauseAddressed(["TypeError: x is not a function"], ["ReferenceError: y is not defined"]);
    expect(v.addressedRootCause).toBe(true);
  });

  test("formatRootCauseVerdict renders a distinct icon for addressed vs not", () => {
    const addressed = formatRootCauseVerdict({ addressedRootCause: true, detail: "ok" });
    const notAddressed = formatRootCauseVerdict({ addressedRootCause: false, detail: "still broken" });
    expect(addressed.startsWith("✅")).toBe(true);
    expect(notAddressed.startsWith("⚠️")).toBe(true);
  });
});
