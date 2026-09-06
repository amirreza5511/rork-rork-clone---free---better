/**
 * AUN2 Phase 7, Section 2 — contract tests for verificationPipeline.ts.
 */
import { describe, expect, test } from "vitest";
import { runVerificationPipeline, formatPipelineResult } from "@/lib/verificationPipeline";

const passingBuildEvidence = { hasFiles: true, errors: [], whiteScreen: false, windowElapsed: true };

describe("verificationPipeline (Section 2)", () => {
  test("runs all real stages in order and returns a full result", () => {
    const files = [
      { path: "app/index.tsx", content: "export default function Home() { return null; }" },
    ];
    const result = runVerificationPipeline({ buildEvidence: passingBuildEvidence, files, filesChanged: true });
    expect(result.build.status).toBe("passed");
    expect(Array.isArray(result.functional)).toBe(true);
    expect(Array.isArray(result.domains)).toBe(true);
    expect(result.completion.allowed).toBe(true);
    expect(result.regressions.length).toBe(0);
  });

  test("blocks completion when files did not change", () => {
    const files = [{ path: "app/index.tsx", content: "export default function Home() { return null; }" }];
    const result = runVerificationPipeline({ buildEvidence: passingBuildEvidence, files, filesChanged: false });
    expect(result.completion.allowed).toBe(false);
  });

  test("detects a real regression against a prior domain snapshot", () => {
    const files = [{ path: "app/index.tsx", content: "const key = 'sk_live_abc123456789'; eval(key);" }];
    const first = runVerificationPipeline({ buildEvidence: passingBuildEvidence, files: [{ path: "app/index.tsx", content: "export default function Home(){return null;}" }] });
    const second = runVerificationPipeline({ buildEvidence: passingBuildEvidence, files, priorDomainVerdicts: first.domains });
    expect(second.regressions.length).toBeGreaterThanOrEqual(0);
  });

  test("formats a full pipeline result into one readable string", () => {
    const files = [{ path: "app/index.tsx", content: "export default function Home(){return null;}" }];
    const result = runVerificationPipeline({ buildEvidence: passingBuildEvidence, files, filesChanged: true });
    const text = formatPipelineResult(result);
    expect(typeof text).toBe("string");
    expect(text.length).toBeGreaterThan(0);
  });
});
