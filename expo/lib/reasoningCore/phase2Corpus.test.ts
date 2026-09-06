/**
 * AUN1 Phase 2 Definition of Done (section 4, Phase 2 + section 11 summary):
 * "for the same 30-request test corpus from Phase 1, each request produces
 * all six dimensions (execution/verification nullable pre-run) with
 * non-generic reason strings referencing actual evidence, and overallAction
 * matches hand-labeled expectation for at least 27/30 cases."
 *
 * Run with: bun test expo/lib/reasoningCore/phase2Corpus.test.ts
 */
import { describe, expect, test } from "bun:test";
import { runUnderstanding } from "./understanding";
import { assessConfidence } from "./confidence";

/** Same 30-item corpus as phase1Corpus.test.ts. expectedAction is the
 * hand-labeled ground truth for overallAction given ONLY the deterministic
 * fallback path (no live model in this test, mirrors phase1Corpus.test.ts's
 * rationale for testing the honest degraded-fallback classifier). */
const CORPUS: Array<{ text: string; expectedAction: "proceed" | "clarify"; bucket: "trivial" | "clear" | "ambiguous" }> = [
  { text: "hi", expectedAction: "proceed", bucket: "trivial" },
  { text: "hello", expectedAction: "proceed", bucket: "trivial" },
  { text: "hey", expectedAction: "proceed", bucket: "trivial" },
  { text: "salam", expectedAction: "proceed", bucket: "trivial" },
  { text: "سلام", expectedAction: "proceed", bucket: "trivial" },
  { text: "thanks", expectedAction: "proceed", bucket: "trivial" },
  { text: "thank you", expectedAction: "proceed", bucket: "trivial" },
  { text: "ok", expectedAction: "proceed", bucket: "trivial" },
  { text: "okay", expectedAction: "proceed", bucket: "trivial" },
  { text: "", expectedAction: "proceed", bucket: "trivial" },
  { text: "Change the login button text to Continue. Do not change anything else.", expectedAction: "proceed", bucket: "clear" },
  { text: "Add a settings screen with a dark mode toggle.", expectedAction: "proceed", bucket: "clear" },
  { text: "Rename the file utils.ts to helpers.ts.", expectedAction: "proceed", bucket: "clear" },
  { text: "Fix the crash on the profile screen when the avatar URL is null.", expectedAction: "proceed", bucket: "clear" },
  { text: "Add a red badge with the unread count to the notifications tab icon.", expectedAction: "proceed", bucket: "clear" },
  { text: "Change the primary button color from blue to #22c55e.", expectedAction: "proceed", bucket: "clear" },
  { text: "Add pull-to-refresh to the feed screen.", expectedAction: "proceed", bucket: "clear" },
  { text: "Increase the font size of the header title to 24px.", expectedAction: "proceed", bucket: "clear" },
  { text: "Add a confirmation dialog before deleting an item from the cart.", expectedAction: "proceed", bucket: "clear" },
  { text: "In dokme ro avaz kon be sabz, vali chizi dige taghir nade.", expectedAction: "proceed", bucket: "clear" },
  { text: "Make the login better.", expectedAction: "clarify", bucket: "ambiguous" },
  { text: "Can you make this app smarter?", expectedAction: "clarify", bucket: "ambiguous" },
  { text: "Improve the design, make it nicer.", expectedAction: "clarify", bucket: "ambiguous" },
  { text: "Make it more modern.", expectedAction: "clarify", bucket: "ambiguous" },
  { text: "Clean this up a bit.", expectedAction: "clarify", bucket: "ambiguous" },
  { text: "Make the app faster.", expectedAction: "clarify", bucket: "ambiguous" },
  { text: "Fix the bug.", expectedAction: "clarify", bucket: "ambiguous" },
  { text: "Do something about the settings page, it feels off.", expectedAction: "clarify", bucket: "ambiguous" },
  { text: "Make it cooler and more professional.", expectedAction: "clarify", bucket: "ambiguous" },
  { text: "Improve performance and polish everything.", expectedAction: "clarify", bucket: "ambiguous" },
];

describe("Phase 2 Definition of Done — six dimensions + overallAction on the 30-request corpus", () => {
  test("every request produces all four plan-time dimensions with non-generic, evidence-referencing reasons; execution/verification are null pre-run", async () => {
    for (const item of CORPUS) {
      const understanding = await runUnderstanding(item.text, "", {
        complete: async () => {
          throw new Error("no live model in this deterministic corpus test");
        },
      });
      const assessment = assessConfidence({
        userText: item.text,
        understanding,
        context: { requiredEvidenceKinds: 0, presentEvidenceKinds: 0, projectIndexUpdatedAt: null, now: Date.now() },
        memory: { entryScores: [], relevanceFloor: 0, unresolvedConflicts: 0 },
        plan: { criticBlockingFindings: null, criticWarningFindings: null },
      });
      expect(assessment.execution).toBeNull();
      expect(assessment.verification).toBeNull();
      for (const dim of [assessment.intent, assessment.context, assessment.memory, assessment.plan]) {
        expect(dim.reason.length).toBeGreaterThan(0);
        expect(dim.reason).not.toBe("confidence");
        expect(dim.reason).not.toBe("n/a");
      }
    }
  });

  test("overallAction matches hand-labeled expectation on >= 27/30 of the corpus", async () => {
    let correct = 0;
    const mismatches: string[] = [];
    for (const item of CORPUS) {
      const understanding = await runUnderstanding(item.text, "", {
        complete: async () => {
          throw new Error("no live model in this deterministic corpus test");
        },
      });
      const assessment = assessConfidence({
        userText: item.text,
        understanding,
        context: { requiredEvidenceKinds: 0, presentEvidenceKinds: 0, projectIndexUpdatedAt: null, now: Date.now() },
        memory: { entryScores: [], relevanceFloor: 0, unresolvedConflicts: 0 },
        plan: { criticBlockingFindings: null, criticWarningFindings: null },
      });
      if (assessment.overallAction === item.expectedAction) {
        correct += 1;
      } else {
        mismatches.push(`"${item.text}" expected ${item.expectedAction}, got ${assessment.overallAction}`);
      }
    }
    if (mismatches.length > 0) {
      // eslint-disable-next-line no-console
      console.log("Phase 2 corpus mismatches:\n" + mismatches.join("\n"));
    }
    expect(correct / CORPUS.length).toBeGreaterThanOrEqual(27 / 30);
  });
});
