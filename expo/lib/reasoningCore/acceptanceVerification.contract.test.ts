/**
 * AUN1 Section 19 — Acceptance Verification contract test.
 */
import { describe, test, expect } from "bun:test";
import { verifyAcceptance, summarizeAcceptance } from "./acceptanceVerification";
import type { RequirementChecklist } from "./types";

function checklist(items: RequirementChecklist["items"]): RequirementChecklist {
  return { requestId: "r1", items, emptyChecklistWarning: false, createdAt: Date.now(), updatedAt: Date.now() };
}

describe("Section 19 — Acceptance Verification", () => {
  test("all items matched by touched files -> accepted", () => {
    const c = checklist([
      { id: "1", description: "add login screen", kind: "deliverable", status: "implemented", droppedReason: null, sourcePhase: "understanding" },
    ]);
    const verdict = verifyAcceptance(c, ["src/screens/login.tsx"], [], true);
    expect(verdict.overall).toBe("accepted");
    expect(verdict.itemResults[0].status).toBe("verified");
  });

  test("a missing deliverable with no matching touched file -> incomplete, overall partially_accepted, never accepted just because build passed", () => {
    const c = checklist([
      { id: "1", description: "add login screen", kind: "deliverable", status: "pending", droppedReason: null, sourcePhase: "understanding" },
      { id: "2", description: "add settings screen", kind: "deliverable", status: "pending", droppedReason: null, sourcePhase: "understanding" },
    ]);
    const verdict = verifyAcceptance(c, ["src/screens/login.tsx"], [], true);
    expect(verdict.overall).toBe("partially_accepted");
    expect(verdict.itemResults.find((r) => r.itemId === "2")?.status).toBe("incomplete");
  });

  test("a violated prohibition -> rejected", () => {
    const c = checklist([
      { id: "1", description: "do not touch payment module", kind: "prohibition", status: "pending", droppedReason: null, sourcePhase: "understanding" },
    ]);
    const verdict = verifyAcceptance(c, ["src/payment/checkout.tsx"], [], true);
    expect(verdict.overall).toBe("rejected");
    expect(verdict.itemResults[0].status).toBe("violated");
  });

  test("unrequested file changes outside likelyProjectAreas are always surfaced, never silently absorbed into accepted", () => {
    const c = checklist([
      { id: "1", description: "add login screen", kind: "deliverable", status: "pending", droppedReason: null, sourcePhase: "understanding" },
    ]);
    const verdict = verifyAcceptance(c, ["src/screens/login.tsx", "src/unrelated/random.ts"], ["screens"], true);
    expect(verdict.unrequestedChanges).toEqual(["src/unrelated/random.ts"]);
    expect(verdict.overall).toBe("partially_accepted");
  });

  test("a dropped item with a reason is treated as resolved, not a gap", () => {
    const c = checklist([
      { id: "1", description: "add dark mode", kind: "deliverable", status: "dropped", droppedReason: "out of scope for this request", sourcePhase: "understanding" },
    ]);
    const verdict = verifyAcceptance(c, [], [], true);
    expect(verdict.overall).toBe("accepted");
    expect(verdict.itemResults[0].status).toBe("verified");
  });

  test("no checklist at all degrades honestly to build-status-only, never claims requirement-level verification", () => {
    const verdict = verifyAcceptance(null, ["src/x.ts"], [], true);
    expect(verdict.itemResults).toEqual([]);
    expect(verdict.overall).toBe("partially_accepted");
    const failedVerdict = verifyAcceptance(null, [], [], false);
    expect(failedVerdict.overall).toBe("rejected");
  });

  test("summarizeAcceptance never emits a bare boolean-style label", () => {
    const c = checklist([
      { id: "1", description: "add login screen", kind: "deliverable", status: "pending", droppedReason: null, sourcePhase: "understanding" },
    ]);
    const verdict = verifyAcceptance(c, [], [], true);
    const summary = summarizeAcceptance(verdict);
    expect(summary).toContain("of 1 completed");
    expect(summary.toLowerCase()).not.toBe("true");
    expect(summary.toLowerCase()).not.toBe("false");
  });

  test("compiling clean alone is NOT sufficient for accepted -- missing a deliverable yields partially_accepted even with buildPassed=true", () => {
    const c = checklist([
      { id: "1", description: "add referral program feature", kind: "deliverable", status: "pending", droppedReason: null, sourcePhase: "understanding" },
    ]);
    const verdict = verifyAcceptance(c, ["src/unrelated/other.ts"], [], true);
    expect(verdict.overall).not.toBe("accepted");
  });
});
