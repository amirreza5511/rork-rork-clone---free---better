/**
 * AUN1 Phase 1 contract test (Section 20 discipline applied early).
 * Run with: bun test expo/lib/reasoningCore/understanding.contract.test.ts
 */
import { describe, expect, test } from "bun:test";
import { degradedUnderstanding, fastSignals, parseUnderstandingReply, runUnderstanding } from "./understanding";

const TRIVIAL_CORPUS = ["hi", "hello", "salam", "سلام", "thanks", "ok", ""];
const AMBIGUOUS_CORPUS = [
  "Make the login better.",
  "Can you make this app smarter?",
  "Improve the design, make it nicer.",
];
const CLEAR_CORPUS = [
  "Change the login button text to Continue. Do not change anything else.",
  "Add a settings screen with a dark mode toggle.",
];

describe("Phase 1 fast-path (0 model calls for trivial input)", () => {
  test("every trivial phrase is classified isTrivialChat=true", () => {
    for (const phrase of TRIVIAL_CORPUS) {
      expect(fastSignals(phrase).isTrivialChat).toBe(true);
    }
  });

  test("runUnderstanding never calls complete() for trivial input", async () => {
    let calls = 0;
    for (const phrase of TRIVIAL_CORPUS) {
      const result = await runUnderstanding(phrase, "", {
        complete: async () => {
          calls += 1;
          return "{}";
        },
      });
      expect(result.source).toBe("fast_path");
    }
    expect(calls).toBe(0);
  });
});

describe("Phase 1 ambiguity detection", () => {
  test("ambiguous corpus is flagged by fastSignals", () => {
    for (const phrase of AMBIGUOUS_CORPUS) {
      expect(fastSignals(phrase).isAmbiguous).toBe(true);
    }
  });

  test("degradedUnderstanding produces exactly one clarification question for ambiguous input", () => {
    for (const phrase of AMBIGUOUS_CORPUS) {
      const result = degradedUnderstanding(phrase, fastSignals(phrase), false);
      expect(result.requiresClarification).toBe(true);
      expect(typeof result.clarificationQuestion).toBe("string");
      expect((result.clarificationQuestion ?? "").length).toBeGreaterThan(0);
    }
  });
});

describe("Phase 1 prohibition extraction (Finglish/Persian)", () => {
  test("a 'but don't touch X' style request is flagged as a prohibition, not silently dropped", () => {
    const text = "login ro behtar kon vali be database dast nazan";
    const signals = fastSignals(text);
    expect(signals.hasProhibition).toBe(true);
    expect(signals.mentionsDatabase).toBe(true);
  });
});

describe("Phase 1 model-output parsing + fallback", () => {
  test("valid JSON reply parses into a well-formed UnderstandingResult", () => {
    const raw = JSON.stringify({
      normalizedRequest: "add settings screen",
      primaryGoal: "add a settings screen",
      requestedDeliverables: ["settings screen", "dark mode toggle"],
      explicitConstraints: [],
      prohibitedChanges: [],
      affectedPlatforms: ["expo"],
      likelyProjectAreas: ["app/(tabs)"],
      ambiguities: [],
      assumptions: [],
      requiresClarification: false,
      clarificationQuestion: null,
      semanticIntentConfidence: 0.9,
    });
    const parsed = parseUnderstandingReply(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.source).toBe("model_extracted");
    expect(parsed?.requestedDeliverables.length).toBe(2);
  });

  test("invalid JSON returns null (caller must retry/degrade, never throw)", () => {
    expect(parseUnderstandingReply("not json at all")).toBeNull();
    expect(parseUnderstandingReply("")).toBeNull();
  });

  test("array fields are capped at 8 items (never unbounded)", () => {
    const many = Array.from({ length: 20 }, (_, i) => `item ${i}`);
    const raw = JSON.stringify({
      normalizedRequest: "x",
      primaryGoal: "x",
      requestedDeliverables: many,
      explicitConstraints: many,
      prohibitedChanges: many,
      affectedPlatforms: ["both"],
      likelyProjectAreas: many,
      ambiguities: many,
      assumptions: many,
      requiresClarification: false,
      clarificationQuestion: null,
      semanticIntentConfidence: 0.5,
    });
    const parsed = parseUnderstandingReply(raw);
    expect(parsed?.requestedDeliverables.length).toBe(8);
    expect(parsed?.likelyProjectAreas.length).toBe(8);
  });

  test("a non-trivial, non-style-only request is NOT fast-pathed (sanity check for the tests below)", () => {
    const signals = fastSignals(CLEAR_CORPUS[1]);
    expect(signals.isTrivialChat).toBe(false);
    expect(signals.isStyleOnlyEdit).toBe(false);
  });

  test("runUnderstanding falls back to degraded result after 2 failed model attempts, never throws", async () => {
    const result = await runUnderstanding(CLEAR_CORPUS[1], "", {
      complete: async () => {
        throw new Error("network down");
      },
    });
    expect(result.source).toBe("fast_path");
    expect(result.semanticIntentConfidence).toBeLessThanOrEqual(0.4);
  });

  test("runUnderstanding retries at most once then degrades on invalid JSON both times", async () => {
    let calls = 0;
    const result = await runUnderstanding(CLEAR_CORPUS[1], "", {
      complete: async () => {
        calls += 1;
        return "garbage";
      },
    });
    expect(calls).toBe(2);
    expect(result.source).toBe("fast_path");
  });

  test("runUnderstanding uses the first valid model reply without a second call", async () => {
    let calls = 0;
    const result = await runUnderstanding(CLEAR_CORPUS[1], "", {
      complete: async () => {
        calls += 1;
        return JSON.stringify({
          normalizedRequest: CLEAR_CORPUS[1],
          primaryGoal: "add a settings screen with a dark mode toggle",
          requestedDeliverables: ["settings screen", "dark mode toggle"],
          explicitConstraints: [],
          prohibitedChanges: [],
          affectedPlatforms: ["both"],
          likelyProjectAreas: ["settings"],
          ambiguities: [],
          assumptions: [],
          requiresClarification: false,
          clarificationQuestion: null,
          semanticIntentConfidence: 0.95,
        });
      },
    });
    expect(calls).toBe(1);
    expect(result.source).toBe("model_extracted");
    expect(result.requestedDeliverables.length).toBe(2);
  });
});
