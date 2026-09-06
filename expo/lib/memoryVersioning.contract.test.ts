/**
 * Phase 6, Section 27 (Memory Versioning) — mobile contract tests, proving
 * parity with web's pre-existing MemoryVersion/rollbackMemoryTo.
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

import { addMemoryEntry, loadMemory, rollbackMemoryTo, inspectMemoryVersion } from "@/lib/buildMemory";

describe("memoryVersioning (Section 27) — mobile", () => {
  test("each addMemoryEntry snapshots the PRIOR state into history and bumps version", async () => {
    const projectId = `ver_${Date.now()}`;
    const m1 = await addMemoryEntry(projectId, "decisions", "First decision");
    expect(m1.version).toBe(1);
    expect(m1.history.length).toBe(1);
    expect(m1.history[0].entries.length).toBe(0); // snapshot taken BEFORE this entry was added
    const m2 = await addMemoryEntry(projectId, "features", "Second entry");
    expect(m2.version).toBe(2);
    expect(m2.history.length).toBe(2);
    expect(m2.history[1].entries.length).toBe(1); // snapshot before m2's own add includes m1's entry
  });

  test("rollbackMemoryTo restores a prior version's entries as a NEW version, never destroying history", async () => {
    const projectId = `ver_${Date.now()}_2`;
    await addMemoryEntry(projectId, "decisions", "Decision A");
    const afterB = await addMemoryEntry(projectId, "decisions", "Decision B");
    expect(afterB.entries.length).toBe(2);
    const rolledBack = await rollbackMemoryTo(projectId, 1); // v1 = state after "Decision A" only
    expect(rolledBack.entries.length).toBe(1);
    expect(rolledBack.entries[0].text).toBe("Decision A");
    // History is never destroyed — the rollback itself becomes a new version, history keeps growing
    expect(rolledBack.history.length).toBeGreaterThan(afterB.history.length);
    expect(rolledBack.version).toBeGreaterThan(afterB.version);
  });

  test("rollbackMemoryTo is a safe no-op for an unknown version", async () => {
    const projectId = `ver_${Date.now()}_3`;
    const current = await addMemoryEntry(projectId, "decisions", "Only decision");
    const result = await rollbackMemoryTo(projectId, 999);
    expect(result.entries).toEqual(current.entries);
  });

  test("inspectMemoryVersion (version inspection) returns a specific past version's real entries, or null for unknown", async () => {
    const projectId = `ver_${Date.now()}_4`;
    await addMemoryEntry(projectId, "decisions", "Decision A");
    const after = await addMemoryEntry(projectId, "decisions", "Decision B");
    const v1 = inspectMemoryVersion(after, 1);
    expect(v1?.entries.length).toBe(1);
    expect(v1?.entries[0].text).toBe("Decision A");
    expect(inspectMemoryVersion(after, 999)).toBeNull();
  });

  test("replacement lineage: a version's label records WHY it was created (add vs rollback)", async () => {
    const projectId = `ver_${Date.now()}_5`;
    await addMemoryEntry(projectId, "decisions", "Decision A");
    const afterB = await addMemoryEntry(projectId, "decisions", "Decision B");
    const rolledBack = await rollbackMemoryTo(projectId, 1);
    const lastLabel = rolledBack.history[rolledBack.history.length - 1].label;
    expect(lastLabel).toContain("Rollback to v1");
    expect(afterB.history[afterB.history.length - 1].label).toContain("Add");
  });
});
