/**
 * AUN2 Project Brain phase — dedicated contract tests for the pre-existing
 * semanticMatch.ts (Section 33). Proves real concept-group expansion,
 * character-trigram similarity, and the combined semantic bonus score —
 * a deterministic, zero-AI-call layer on top of buildMemory.ts's keyword
 * overlap — against real strings, not mocks.
 */
import { describe, expect, test } from "bun:test";
import { expandWithConcepts, semanticBonus, trigramSimilarity } from "@/lib/semanticMatch";

describe("semanticMatch (AUN2 Project Brain, Section 33)", () => {
  test("expandWithConcepts pulls in real sibling words from the same curated concept group", () => {
    const expanded = expandWithConcepts(new Set(["login"]));
    expect(expanded.has("signin")).toBe(true);
    expect(expanded.has("auth")).toBe(true);
    expect(expanded.has("session")).toBe(true);
  });

  test("expandWithConcepts leaves an unrecognized word untouched with no siblings added", () => {
    const expanded = expandWithConcepts(new Set(["zzznotarealconceptzzz"]));
    expect(expanded).toEqual(new Set(["zzznotarealconceptzzz"]));
  });

  test("trigramSimilarity scores near-identical strings high and unrelated strings at zero", () => {
    const high = trigramSimilarity("checkout flow", "checkout flow");
    const low = trigramSimilarity("checkout flow", "completely different sentence here");
    expect(high).toBe(1);
    expect(low).toBeLessThan(0.15);
  });

  test("trigramSimilarity returns 0 for an empty string rather than throwing", () => {
    expect(trigramSimilarity("", "something")).toBe(0);
  });

  test("semanticBonus rewards a memory entry that shares a concept with the prompt but not the literal word", () => {
    const promptTokens = new Set(["login", "broken"]);
    const bonus = semanticBonus("the signin flow is broken", promptTokens, "login broken");
    expect(bonus).toBeGreaterThan(0);
  });

  test("semanticBonus gives zero for a genuinely unrelated entry", () => {
    const promptTokens = new Set(["login", "broken"]);
    const bonus = semanticBonus("the weather forecast for tomorrow", promptTokens, "login broken");
    expect(bonus).toBe(0);
  });
});
