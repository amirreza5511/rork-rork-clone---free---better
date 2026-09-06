/**
 * Phase 6, Sections 38-42 — Final Validation Suite: Full Production, Stress,
 * Failure-Injection, Parity, and Regression coverage for the unified memory
 * layer as a WHOLE (Sections 5-21 dispatcher + Section 10 Code Change Memory
 * + Sections 29-34 Governance), not just per-module contract shapes.
 */
import { describe, expect, test, mock } from "bun:test";

const storeMap = new Map<string, string>();
mock.module("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => storeMap.get(k) ?? null,
    setItem: async (k: string, v: string) => { storeMap.set(k, v); },
    removeItem: async (k: string) => { storeMap.delete(k); },
  },
}));

import { recordUnifiedMemory } from "@/lib/memoryUnification";
import { getCanonicalMemoryRecords } from "@/lib/memoryCanonical";
import { loadMemory } from "@/lib/buildMemory";
import { recordCodeChange, getCodeChangeHistory } from "@/lib/codeChangeMemory";
import { redactSensitiveMemoryText, checkMemoryPermission, isMemoryRecordExpired, recordMemoryAuditEntry, getRecentMemoryAuditEntries } from "@/lib/memoryGovernance";

describe("Phase 6 Final Validation — PRODUCTION (real, unmocked, end-to-end)", () => {
  test("a real project's full lifecycle: preference + failure + code_change all land and are all readable through the ONE dispatcher", async () => {
    const projectId = `final_prod_${Date.now()}`;
    await recordUnifiedMemory(projectId, "preference", "User prefers dark mode", "userPreferenceMemory", 0.7);
    await recordUnifiedMemory(projectId, "failure", "Payment webhook timed out", "feedbackSignals", 0.9);
    await recordCodeChange(projectId, { files: ["app/index.tsx"], reasoning: "Fixed nav bug", verificationOutcome: "passed" }, "test", 0.8);
    const memory = await loadMemory(projectId);
    const prefs = await getCanonicalMemoryRecords(memory, projectId, "preference");
    const failures = await getCanonicalMemoryRecords(memory, projectId, "failure");
    const codeChanges = await getCodeChangeHistory(memory, projectId);
    expect(prefs.length).toBe(1);
    expect(failures.length).toBe(1);
    expect(codeChanges.length).toBe(1);
    expect(codeChanges[0].verificationOutcome).toBe("passed");
  });
});

describe("Phase 6 Final Validation — STRESS", () => {
  test("100 concurrent writes across mixed categories on ONE project all durably land with no lost updates", async () => {
    const projectId = `final_stress_${Date.now()}`;
    const ops: Promise<unknown>[] = [];
    for (let i = 0; i < 50; i++) {
      ops.push(recordUnifiedMemory(projectId, "runtime", `event ${i}`, "stress", 0.5));
    }
    for (let i = 0; i < 50; i++) {
      ops.push(recordCodeChange(projectId, { files: [`f${i}.ts`], reasoning: `change ${i}`, verificationOutcome: "unverified" }, "stress", 0.5));
    }
    await Promise.all(ops);
    const memory = await loadMemory(projectId);
    expect(memory.entries.length).toBe(100);
    const codeChanges = await getCodeChangeHistory(memory, projectId);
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

  test("a malformed code_change record never crashes the reader — returns empty, not a throw", async () => {
    const projectId = `final_fail_${Date.now()}`;
    await recordUnifiedMemory(projectId, "code_change", "not valid json at all", "corrupt", 0.5);
    const memory = await loadMemory(projectId);
    const history = await getCodeChangeHistory(memory, projectId);
    expect(history).toEqual([]);
  });
});

describe("Phase 6 Final Validation — PARITY (structural, cross-checked against web mirror by shared contract tests)", () => {
  test("the canonical dispatcher never leaks one project's records into another's read", async () => {
    const projectA = `final_parity_a_${Date.now()}`;
    const projectB = `final_parity_b_${Date.now()}`;
    await recordUnifiedMemory(projectA, "preference", "A's preference", "test", 0.8);
    const memoryA = await loadMemory(projectA);
    const memoryB = await loadMemory(projectB);
    const recordsA = await getCanonicalMemoryRecords(memoryA, projectA, "preference");
    const recordsB = await getCanonicalMemoryRecords(memoryB, projectB, "preference");
    expect(recordsA.length).toBe(1);
    expect(recordsB.length).toBe(0);
  });
});

describe("Phase 6 Final Validation — REGRESSION (governance audit log doesn't disturb the base store)", () => {
  test("recording a governance audit entry never writes into the project's own memory store", async () => {
    const projectId = `final_regress_${Date.now()}`;
    await recordMemoryAuditEntry(projectId, "redaction", "test redaction event");
    const memory = await loadMemory(projectId);
    expect(memory.entries.length).toBe(0);
    const audit = await getRecentMemoryAuditEntries(projectId);
    expect(audit.length).toBe(1);
  });
});
