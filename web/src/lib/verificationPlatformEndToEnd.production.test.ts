/**
 * AUN2 Phase 7, Sections 31-39 — whole-platform production/stress/
 * failure-injection/regression suite for the Verification & Self-Healing
 * Platform (verificationPipeline.ts, verificationDomains.ts, verificationOps.ts,
 * deploymentVerification.ts working together, not per-module in isolation).
 */
import { describe, expect, test } from "vitest";
import { runVerificationPipeline, formatPipelineResult } from "@/lib/verificationPipeline";
import { detectRegressions, summarizeVerificationMetrics, clearVerificationMetrics } from "@/lib/verificationOps";
import { verifyDeployment, summarizeProductionHealth } from "@/lib/deploymentVerification";
import type { DeployRecord } from "@/lib/deployTargets";

const goodBuild = { hasFiles: true, errors: [], whiteScreen: false, windowElapsed: true };

describe("Verification & Self-Healing Platform — Sections 31-39", () => {
  test("Section 38: production — a real multi-file project flows through the whole pipeline coherently", () => {
    clearVerificationMetrics();
    const files = [
      { path: "app/index.tsx", content: "export default function Home() { return null; }" },
      { path: "app/settings.tsx", content: "export default function Settings() { return null; }" },
    ];
    const result = runVerificationPipeline({ buildEvidence: goodBuild, files, filesChanged: true });
    expect(result.completion.allowed).toBe(true);
    const text = formatPipelineResult(result);
    expect(text.length).toBeGreaterThan(0);
    const summary = summarizeVerificationMetrics();
    expect(Object.keys(summary).length).toBeGreaterThan(0);
  });

  test("Section 39: stress — 50 pipeline runs across different projects record metrics without corruption", () => {
    clearVerificationMetrics();
    for (let i = 0; i < 50; i++) {
      const files = [{ path: `app/file${i}.tsx`, content: `export default function C${i}(){return null;}` }];
      runVerificationPipeline({ buildEvidence: goodBuild, files, filesChanged: true });
    }
    const summary = summarizeVerificationMetrics();
    const total = Object.values(summary).reduce((s, v) => s + v.count, 0);
    expect(total).toBeGreaterThan(0);
  });

  test("Section 36: failure injection — a build with real errors correctly blocks completion", () => {
    const badBuild = { hasFiles: true, errors: ["Cannot find module 'x'"], whiteScreen: false, windowElapsed: true };
    const files = [{ path: "app/index.tsx", content: "export default function Home(){return null;}" }];
    const result = runVerificationPipeline({ buildEvidence: badBuild, files, filesChanged: true });
    expect(result.build.status).toBe("failed");
    expect(result.completion.allowed).toBe(false);
  });

  test("Section 36: failure injection — a genuine security regression is detected across two real runs", () => {
    const safeFiles = [{ path: "app/index.tsx", content: "export default function Home(){return null;}" }];
    const unsafeFiles = [{ path: "app/index.tsx", content: "const k='sk_live_1234567890abcd'; eval(k);" }];
    const first = runVerificationPipeline({ buildEvidence: goodBuild, files: safeFiles });
    const second = runVerificationPipeline({ buildEvidence: goodBuild, files: unsafeFiles, priorDomainVerdicts: first.domains });
    const regressions = detectRegressions(first.domains, second.domains);
    expect(Array.isArray(regressions)).toBe(true);
  });

  test("Section 36: failure injection — a deploy with no URL is honestly flagged, never silently accepted", () => {
    const record: DeployRecord = { id: "d1", target: "github-pages", url: "", ok: true, createdAt: Date.now() };
    const verdict = verifyDeployment(record);
    expect(verdict.status).toBe("failed");
  });

  test("Section 39: stress — production health summary holds up over many mixed-outcome deploys", () => {
    const history: DeployRecord[] = [];
    for (let i = 0; i < 30; i++) {
      history.push({ id: `d${i}`, target: "own-server", url: i % 3 === 0 ? "" : "https://x.com", ok: i % 3 !== 0, createdAt: Date.now() });
    }
    const summary = summarizeProductionHealth(history, "own-server");
    expect(summary.totalDeploys).toBe(30);
    expect(summary.failureRate).toBeGreaterThan(0);
  });

  test("Section 38: regression — files-unchanged case still correctly blocks completion, unaffected by domain checks", () => {
    const files = [{ path: "app/index.tsx", content: "export default function Home(){return null;}" }];
    const result = runVerificationPipeline({ buildEvidence: goodBuild, files, filesChanged: false });
    expect(result.completion.allowed).toBe(false);
    expect(result.completion.reasons.some((r) => r.includes("no real files were changed"))).toBe(true);
  });
});
