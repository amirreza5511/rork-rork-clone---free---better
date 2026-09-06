/**
 * AUN1 Phase 1 Definition of Done (section 4, Phase 1 + section 11 summary):
 * "for a fixed labeled test corpus (at least 30 requests: 10 trivial, 10
 * clear, 10 ambiguous), classification of 'requires clarification' matches
 * hand-labeled expectation >= 90%, and trivial requests measurably make 0
 * extra model calls in the actual pipeline (verified via call-count
 * assertion, not inspection)."
 *
 * Run with: bun test expo/lib/reasoningCore/phase1Corpus.test.ts
 */
import { describe, expect, test } from "bun:test";
import { runUnderstanding } from "./understanding";

/** Hand-labeled corpus. expectClarification is the ground truth a human
 * reviewer assigned before running any code. */
const CORPUS: Array<{ text: string; expectClarification: boolean; bucket: "trivial" | "clear" | "ambiguous" }> = [
  // 10 trivial — never require clarification, never call the model
  { text: "hi", expectClarification: false, bucket: "trivial" },
  { text: "hello", expectClarification: false, bucket: "trivial" },
  { text: "hey", expectClarification: false, bucket: "trivial" },
  { text: "salam", expectClarification: false, bucket: "trivial" },
  { text: "سلام", expectClarification: false, bucket: "trivial" },
  { text: "thanks", expectClarification: false, bucket: "trivial" },
  { text: "thank you", expectClarification: false, bucket: "trivial" },
  { text: "ok", expectClarification: false, bucket: "trivial" },
  { text: "okay", expectClarification: false, bucket: "trivial" },
  { text: "", expectClarification: false, bucket: "trivial" },
  // 10 clear — unambiguous, concrete, single interpretation
  { text: "Change the login button text to Continue. Do not change anything else.", expectClarification: false, bucket: "clear" },
  { text: "Add a settings screen with a dark mode toggle.", expectClarification: false, bucket: "clear" },
  { text: "Rename the file utils.ts to helpers.ts.", expectClarification: false, bucket: "clear" },
  { text: "Fix the crash on the profile screen when the avatar URL is null.", expectClarification: false, bucket: "clear" },
  { text: "Add a red badge with the unread count to the notifications tab icon.", expectClarification: false, bucket: "clear" },
  { text: "Change the primary button color from blue to #22c55e.", expectClarification: false, bucket: "clear" },
  { text: "Add pull-to-refresh to the feed screen.", expectClarification: false, bucket: "clear" },
  { text: "Increase the font size of the header title to 24px.", expectClarification: false, bucket: "clear" },
  { text: "Add a confirmation dialog before deleting an item from the cart.", expectClarification: false, bucket: "clear" },
  { text: "In dokme ro avaz kon be sabz, vali chizi dige taghir nade.", expectClarification: false, bucket: "clear" },
  // 10 ambiguous — genuinely underspecified, need one targeted question
  { text: "Make the login better.", expectClarification: true, bucket: "ambiguous" },
  { text: "Can you make this app smarter?", expectClarification: true, bucket: "ambiguous" },
  { text: "Improve the design, make it nicer.", expectClarification: true, bucket: "ambiguous" },
  { text: "Make it more modern.", expectClarification: true, bucket: "ambiguous" },
  { text: "Clean this up a bit.", expectClarification: true, bucket: "ambiguous" },
  { text: "Make the app faster.", expectClarification: true, bucket: "ambiguous" },
  { text: "Fix the bug.", expectClarification: true, bucket: "ambiguous" },
  { text: "Do something about the settings page, it feels off.", expectClarification: true, bucket: "ambiguous" },
  { text: "Make it cooler and more professional.", expectClarification: true, bucket: "ambiguous" },
  { text: "Improve performance and polish everything.", expectClarification: true, bucket: "ambiguous" },
];

describe("Phase 1 Definition of Done — 30-request labeled corpus", () => {
  test("corpus has exactly 30 items: 10 trivial, 10 clear, 10 ambiguous", () => {
    expect(CORPUS.length).toBe(30);
    expect(CORPUS.filter((c) => c.bucket === "trivial").length).toBe(10);
    expect(CORPUS.filter((c) => c.bucket === "clear").length).toBe(10);
    expect(CORPUS.filter((c) => c.bucket === "ambiguous").length).toBe(10);
  });

  test("trivial requests make 0 model calls in the real runUnderstanding entry point", async () => {
    let calls = 0;
    for (const item of CORPUS.filter((c) => c.bucket === "trivial")) {
      await runUnderstanding(item.text, "", {
        complete: async () => {
          calls += 1;
          return "{}";
        },
      });
    }
    expect(calls).toBe(0);
  });

  test("requiresClarification matches hand-labeled expectation on >= 90% of the 30-request corpus (deterministic path — no live model, mirrors the honest degraded-fallback classifier the pipeline falls back to)", async () => {
    let correct = 0;
    const mismatches: string[] = [];
    for (const item of CORPUS) {
      // No model transport injected here on purpose: this exercises exactly
      // the deterministic fast-path + degraded-fallback classification logic
      // (fastSignals -> requiresClarification), which is what every request
      // gets when a model call isn't available/needed — the same logic a
      // live model call only ever supplements, never replaces, for the
      // ambiguity signal itself.
      const result = await runUnderstanding(item.text, "", {
        complete: async () => {
          throw new Error("no live model in this deterministic corpus test");
        },
      });
      const got = result.requiresClarification;
      if (got === item.expectClarification) {
        correct += 1;
      } else {
        mismatches.push(`"${item.text}" expected requiresClarification=${item.expectClarification}, got ${got}`);
      }
    }
    if (mismatches.length > 0) {
      // eslint-disable-next-line no-console
      console.log("Phase 1 corpus mismatches:\n" + mismatches.join("\n"));
    }
    expect(correct / CORPUS.length).toBeGreaterThanOrEqual(0.9);
  });
});
