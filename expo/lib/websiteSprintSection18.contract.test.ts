/**
 * AUN Website Sprint — Section 18 (Completion Standard).
 * Real, unmocked assertions against websiteCompletionStandard.ts.
 */
import { describe, expect, test } from "bun:test";
import { evaluateWebsiteCompletion } from "@/lib/websiteCompletionStandard";
import type { WebsitePlan } from "@/lib/websitePlanningEngine";
import type { CompletionEvidence } from "@/lib/completionGate";

const plan: WebsitePlan = { pages: ["Home", "About"], reviewedBy: [], designDirection: "clean, modern", needsResearch: false };
const baseEvidence: CompletionEvidence = { build: { status: "passed", detail: "ok" }, functional: null, filesChanged: true };

describe("Website Sprint Section 18 — Completion Standard", () => {
  test("blocks completion when fewer pages than required were committed", () => {
    const files = [{ path: "app/index.tsx", content: "<Hero />" }];
    const verdict = evaluateWebsiteCompletion(baseEvidence, "build my site", plan, files, ["app/index.tsx"]);
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasons.some((r) => r.includes("Route verification"))).toBe(true);
  });

  test("blocks completion on placeholder copy", () => {
    const files = [
      { path: "app/index.tsx", content: "<Hero /><Text>Coming soon</Text>" },
      { path: "app/about.tsx", content: "<Text>About</Text>" },
    ];
    const verdict = evaluateWebsiteCompletion(baseEvidence, "build my site", plan, files, ["app/index.tsx", "app/about.tsx"]);
    expect(verdict.allowed).toBe(false);
  });

  test("allows completion when every real check passes", () => {
    const files = [
      { path: "app/index.tsx", content: '<Hero /><Text className="text-2xl" fontWeight="bold" padding={16} accessibilityLabel="x">Handcrafted goods, made in small batches.</Text>' },
      { path: "app/about.tsx", content: "<Text>About our story</Text>" },
    ];
    const verdict = evaluateWebsiteCompletion(baseEvidence, "build my site", plan, files, ["app/index.tsx", "app/about.tsx"]);
    expect(verdict.allowed).toBe(true);
  });

  test("blocks completion when base evidence itself is insufficient (no build verification)", () => {
    const noBuildEvidence: CompletionEvidence = { build: null, functional: null, filesChanged: true };
    const files = [{ path: "app/index.tsx", content: "<Hero />" }];
    const verdict = evaluateWebsiteCompletion(noBuildEvidence, "build my site", null, files, ["app/index.tsx"]);
    expect(verdict.allowed).toBe(false);
    expect(verdict.base.allowed).toBe(false);
  });
});
