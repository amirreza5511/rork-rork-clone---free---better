/**
 * Phase 7 (Verification & Self-Healing Platform), Sections 26/27 — Risk
 * Analysis and Confidence Validation for an in-progress repair/self-debug
 * round. Reuses the existing evidence this app already computes (verification
 * verdict, how many rounds have run, whether the same failure repeated) —
 * never invents a new signal source.
 */
import type { VerificationVerdict } from "@/lib/buildVerification";

export type RepairRiskLevel = "low" | "medium" | "high";

export interface RepairRiskAssessment {
  level: RepairRiskLevel;
  reasons: string[];
}

/**
 * Section 26 (Risk Analysis): judges how risky it is to keep auto-repairing
 * rather than stopping and asking the user, from real signals already in
 * hand — round count and whether the failure is a repeat.
 */
export function assessRepairRisk(roundsTaken: number, isRepeatFailure: boolean, filesTouched: number): RepairRiskAssessment {
  const reasons: string[] = [];
  let level: RepairRiskLevel = "low";

  if (isRepeatFailure) {
    reasons.push("the same failure signature was already seen this request — repeating the same fix is unlikely to help");
    level = "high";
  }
  if (roundsTaken >= 2) {
    reasons.push(`${roundsTaken} repair round(s) already attempted — continuing unbounded risks burning budget without resolving the real cause`);
    level = level === "high" ? "high" : "medium";
  }
  if (filesTouched > 8) {
    reasons.push(`${filesTouched} files touched by this repair — a wide-reaching change is riskier to apply automatically`);
    level = level === "high" ? "high" : "medium";
  }
  if (reasons.length === 0) reasons.push("first repair attempt, no repeat failure, narrow file scope — low risk to proceed");
  return { level, reasons };
}

/**
 * Section 27 (Confidence Validation): computes an honest 0..1 confidence
 * that a "fixed"/"passed" claim is actually warranted, derived only from
 * real evidence already gathered — never a guessed number.
 */
export function computeRepairConfidence(verdict: VerificationVerdict | null, roundsTaken: number, risk: RepairRiskAssessment): number {
  if (!verdict || verdict.status !== "passed") return 0;
  let confidence = 0.9;
  if (roundsTaken >= 2) confidence -= 0.1 * Math.min(roundsTaken, 3);
  if (risk.level === "medium") confidence -= 0.1;
  if (risk.level === "high") confidence -= 0.25;
  return Math.max(0, Math.min(1, Number(confidence.toFixed(2))));
}

export function formatRepairConfidence(confidence: number, risk: RepairRiskAssessment): string {
  const pct = Math.round(confidence * 100);
  return `Repair confidence: ${pct}% (risk: ${risk.level}) — ${risk.reasons[0]}`;
}
