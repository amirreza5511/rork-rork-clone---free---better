/**
 * AUN Website Sprint — Section 5 (Advanced Visual Design Intelligence).
 * Real, unmocked assertions against websiteVisualDesignIntelligence.ts and
 * its wiring into visualCritic.ts.
 */
import { describe, expect, test } from "vitest";
import { evaluateVisualDesignIntelligence } from "@/lib/websiteVisualDesignIntelligence";
import { runVisualCritique } from "@/lib/visualCritic";

describe("Website Sprint Section 5 — Advanced Visual Design Intelligence", () => {
  test("no signals for empty/no-UI file set", () => {
    expect(evaluateVisualDesignIntelligence([])).toHaveLength(0);
  });

  test("flags an unthemed multi-color diagonal gradient", () => {
    const files = [{ path: "src/index.tsx", content: 'className="bg-gradient-to-tr from-red-500 to-blue-500"' }];
    const signals = evaluateVisualDesignIntelligence(files);
    expect(signals.some((s) => s.label === "random-gradient")).toBe(true);
  });

  test("flags a landing page with no hero signal", () => {
    const files = [{ path: "src/index.tsx", content: "<div><p>Welcome</p></div>" }];
    const signals = evaluateVisualDesignIntelligence(files);
    expect(signals.some((s) => s.label === "weak-hero")).toBe(true);
  });

  test("does not flag a landing page with a real hero section", () => {
    const files = [{ path: "src/index.tsx", content: "<Hero title='Welcome' /><p className='text-2xl'>Sub</p><p className='text-base'>Body</p>" }];
    const signals = evaluateVisualDesignIntelligence(files);
    expect(signals.some((s) => s.label === "weak-hero")).toBe(false);
  });

  test("runVisualCritique fails when design signals are present even if base quality passes", () => {
    const files = [{ path: "src/index.tsx", content: 'className="bg-gradient-to-tr from-red-500 to-blue-500" style={{fontWeight: "bold", padding: 16}} aria-label="x"' }];
    const result = runVisualCritique(files, null);
    expect(result.verdict.passed).toBe(false);
    expect(result.note).toContain("ADVANCED VISUAL DESIGN");
  });
});
