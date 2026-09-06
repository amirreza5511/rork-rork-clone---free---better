/**
 * AUN Website Sprint — Section 7 (Animation and Motion Intelligence).
 * Real, unmocked assertions against websiteMotionIntelligence.ts.
 */
import { describe, expect, test } from "vitest";
import { assessMotionIntelligence } from "@/lib/websiteMotionIntelligence";

describe("Website Sprint Section 7 — Animation and Motion Intelligence", () => {
  test("no animation usage detected for ordinary UI files", () => {
    const files = [{ path: "src/index.tsx", content: "<div><p>Hello</p></div>" }];
    const result = assessMotionIntelligence(files);
    expect(result.usesAnimation).toBe(false);
    expect(result.signals).toHaveLength(0);
  });

  test("flags animation with no reduced-motion accessibility check", () => {
    const files = [{ path: "src/Hero.tsx", content: "<motion.div animate={{ opacity: 1 }} transition={{ duration: 0.3 }} />" }];
    const result = assessMotionIntelligence(files);
    expect(result.usesAnimation).toBe(true);
    expect(result.signals.some((s) => s.label === "no-reduced-motion-support")).toBe(true);
  });

  test("flags an unbounded infinite-repeat animation", () => {
    const files = [{ path: "src/Hero.tsx", content: "<motion.div animate={{ opacity: 1 }} transition={{ duration: 0.3, repeat: Infinity }} />" }];
    const result = assessMotionIntelligence(files);
    expect(result.signals.some((s) => s.label === "unbounded-infinite-animation")).toBe(true);
  });

  test("flags a transition with no declared duration", () => {
    const files = [{ path: "src/Hero.tsx", content: "<motion.div animate={{ opacity: 1 }} transition={{ ease: 'linear' }} />" }];
    const result = assessMotionIntelligence(files);
    expect(result.signals.some((s) => s.label === "unconfigured-animation")).toBe(true);
  });

  test("does not flag well-built, accessible, bounded animation", () => {
    const files = [{
      path: "src/Hero.tsx",
      content: "useReducedMotion(); <motion.div animate={{ opacity: 1 }} transition={{ duration: 0.3 }} />",
    }];
    const result = assessMotionIntelligence(files);
    expect(result.usesAnimation).toBe(true);
    expect(result.signals).toHaveLength(0);
  });
});
