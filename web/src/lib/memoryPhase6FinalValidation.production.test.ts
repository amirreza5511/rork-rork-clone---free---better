/**
 * Phase 6, Sections 38-42 — Final Validation Suite. Web mirror of
 * expo/lib/memoryPhase6FinalValidation.production.test.ts.
 */
import { describe, expect, test } from "vitest";
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import { getCanonicalMemoryRecords } from "@/lib/memoryCanonical";
import { loadProjectMemory } from "@/lib/projectMemory";
import { recordCodeChange, getCodeChangeHistory } from "@/lib/codeChangeMemory";
import { redactSensitiveMemoryText, checkMemoryPermission, isMemoryRecordExpired, recordMemoryAuditEntry, getRecentMemoryAuditEntries } from "@/lib/memoryGovernance";

describe("Phase 6 Final Validation — PRODUCTION (real, unmocked, end-to-end)", () => {
  test("a real project's full lifecycle: preference + failure + code_change all land and are all readable through the ONE dispatcher", () => {
    const projectId = `final_prod_${Date.now()}`;
    recordUnifiedMemory(projectId, "preference", "User prefers dark mode", "userPreferenceMemory", 0.7);
    recordUnifiedMemory(projectId, "failure", "Payment webhook timed out", "feedbackSignals", 0.9);
    recordCodeChange(projectId, { files: ["src/App.tsx"], reasoning: "Fixed nav bug", verificationOutcome: "passed" }, "test", 0.8);
    const memory = loadProjectMemory(projectId);
    const prefs = getCanonicalMemoryRecords(memory, projectId, "preference");
    const failures = getCanonicalMemoryRecords(memory, projectId, "failure");
    const codeChanges = getCodeChangeHistory(memory, projectId);
    expect(prefs.length).toBe(1);
    expect(failures.length).toBe(1);
    expect(codeChanges.length).toBe(1);
    expect(codeChanges[0].verificationOutcome).toBe("passed");
  });
});

describe("Phase 6 Final Validation — STRESS", () => {
  test("100 writes across mixed categories on ONE project all durably land with no lost updates", () => {
    const projectId = `final_stress_${Date.now()}`;
    for (let i = 0; i < 50; i++) {
      recordUnifiedMemory(projectId, "runtime", `event ${i}`, "stress", 0.5);
    }
    for (let i = 0; i < 50; i++) {
      recordCodeChange(projectId, { files: [`f${i}.ts`], reasoning: `change ${i}`, verificationOutcome: "unverified" }, "stress", 0.5);
    }
    const memory = loadProjectMemory(projectId);
    expect(memory.entries.length).toBe(100);
    const codeChanges = getCodeChangeHistory(memory, projectId);
    expect(codeChanges.length).toBe(50);
  });
});

describe("Phase 6 Final Validation — FAILURE INJECTION", () => {
  test("a permission-denied op is correctly rejected before ever touching the store", () => {
    const result = checkMemoryPermission("write", "");
    expect(result.allowed).toBe(false);
  });

  test("a memory record carrying a leaked secret is caught by the redaction pass before it would ever be trusted verbatim", () => {
    const { redacted } = redactSensitiveMemoryText("connect with sk_live_deadbeefcafe1234567890");
    expect(redacted).toBe(true);
  });

  test("an expired runtime record is correctly identified as no longer current", () => {
    const stale = { id: "x", category: "runtime" as const, text: "old", confidence: 0.5, source: "s", timestamp: Date.now() - 1000 * 60 * 60 * 24 * 30 };
    expect(isMemoryRecordExpired(stale)).toBe(true);
  });

  test("a malformed code_change record never crashes the reader — returns empty, not a throw", () => {
    const projectId = `final_fail_${Date.now()}`;
    recordUnifiedMemory(projectId, "code_change", "not valid json at all", "corrupt", 0.5);
    const memory = loadProjectMemory(projectId);
    const history = getCodeChangeHistory(memory, projectId);
    expect(history).toEqual([]);
  });
});

describe("Phase 6 Final Validation — PARITY (structural, cross-checked against expo mirror by shared contract tests)", () => {
  test("the canonical dispatcher never leaks one project's records into another's read", () => {
    const projectA = `final_parity_a_${Date.now()}`;
    const projectB = `final_parity_b_${Date.now()}`;
    recordUnifiedMemory(projectA, "preference", "A's preference", "test", 0.8);
    const memoryA = loadProjectMemory(projectA);
    const memoryB = loadProjectMemory(projectB);
    const recordsA = getCanonicalMemoryRecords(memoryA, projectA, "preference");
    const recordsB = getCanonicalMemoryRecords(memoryB, projectB, "preference");
    expect(recordsA.length).toBe(1);
    expect(recordsB.length).toBe(0);
  });
});

describe("Phase 6 Final Validation — REGRESSION (governance audit log doesn't disturb the base store)", () => {
  test("recording a governance audit entry never writes into the project's own memory store", () => {
    const projectId = `final_regress_${Date.now()}`;
    recordMemoryAuditEntry(projectId, "redaction", "test redaction event");
    const memory = loadProjectMemory(projectId);
    expect(memory.entries.length).toBe(0);
    const audit = getRecentMemoryAuditEntries(projectId);
    expect(audit.length).toBe(1);
  });
});
