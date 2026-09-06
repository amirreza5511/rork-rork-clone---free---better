/**
 * AUN Website Sprint — Section 5 (Advanced Visual Design Intelligence).
 * Real, unmocked assertions against websiteVisualDesignIntelligence.ts and
 * its wiring into visualCritic.ts.
 */
import { describe, expect, test } from "bun:test";
import { evaluateVisualDesignIntelligence } from "@/lib/websiteVisualDesignIntelligence";
import { runVisualCritique } from "@/lib/visualCritic";

describe("Website Sprint Section 5 — Advanced Visual Design Intelligence", () => {
  test("no signals for empty/no-UI file set", () => {
    expect(evaluateVisualDesignIntelligence([])).toHaveLength(0);
  });

  test("flags an unthemed multi-color diagonal gradient", () => {
    const files = [{ path: "app/index.tsx", content: 'className="bg-gradient-to-tr from-red-500 to-blue-500"' }];
    const signals = evaluateVisualDesignIntelligence(files);
    expect(signals.some((s) => s.label === "random-gradient")).toBe(true);
  });

  test("flags a landing page with no hero signal", () => {
    const files = [{ path: "app/index.tsx", content: "<View><Text>Welcome</Text></View>" }];
    const signals = evaluateVisualDesignIntelligence(files);
    expect(signals.some((s) => s.label === "weak-hero")).toBe(true);
  });

  test("does not flag a landing page with a real hero section", () => {
    const files = [{ path: "app/index.tsx", content: "<Hero title='Welcome' /><Text className='text-2xl'>Sub</Text><Text className='text-base'>Body</Text>" }];
    const signals = evaluateVisualDesignIntelligence(files);
    expect(signals.some((s) => s.label === "weak-hero")).toBe(false);
  });

  test("runVisualCritique fails when design signals are present even if base quality passes", () => {
    const files = [{ path: "app/index.tsx", content: 'className="bg-gradient-to-tr from-red-500 to-blue-500" fontWeight="bold" padding={16} accessibilityLabel="x"' }];
    const result = runVisualCritique(files, null);
    expect(result.verdict.passed).toBe(false);
    expect(result.note).toContain("ADVANCED VISUAL DESIGN");
  });
});
