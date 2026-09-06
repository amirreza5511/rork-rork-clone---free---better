/**
 * Phase 6, Section 27 (Memory Versioning) — web contract tests, proving
 * parity with mobile's newly-added MemoryVersion/rollbackMemoryTo.
 */
import { describe, expect, test } from "vitest";
import { loadProjectMemory, saveProjectMemory, addManualEntry, rollbackMemoryTo } from "@/lib/projectMemory";

describe("memoryVersioning (Section 27) — web", () => {
  test("each entry mutation snapshots the PRIOR state into history and bumps version", () => {
    const projectId = `ver_web_${Date.now()}`;
    let memory = loadProjectMemory(projectId);
    memory = addManualEntry(memory, "decisions", "First decision");
    saveProjectMemory(memory);
    expect(memory.version).toBe(1);
    expect(memory.history.length).toBe(1);
    expect(memory.history[0].entries.length).toBe(0);
    memory = addManualEntry(memory, "features", "Second entry");
    saveProjectMemory(memory);
    expect(memory.version).toBe(2);
    expect(memory.history.length).toBe(2);
  });

  test("rollbackMemoryTo restores a prior version's entries as a NEW version, never destroying history", () => {
    const projectId = `ver_web_${Date.now()}_2`;
    let memory = loadProjectMemory(projectId);
    memory = addManualEntry(memory, "decisions", "Decision A");
    memory = addManualEntry(memory, "decisions", "Decision B");
    expect(memory.entries.length).toBe(2);
    const rolledBack = rollbackMemoryTo(memory, 1);
    expect(rolledBack.entries.length).toBe(1);
    expect(rolledBack.entries[0].text).toBe("Decision A");
    expect(rolledBack.history.length).toBeGreaterThan(memory.history.length);
    expect(rolledBack.version).toBeGreaterThan(memory.version);
  });

  test("rollbackMemoryTo is a safe no-op for an unknown version", () => {
    const projectId = `ver_web_${Date.now()}_3`;
    let memory = loadProjectMemory(projectId);
    memory = addManualEntry(memory, "decisions", "Only decision");
    const result = rollbackMemoryTo(memory, 999);
    expect(result.entries).toEqual(memory.entries);
  });
});
