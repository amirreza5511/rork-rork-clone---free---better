/**
 * AUN Website Sprint — Section 18 (Completion Standard).
 * Real, unmocked assertions against websiteCompletionStandard.ts.
 */
import { describe, expect, test } from "vitest";
import { evaluateWebsiteCompletion } from "@/lib/websiteCompletionStandard";
import type { WebsitePlan } from "@/lib/websitePlanningEngine";
import type { CompletionEvidence } from "@/lib/completionGate";

const plan: WebsitePlan = { pages: ["Home", "About"], reviewedBy: [], designDirection: "clean, modern", needsResearch: false };
const baseEvidence: CompletionEvidence = { build: { status: "passed", detail: "ok" }, functional: null, filesChanged: true };

describe("Website Sprint Section 18 — Completion Standard", () => {
  test("blocks completion when fewer pages than required were committed", () => {
    const files = [{ path: "src/index.tsx", content: "<Hero />" }];
    const verdict = evaluateWebsiteCompletion(baseEvidence, "build my site", plan, files, ["src/index.tsx"]);
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasons.some((r) => r.includes("Route verification"))).toBe(true);
  });

  test("blocks completion on placeholder copy", () => {
    const files = [
      { path: "src/index.tsx", content: "<Hero /><div>Coming soon</div>" },
      { path: "src/about.tsx", content: "<div>About</div>" },
    ];
    const verdict = evaluateWebsiteCompletion(baseEvidence, "build my site", plan, files, ["src/index.tsx", "src/about.tsx"]);
    expect(verdict.allowed).toBe(false);
  });

  test("allows completion when every real check passes", () => {
    const files = [
      { path: "src/index.tsx", content: '<Hero /><p className="text-2xl" style={{fontWeight: "bold", padding: 16}} aria-label="x">Handcrafted goods, made in small batches.</p>' },
      { path: "src/about.tsx", content: "<p>About our story</p>" },
    ];
    const verdict = evaluateWebsiteCompletion(baseEvidence, "build my site", plan, files, ["src/index.tsx", "src/about.tsx"]);
    expect(verdict.allowed).toBe(true);
  });

  test("blocks completion when base evidence itself is insufficient (no build verification)", () => {
    const noBuildEvidence: CompletionEvidence = { build: null, functional: null, filesChanged: true };
    const files = [{ path: "src/index.tsx", content: "<Hero />" }];
    const verdict = evaluateWebsiteCompletion(noBuildEvidence, "build my site", null, files, ["src/index.tsx"]);
    expect(verdict.allowed).toBe(false);
    expect(verdict.base.allowed).toBe(false);
  });
});
