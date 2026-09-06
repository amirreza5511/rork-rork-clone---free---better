/**
 * AUN2 Phase 7, Sections 13/24/29/30 — contract tests for verificationOps.ts.
 */
import { describe, expect, test } from "vitest";
import {
  detectRegressions,
  formatRegressionFindings,
  buildIncidentTimeline,
  formatIncidentTimeline,
  shouldReverify,
  recordVerificationMetric,
  summarizeVerificationMetrics,
  clearVerificationMetrics,
  recordVerdicts,
} from "@/lib/verificationOps";
import type { DomainVerdict } from "@/lib/verificationDomains";

function verdict(domain: DomainVerdict["domain"], status: DomainVerdict["status"], evidence: string[] = []): DomainVerdict {
  return { domain, status, confidence: 0.5, evidence, source: "test", recovery: [] };
}

describe("verificationOps (Sections 13/24/29/30)", () => {
  test("Section 13: detects a real regression from passed to failed", () => {
    const before = [verdict("security", "passed")];
    const after = [verdict("security", "failed", ["hardcoded secret found"])];
    const findings = detectRegressions(before, after);
    expect(findings.length).toBe(1);
    expect(formatRegressionFindings(findings)).toContain("security");
  });

  test("Section 13: no regression when a domain was already failing", () => {
    const before = [verdict("security", "failed")];
    const after = [verdict("security", "failed")];
    expect(detectRegressions(before, after).length).toBe(0);
  });

  test("Section 24: builds an ordered incident timeline from failed verdicts only", () => {
    const events = buildIncidentTimeline([
      { at: 200, verdicts: [verdict("ui", "failed", ["broken nav"])] },
      { at: 100, verdicts: [verdict("api", "passed")] },
    ]);
    expect(events.length).toBe(1);
    expect(events[0].at).toBe(200);
    expect(formatIncidentTimeline(events)).toContain("ui");
  });

  test("Section 24: empty timeline formats honestly", () => {
    expect(formatIncidentTimeline([])).toBe("No incidents recorded.");
  });

  test("Section 29: shouldReverify respects the interval", () => {
    expect(shouldReverify(0, 1000, 5000)).toBe(false);
    expect(shouldReverify(0, 6000, 5000)).toBe(true);
  });

  test("Section 30: aggregates real pass/fail metrics per domain", () => {
    clearVerificationMetrics();
    recordVerificationMetric("security", "passed");
    recordVerificationMetric("security", "failed");
    recordVerdicts([verdict("ui", "passed")]);
    const summary = summarizeVerificationMetrics();
    expect(summary.security.count).toBe(2);
    expect(summary.security.passRate).toBe(0.5);
    expect(summary.ui.count).toBe(1);
  });
});
