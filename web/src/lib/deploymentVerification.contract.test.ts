/**
 * AUN2 Phase 7, Sections 21/22 — contract tests for deploymentVerification.ts.
 */
import { describe, expect, test } from "vitest";
import { verifyDeployment, summarizeProductionHealth, formatProductionHealth } from "@/lib/deploymentVerification";
import type { DeployRecord } from "@/lib/deployTargets";

function record(ok: boolean, url = "", error?: string): DeployRecord {
  return { id: "d1", target: "github-pages", url, ok, error, createdAt: Date.now() };
}

describe("deploymentVerification (Sections 21/22)", () => {
  test("Section 21: a successful deploy with a real URL passes", () => {
    const v = verifyDeployment(record(true, "https://example.com"));
    expect(v.status).toBe("passed");
    expect(v.evidence[0]).toContain("https://example.com");
  });

  test("Section 21: a failed deploy is flagged with recovery steps", () => {
    const v = verifyDeployment(record(false, "", "network error"));
    expect(v.status).toBe("failed");
    expect(v.recovery.length).toBeGreaterThan(0);
  });

  test("Section 21: success with no URL is honestly flagged failed", () => {
    const v = verifyDeployment(record(true, ""));
    expect(v.status).toBe("failed");
  });

  test("Section 22: summarizes real deploy history for a target", () => {
    const history = [record(true, "https://a.com"), record(false, "", "oops")];
    const summary = summarizeProductionHealth(history, "github-pages");
    expect(summary.totalDeploys).toBe(2);
    expect(summary.failedDeploys).toBe(1);
    expect(summary.lastDeployOk).toBe(false);
    expect(formatProductionHealth(summary)).toContain("github-pages");
  });

  test("Section 22: honest empty-history note", () => {
    const summary = summarizeProductionHealth([], "own-server");
    expect(summary.note).toContain("no deploys recorded");
  });
});
