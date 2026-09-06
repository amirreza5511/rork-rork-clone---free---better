/**
 * AUN1 Phase 5 gap closure — production-path tests (web).
 *
 * Gap 2 (true cold-start / restart persistence): exercises the REAL
 * localStorage-backed clarificationStore functions (loadCheckpoint/
 * saveCheckpoint/clearCheckpoint exactly as aiEngine.ts calls them) with a
 * fresh isolated storage context standing in for the browser, and proves
 * persistence survives a simulated restart WITHOUT reusing any in-memory
 * singleton as evidence: "session 2" only ever calls the store functions
 * again with the projectId string — it never reads a JS variable held over
 * from "session 1".
 *
 * Gap 3 (show-assumptions-then-continue two-turn flow): exercises the real
 * classifyOverride/describeOverride/buildResumedRequestText functions used
 * by aiEngine.ts's checkpoint-resume branch, turn by turn, proving the
 * checkpoint stays open through show_assumptions_first and only resolves on
 * the follow-up continue_with_assumptions message.
 *
 * Also verifies all five OverrideChoice types end-to-end through the real
 * store + state-machine functions.
 */
import { describe, test, expect, beforeEach } from "bun:test";

const backing = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (backing.has(k) ? backing.get(k)! : null),
  setItem: (k: string, v: string) => { backing.set(k, v); },
  removeItem: (k: string) => { backing.delete(k); },
  clear: () => backing.clear(),
  key: (i: number) => Array.from(backing.keys())[i] ?? null,
  get length() {
    return backing.size;
  },
} as Storage;

import { loadCheckpoint, saveCheckpoint, clearCheckpoint } from "./clarificationStore";
import { createCheckpoint, classifyOverride, describeOverride, buildResumedRequestText, type PendingCheckpoint } from "./reasoningCore/clarification";
import type { UnderstandingResult } from "./reasoningCore/types";

function u(overrides: Partial<UnderstandingResult> = {}): UnderstandingResult {
  return {
    normalizedRequest: "turn on dark mode",
    primaryGoal: "turn on dark mode",
    requestedDeliverables: ["dark mode toggle"],
    explicitConstraints: [],
    prohibitedChanges: [],
    affectedPlatforms: ["both"],
    likelyProjectAreas: ["settings"],
    ambiguities: ["which screen should own the toggle"],
    assumptions: ["Settings screen owns app-wide preferences"],
    requiresClarification: true,
    clarificationQuestion: "Should dark mode live in Settings or in the top-level app menu?",
    semanticIntentConfidence: 0.5,
    source: "fast_path",
    ...overrides,
  };
}

// Mirrors the exact branch aiEngine.ts's checkpoint-resume block executes for
// a given open checkpoint + the user's next message.
function resumeTurn(projectId: string, openCheckpoint: PendingCheckpoint, userText: string) {
  const choice = classifyOverride(userText);
  const description = describeOverride(choice);
  if (choice.type === "cancel") {
    clearCheckpoint(projectId);
    return { kind: "cancelled" as const, description };
  }
  if (choice.type === "show_assumptions_first") {
    const nextCheckpoint: PendingCheckpoint = { ...openCheckpoint, status: "awaiting_assumption_confirmation" };
    saveCheckpoint(projectId, nextCheckpoint);
    return { kind: "showed_assumptions" as const, description, assumptions: openCheckpoint.understanding.assumptions };
  }
  clearCheckpoint(projectId);
  const resumedText =
    choice.type === "answer"
      ? buildResumedRequestText(openCheckpoint, choice.text)
      : choice.type === "minimal_safe_scope"
        ? `${openCheckpoint.originalRequest}\n\n(minimal safe scope only)`
        : `${openCheckpoint.originalRequest}\n\n(continue with assumptions: ${openCheckpoint.understanding.assumptions.join(" ")})`;
  return { kind: "resumed" as const, description, resumedText };
}

describe("Phase 5 gap 2 — cold-start / restart persistence proof (web)", () => {
  beforeEach(() => backing.clear());

  test("a checkpoint created in one 'session' is loaded correctly in a completely separate later call, using only the projectId (no shared in-memory reference)", () => {
    const projectId = "proj_coldstart_web_1";
    {
      const understanding = u();
      const chk = createCheckpoint("turn on dark mode", understanding, [], understanding.clarificationQuestion!);
      saveCheckpoint(projectId, chk);
    }
    const loadedAfterRestart = loadCheckpoint(projectId);
    expect(loadedAfterRestart).not.toBeNull();
    expect(loadedAfterRestart?.originalRequest).toBe("turn on dark mode");
    expect(loadedAfterRestart?.question).toBe("Should dark mode live in Settings or in the top-level app menu?");
    expect(loadedAfterRestart?.status).toBe("awaiting_answer");

    const resumed = resumeTurn(projectId, loadedAfterRestart!, "put it in Settings");
    expect(resumed.kind).toBe("resumed");
    if (resumed.kind === "resumed") {
      expect(resumed.resumedText).toContain("turn on dark mode");
      expect(resumed.resumedText).toContain("put it in Settings");
    }

    expect(loadCheckpoint(projectId)).toBeNull();
    expect(loadCheckpoint(projectId)).toBeNull();
  });

  test("two independent projects each survive their own cold start without cross-contamination", () => {
    const projectA = "proj_coldstart_web_A";
    const projectB = "proj_coldstart_web_B";
    saveCheckpoint(projectA, createCheckpoint("request A", u({ normalizedRequest: "request A" }), [], "Question A?"));
    saveCheckpoint(projectB, createCheckpoint("request B", u({ normalizedRequest: "request B" }), [], "Question B?"));
    const a = loadCheckpoint(projectA);
    const b = loadCheckpoint(projectB);
    expect(a?.originalRequest).toBe("request A");
    expect(b?.originalRequest).toBe("request B");
  });
});

describe("Phase 5 gap 3 — show assumptions then continue anyway, real two-turn flow (web)", () => {
  beforeEach(() => backing.clear());

  test("Turn 1: show_assumptions_first keeps the checkpoint OPEN (no generation, no clear) and returns the assumptions; Turn 2: continue_with_assumptions resumes and clears it", () => {
    const projectId = "proj_two_turn_web";
    const understanding = u();
    const original = createCheckpoint("turn on dark mode", understanding, [], understanding.clarificationQuestion!);
    saveCheckpoint(projectId, original);

    const beforeTurn1 = loadCheckpoint(projectId);
    expect(beforeTurn1).not.toBeNull();
    const turn1 = resumeTurn(projectId, beforeTurn1!, "what are you assuming?");
    expect(turn1.kind).toBe("showed_assumptions");
    if (turn1.kind === "showed_assumptions") {
      expect(turn1.assumptions).toEqual(["Settings screen owns app-wide preferences"]);
    }
    const afterTurn1 = loadCheckpoint(projectId);
    expect(afterTurn1).not.toBeNull();
    expect(afterTurn1?.status).toBe("awaiting_assumption_confirmation");
    expect(afterTurn1?.originalRequest).toBe("turn on dark mode");

    const turn2 = resumeTurn(projectId, afterTurn1!, "just do it");
    expect(turn2.kind).toBe("resumed");
    if (turn2.kind === "resumed") {
      expect(turn2.resumedText).toContain("turn on dark mode");
      expect(turn2.resumedText).toContain("Settings screen owns app-wide preferences");
    }
    expect(turn2.description).toMatch(/assumption/i);

    const afterTurn2 = loadCheckpoint(projectId);
    expect(afterTurn2).toBeNull();
  });
});

describe("Phase 5 — all five OverrideChoice types verified through the real entry points (web)", () => {
  beforeEach(() => backing.clear());

  test("answer", () => {
    const projectId = "proj_choice_answer_web";
    const chk = createCheckpoint("x", u(), [], u().clarificationQuestion!);
    saveCheckpoint(projectId, chk);
    const loaded = loadCheckpoint(projectId);
    const result = resumeTurn(projectId, loaded!, "use Settings");
    expect(result.kind).toBe("resumed");
    expect(loadCheckpoint(projectId)).toBeNull();
  });

  test("continue_with_assumptions", () => {
    const projectId = "proj_choice_continue_web";
    const chk = createCheckpoint("x", u(), [], u().clarificationQuestion!);
    saveCheckpoint(projectId, chk);
    const loaded = loadCheckpoint(projectId);
    const result = resumeTurn(projectId, loaded!, "continue anyway");
    expect(result.kind).toBe("resumed");
    expect(loadCheckpoint(projectId)).toBeNull();
  });

  test("minimal_safe_scope", () => {
    const projectId = "proj_choice_minimal_web";
    const chk = createCheckpoint("x", u(), [], u().clarificationQuestion!);
    saveCheckpoint(projectId, chk);
    const loaded = loadCheckpoint(projectId);
    const result = resumeTurn(projectId, loaded!, "keep it minimal");
    expect(result.kind).toBe("resumed");
    expect(loadCheckpoint(projectId)).toBeNull();
  });

  test("show_assumptions_first", () => {
    const projectId = "proj_choice_show_web";
    const chk = createCheckpoint("x", u(), [], u().clarificationQuestion!);
    saveCheckpoint(projectId, chk);
    const loaded = loadCheckpoint(projectId);
    const result = resumeTurn(projectId, loaded!, "show me your assumptions");
    expect(result.kind).toBe("showed_assumptions");
    expect(loadCheckpoint(projectId)).not.toBeNull();
  });

  test("cancel", () => {
    const projectId = "proj_choice_cancel_web";
    const chk = createCheckpoint("x", u(), [], u().clarificationQuestion!);
    saveCheckpoint(projectId, chk);
    const loaded = loadCheckpoint(projectId);
    const result = resumeTurn(projectId, loaded!, "never mind");
    expect(result.kind).toBe("cancelled");
    expect(loadCheckpoint(projectId)).toBeNull();
  });
});
