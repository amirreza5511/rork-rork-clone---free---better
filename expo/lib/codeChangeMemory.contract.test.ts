/**
 * Phase 6, Section 10 (Code Change Memory) — contract tests.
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

import { recordCodeChange, parseCodeChangeRecord, getCodeChangeHistory, formatCodeChangeHistory } from "@/lib/codeChangeMemory";
import { loadMemory } from "@/lib/buildMemory";
import type { UnifiedMemoryRecord } from "@/lib/memoryUnification";

describe("codeChangeMemory", () => {
  test("recordCodeChange writes a real code_change record into the SAME store", async () => {
    const projectId = `cc_${Date.now()}`;
    await recordCodeChange(projectId, { files: ["app/index.tsx"], reasoning: "Fixed nav bug", verificationOutcome: "passed" }, "test", 0.8);
    const memory = await loadMemory(projectId);
    expect(memory.entries.length).toBe(1);
  });

  test("parseCodeChangeRecord round-trips files/reasoning/outcome/rollback", async () => {
    const projectId = `cc_${Date.now()}_2`;
    await recordCodeChange(projectId, { files: ["a.ts", "b.ts"], reasoning: "Refactor", verificationOutcome: "unverified", rollbackOf: "abc123" }, "test", 0.7);
    const history = await getCodeChangeHistory(await loadMemory(projectId), projectId);
    expect(history.length).toBe(1);
    expect(history[0].files).toEqual(["a.ts", "b.ts"]);
    expect(history[0].reasoning).toBe("Refactor");
    expect(history[0].rollbackOf).toBe("abc123");
  });

  test("parseCodeChangeRecord returns null for a non-code_change record", () => {
    const record: UnifiedMemoryRecord = { id: "x", category: "failure", text: "not json", confidence: 0.5, source: "s", timestamp: Date.now() };
    expect(parseCodeChangeRecord(record)).toBeNull();
  });

  test("parseCodeChangeRecord never throws on malformed JSON", () => {
    const record: UnifiedMemoryRecord = { id: "x", category: "code_change", text: "{not valid json", confidence: 0.5, source: "s", timestamp: Date.now() };
    expect(parseCodeChangeRecord(record)).toBeNull();
  });

  test("formatCodeChangeHistory returns null for an empty list, a real block otherwise", () => {
    expect(formatCodeChangeHistory([])).toBeNull();
    const records = [{ id: "1", timestamp: Date.now(), source: "s", confidence: 0.8, files: ["x.ts"], reasoning: "did a thing", verificationOutcome: "passed" as const }];
    const out = formatCodeChangeHistory(records);
    expect(out).toContain("x.ts");
    expect(out).toContain("did a thing");
  });
});
