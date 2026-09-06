import { describe, expect, it, beforeEach } from "vitest";

import {
  evaluateMission,
  resolveMissionOutcome,
  storePendingMission,
  getPendingMission,
  clearPendingMission,
  isPendingConfirmation,
} from "@/lib/missionController";
import { emptyProjectMemory, addManualEntry, recordRejection, type ProjectMemory } from "@/lib/projectMemory";

// Cross-platform contract: the Expo mission controller must produce the same
// decisions as the web one for the same inputs — proves parity with an
// executable test instead of relying on manually mirroring the code.
import * as expoMission from "../../../expo/lib/missionController";

function memWith(build: (m: ProjectMemory) => ProjectMemory): ProjectMemory {
  return build(emptyProjectMemory("test-project"));
}

function toExpoMemory(mem: ProjectMemory): { projectId: string; entries: { section: string; text: string }[]; updatedAt: number } {
  return {
    projectId: mem.projectId,
    entries: mem.entries.map((e) => ({ section: e.section, text: e.text })),
    updatedAt: mem.updatedAt,
  };
}

describe("missionController.evaluateMission", () => {
  it("1) proceeds immediately on a trivial greeting", () => {
    const v = evaluateMission("hey", emptyProjectMemory("p"));
    expect(v.decision).toBe("proceed");
    expect(v.selectedExecutionPath).toBe("direct_reply");
    expect(v.userMessage).toBe("");
  });

  it("2) reuses a request already solved in project memory", () => {
    const mem = memWith((m) => addManualEntry(m, "features", "Added a dark mode toggle to settings screen"));
    const v = evaluateMission("Add a dark mode toggle to the settings screen", mem);
    expect(v.decision).toBe("reuse");
    expect(v.reusedItem).toBeTruthy();
    expect(v.userMessage.length).toBeGreaterThan(0);
    expect(v.allowModelCall).toBe(false);
    expect(v.holdForConfirmation).toBe(false);
  });

  it("3) selects a minimal patch path for a small UI text change", () => {
    const v = evaluateMission("Change the button text on the homepage from Buy Now to Get Started", emptyProjectMemory("p"));
    expect(v.decision).toBe("reduce_scope");
    expect(v.selectedExecutionPath).toBe("minimal_patch");
    expect(v.holdForConfirmation).toBe(false);
    expect(resolveMissionOutcome(v).shortCircuit).toBe(false);
  });

  it("4) proceeds through full planning for a large multi-feature request", () => {
    const v = evaluateMission(
      "Rebuild the entire dashboard with a new database schema and a full app redesign, and also add a shop and a game",
      emptyProjectMemory("p"),
    );
    expect(v.decision).toBe("proceed");
    expect(v.estimatedEffort).toBe("complex");
    expect(v.selectedExecutionPath).toBe("full_planning");
  });

  it("does NOT reject a bare audit/investigate/review/architecture/refactor request with no recorded purpose (uncertain -> proceed)", () => {
    const v = evaluateMission("Please audit the entire codebase architecture and refactor it", emptyProjectMemory("p"));
    expect(v.decision).toBe("proceed");
  });

  it("does NOT reject a bare audit/refactor request even WITH a recorded purpose, when there's no scope-drift phrasing", () => {
    const mem = memWith((m) => addManualEntry(m, "purpose", "A recipe sharing app for home cooks"));
    const v = evaluateMission("Can you review the architecture and refactor the data layer?", mem);
    expect(v.decision).toBe("proceed");
  });

  it("5) rejects only when cleanup/refactor is bundled AND demonstrably unrelated to the recorded purpose", () => {
    const mem = memWith((m) => addManualEntry(m, "purpose", "A recipe sharing app for home cooks"));
    const v = evaluateMission(
      "Add a checkout button to the product page, and while you're at it also refactor everything in the codebase",
      mem,
    );
    expect(v.decision).toBe("reject_low_value");
    expect(v.holdForConfirmation).toBe(true);
    expect(v.userMessage.length).toBeGreaterThan(0);
    expect(resolveMissionOutcome(v).shortCircuit).toBe(true);
  });

  it("6) implements a real cheaper_path decision when a moderately related feature already exists", () => {
    const mem = memWith((m) => addManualEntry(m, "features", "Added a Stripe-powered payment checkout flow"));
    const v = evaluateMission("Build my own custom payment checkout from scratch", mem);
    expect(v.decision).toBe("cheaper_path");
    expect(v.selectedExecutionPath).toBe("minimal_patch");
    expect(v.reusedItem).toBeTruthy();
    expect(resolveMissionOutcome(v).shortCircuit).toBe(false);
  });

  it("cheaper_path does not fire when there's nothing moderately related", () => {
    const v = evaluateMission("Build my own custom analytics engine from scratch", emptyProjectMemory("p"));
    expect(v.decision).not.toBe("cheaper_path");
  });

  it("7) blocked/reject_low_value are HELD and resumed later via the pending-decision flow, without rewriting the request", () => {
    const mem = memWith((m) => recordRejection(m, "Using a purple gradient theme"));
    const blocked = evaluateMission("Use a purple gradient theme for the whole app", mem);
    expect(blocked.decision).toBe("blocked");
    expect(blocked.holdForConfirmation).toBe(true);
    expect(resolveMissionOutcome(blocked).shortCircuit).toBe(true);

    const projectId = "pending-project";
    storePendingMission(projectId, "Use a purple gradient theme for the whole app", blocked);
    const stored = getPendingMission(projectId);
    expect(stored?.originalText).toBe("Use a purple gradient theme for the whole app");

    expect(isPendingConfirmation("do it anyway")).toBe(true);
    expect(isPendingConfirmation("yes, do it anyway")).toBe(true);
    expect(isPendingConfirmation("what's the weather today")).toBe(false);

    // Caller resumes with pending.originalText, NOT the confirmation text itself.
    clearPendingMission(projectId);
    expect(getPendingMission(projectId)).toBeNull();
  });

  it("8) returns proceed (never mutates/blocks) for an ordinary standard request so existing builds keep working", () => {
    const v = evaluateMission("Add a contact form to the about page", emptyProjectMemory("p"));
    expect(v.decision).toBe("proceed");
    expect(v.allowModelCall).toBe(true);
    expect(resolveMissionOutcome(v).shortCircuit).toBe(false);
  });

  it("never returns an empty userMessage for a non-proceed decision", () => {
    const mem = memWith((m) => recordRejection(m, "Switching to a subscription pricing model"));
    const v = evaluateMission("Switch the app to a subscription pricing model", mem);
    expect(v.decision).not.toBe("proceed");
    expect(v.userMessage.length).toBeGreaterThan(0);
  });
});

describe("resolveMissionOutcome (production-flow integration)", () => {
  it("proceed reaches the build pipeline (no short-circuit)", () => {
    const v = evaluateMission("Add a contact form to the about page", emptyProjectMemory("p"));
    const outcome = resolveMissionOutcome(v);
    expect(outcome.shortCircuit).toBe(false);
    expect(outcome.proceedWithPath).toBe("standard_build");
  });

  it("reuse skips expensive generation entirely", () => {
    const mem = memWith((m) => addManualEntry(m, "features", "Added a dark mode toggle to settings screen"));
    const v = evaluateMission("Add a dark mode toggle to the settings screen", mem);
    expect(resolveMissionOutcome(v).shortCircuit).toBe(true);
  });

  it("reduce_scope selects the minimal path and still reaches generation", () => {
    const v = evaluateMission("Change the button text on the homepage from Buy Now to Get Started", emptyProjectMemory("p"));
    const outcome = resolveMissionOutcome(v);
    expect(outcome.shortCircuit).toBe(false);
    expect(outcome.proceedWithPath).toBe("minimal_patch");
  });

  it("cheaper_path selects the cheaper path and still reaches generation", () => {
    const mem = memWith((m) => addManualEntry(m, "features", "Added a Stripe-powered payment checkout flow"));
    const v = evaluateMission("Build my own custom payment checkout from scratch", mem);
    const outcome = resolveMissionOutcome(v);
    expect(outcome.shortCircuit).toBe(false);
    expect(outcome.proceedWithPath).toBe("minimal_patch");
  });

  it("blocked/rejected requests do not start generation until confirmed", () => {
    const mem = memWith((m) => recordRejection(m, "Using a purple gradient theme"));
    const v = evaluateMission("Use a purple gradient theme for the whole app", mem);
    expect(resolveMissionOutcome(v).shortCircuit).toBe(true);
  });

  it("a later user override resumes the held request end-to-end (store -> confirm -> resume)", () => {
    const projectId = "resume-flow-project";
    clearPendingMission(projectId);
    const mem = memWith((m) => recordRejection(m, "Using a purple gradient theme"));
    const original = "Use a purple gradient theme for the whole app";
    const held = evaluateMission(original, mem);
    expect(resolveMissionOutcome(held).shortCircuit).toBe(true);
    storePendingMission(projectId, original, held);

    // Later message: a short confirmation, NOT a rewritten request.
    const laterMessage = "do it anyway";
    const pending = getPendingMission(projectId);
    expect(pending).not.toBeNull();
    expect(isPendingConfirmation(laterMessage)).toBe(true);

    // The caller resumes with pending.originalText — exactly the flow
    // Workspace.tsx/buildEngine.ts implement.
    const resumedText = pending!.originalText;
    expect(resumedText).toBe(original);
    clearPendingMission(projectId);
    expect(getPendingMission(projectId)).toBeNull();
  });
});

describe("web/expo mission controller contract parity", () => {
  const scenarios: { name: string; text: string; mem: ProjectMemory }[] = [
    { name: "trivial", text: "hey", mem: emptyProjectMemory("p") },
    {
      name: "reuse",
      text: "Add a dark mode toggle to the settings screen",
      mem: memWith((m) => addManualEntry(m, "features", "Added a dark mode toggle to settings screen")),
    },
    { name: "reduce_scope", text: "Change the button text on the homepage from Buy Now to Get Started", mem: emptyProjectMemory("p") },
    {
      name: "big_build",
      text: "Rebuild the entire dashboard with a new database schema and a full app redesign, and also add a shop and a game",
      mem: emptyProjectMemory("p"),
    },
    {
      name: "cheaper_path",
      text: "Build my own custom payment checkout from scratch",
      mem: memWith((m) => addManualEntry(m, "features", "Added a Stripe-powered payment checkout flow")),
    },
    {
      name: "bare_audit_no_purpose",
      text: "Please audit the entire codebase architecture and refactor it",
      mem: emptyProjectMemory("p"),
    },
    {
      name: "scope_drift_unrelated",
      text: "Add a checkout button to the product page, and while you're at it also refactor everything in the codebase",
      mem: memWith((m) => addManualEntry(m, "purpose", "A recipe sharing app for home cooks")),
    },
    {
      name: "blocked",
      text: "Use a purple gradient theme for the whole app",
      mem: memWith((m) => recordRejection(m, "Using a purple gradient theme")),
    },
    { name: "standard", text: "Add a contact form to the about page", mem: emptyProjectMemory("p") },
  ];

  it.each(scenarios)("$name: web and expo agree", ({ text, mem }) => {
    const webVerdict = evaluateMission(text, mem);
    const expoVerdict = expoMission.evaluateMission(text, toExpoMemory(mem) as never);
    expect(expoVerdict.decision).toBe(webVerdict.decision);
    expect(expoVerdict.selectedExecutionPath).toBe(webVerdict.selectedExecutionPath);
    expect(expoVerdict.holdForConfirmation).toBe(webVerdict.holdForConfirmation);
  });
});
