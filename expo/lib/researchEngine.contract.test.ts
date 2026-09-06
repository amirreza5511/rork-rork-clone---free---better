import { describe, expect, test } from "bun:test";
import { planResearch } from "@/lib/researchPlanner";
import { extractCitations } from "@/lib/citationEngine";
import { rankSourceCredibility, sortByCredibility } from "@/lib/sourceCredibility";
import { aggregateEvidence } from "@/lib/evidenceAggregation";
import { detectContradictions } from "@/lib/contradictionDetection";
import { synthesizeResearchNote } from "@/lib/knowledgeSynthesis";
import { recordResearchCall } from "@/lib/researchBudget";
import { newBudget, BudgetExceededError } from "@/lib/executionBudget";

describe("Phase 4 — Research Planner", () => {
  test("flags a research-shaped query", () => {
    const plan = planResearch("what is the latest version of expo-router and is it deprecated");
    expect(plan.needsResearch).toBe(true);
  });
  test("does not flag a plain generation request", () => {
    const plan = planResearch("add a red button to the home screen");
    expect(plan.needsResearch).toBe(false);
  });
  test("prefers docs-first for how-to style queries", () => {
    const plan = planResearch("how do i use the expo camera api for this sdk");
    expect(plan.strategy).toBe("docs-first");
  });
});

describe("Phase 4 — Citation Engine", () => {
  test("extracts and dedupes URLs", () => {
    const citations = extractCitations("See https://docs.expo.dev/router and also https://docs.expo.dev/router again.");
    expect(citations.length).toBe(1);
    expect(citations[0].domain).toBe("docs.expo.dev");
  });
});

describe("Phase 4 — Source Credibility", () => {
  test("ranks official docs above community forums", () => {
    const ranked = rankSourceCredibility([
      { url: "https://stackoverflow.com/q/1", domain: "stackoverflow.com" },
      { url: "https://docs.expo.dev/x", domain: "docs.expo.dev" },
    ]);
    const sorted = sortByCredibility(ranked);
    expect(sorted[0].tier).toBe("official");
  });
});

describe("Phase 4 — Evidence Aggregation", () => {
  test("merges repeated domains with a mention count", () => {
    const evidence = aggregateEvidence([
      { url: "https://a.com/1", domain: "a.com", tier: "unknown" },
      { url: "https://a.com/1", domain: "a.com", tier: "unknown" },
    ]);
    expect(evidence.length).toBe(1);
    expect(evidence[0].mentionCount).toBe(2);
  });
});

describe("Phase 4 — Contradiction Detection", () => {
  test("flags an opposite-pair mismatch across domains", () => {
    const finding = detectContradictions({
      "a.com": "this API is deprecated",
      "b.com": "this API is current and recommended",
    });
    expect(finding.found).toBe(true);
  });
  test("does not flag agreement", () => {
    const finding = detectContradictions({ "a.com": "works great", "b.com": "works great too" });
    expect(finding.found).toBe(false);
  });
});

describe("Phase 4 — Knowledge Synthesis", () => {
  test("summarizes evidence and a contradiction together", () => {
    const note = synthesizeResearchNote(
      [{ domain: "docs.expo.dev", tier: "official", urls: ["https://docs.expo.dev/x"], mentionCount: 1 }],
      { found: true, detail: "a.com says X while b.com says Y" },
    );
    expect(note).toContain("research synthesis");
    expect(note).toContain("Contradiction");
  });
});

describe("Phase 4 — Research Budget", () => {
  test("caps research calls at half the request budget", () => {
    const budget = newBudget("standard");
    recordResearchCall(budget, "q1");
    recordResearchCall(budget, "q2");
    expect(() => recordResearchCall(budget, "q3")).toThrow(BudgetExceededError);
  });
});
