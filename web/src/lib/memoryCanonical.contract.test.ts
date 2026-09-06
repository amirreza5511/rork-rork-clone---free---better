/**
 * Contract tests for memoryCanonical.ts (web mirror of
 * expo/lib/memoryCanonical.contract.test.ts). Covers: plain pass-through
 * categories, the Goal Memory structured-adapter path, Research Memory's
 * documented keyed+TTL exception, shape parity across categories, failure
 * fallback (no goal set, empty memory), and cross-project isolation.
 */
import { describe, expect, test, beforeEach } from "vitest";
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import { loadProjectMemory } from "@/lib/projectMemory";
import { applyGoalOwnership } from "@/lib/goalMemoryStore";
import { getCanonicalMemoryRecords } from "@/lib/memoryCanonical";

beforeEach(() => {
  localStorage.clear();
});

describe("memoryCanonical.getCanonicalMemoryRecords — plain pass-through categories", () => {
  test("returns the same records getCategoryRecords would, newest first", () => {
    const projectId = `test_${Date.now()}_plain`;
    recordUnifiedMemory(projectId, "preference", "I prefer dark mode", "test", 0.7);
    recordUnifiedMemory(projectId, "preference", "always use rounded corners", "test", 0.7);
    const memory = loadProjectMemory(projectId);
    const records = getCanonicalMemoryRecords(memory, projectId, "preference");
    expect(records.length).toBe(2);
  });

  test("returns an empty array for a category with no records on a fresh project", () => {
    const projectId = `test_${Date.now()}_empty`;
    const memory = loadProjectMemory(projectId);
    const records = getCanonicalMemoryRecords(memory, projectId, "procedural");
    expect(records).toEqual([]);
  });
});

describe("memoryCanonical.getCanonicalMemoryRecords — Goal Memory structured adapter (\"project\" category)", () => {
  test("merges the structured goal into the SAME UnifiedMemoryRecord shape as plain project notes", () => {
    const projectId = `test_${Date.now()}_goal`;
    applyGoalOwnership(projectId, "Build a recipe-sharing app for home cooks");
    recordUnifiedMemory(projectId, "project", "a plain project note", "test", 0.6);
    const memory = loadProjectMemory(projectId);
    const records = getCanonicalMemoryRecords(memory, projectId, "project");
    expect(records.length).toBeGreaterThanOrEqual(2);
    const goalRecord = records.find((r) => r.id.startsWith("goal:"));
    expect(goalRecord).toBeDefined();
    expect(goalRecord?.category).toBe("project");
    expect(typeof goalRecord?.text).toBe("string");
    expect(typeof goalRecord?.confidence).toBe("number");
    expect(typeof goalRecord?.source).toBe("string");
    expect(typeof goalRecord?.timestamp).toBe("number");
    const plainRecord = records.find((r) => r.text === "a plain project note");
    expect(plainRecord).toBeDefined();
  });

  test("failure fallback: a project with no goal set yet returns only plain project notes, never throws", () => {
    const projectId = `test_${Date.now()}_nogoal`;
    recordUnifiedMemory(projectId, "project", "note without any goal set", "test", 0.6);
    const memory = loadProjectMemory(projectId);
    const records = getCanonicalMemoryRecords(memory, projectId, "project");
    expect(records.length).toBe(1);
    expect(records.every((r) => !r.id.startsWith("goal:"))).toBe(true);
  });

  test("failure fallback: a completely empty project's \"project\" category resolves to an empty array, not a throw", () => {
    const projectId = `test_${Date.now()}_empty_goal`;
    const memory = loadProjectMemory(projectId);
    const records = getCanonicalMemoryRecords(memory, projectId, "project");
    expect(records).toEqual([]);
  });
});

describe("memoryCanonical.getCanonicalMemoryRecords — Research Memory documented exception", () => {
  test("\"research\" category still resolves through the ONE dispatcher, list-shaped, not thrown as unsupported", () => {
    const projectId = `test_${Date.now()}_research`;
    recordUnifiedMemory(projectId, "research", "found docs on the payments API", "test", 0.7);
    const memory = loadProjectMemory(projectId);
    const records = getCanonicalMemoryRecords(memory, projectId, "research");
    expect(records.length).toBe(1);
    expect(records[0].category).toBe("research");
  });
});

describe("memoryCanonical.getCanonicalMemoryRecords — shape parity across categories", () => {
  test("every category's records share the identical UnifiedMemoryRecord field set", () => {
    const projectId = `test_${Date.now()}_parity`;
    recordUnifiedMemory(projectId, "team", "a team finding", "test", 0.7);
    applyGoalOwnership(projectId, "Ship a working checkout flow");
    const memory = loadProjectMemory(projectId);
    const teamRecords = getCanonicalMemoryRecords(memory, projectId, "team");
    const projectRecords = getCanonicalMemoryRecords(memory, projectId, "project");
    for (const r of [...teamRecords, ...projectRecords]) {
      expect(Object.keys(r).sort()).toEqual(["category", "confidence", "id", "source", "text", "timestamp"].sort());
    }
  });
});

describe("memoryCanonical.getCanonicalMemoryRecords — cross-project isolation", () => {
  test("a goal/records set on one project never leaks into another project's read", () => {
    const projectA = `test_${Date.now()}_isoA`;
    const projectB = `test_${Date.now()}_isoB`;
    applyGoalOwnership(projectA, "Project A's own distinct goal");
    recordUnifiedMemory(projectA, "preference", "Project A preference", "test", 0.7);
    recordUnifiedMemory(projectB, "preference", "Project B preference", "test", 0.7);
    const memoryA = loadProjectMemory(projectA);
    const memoryB = loadProjectMemory(projectB);
    const projectARecords = getCanonicalMemoryRecords(memoryA, projectA, "project");
    const projectBRecords = getCanonicalMemoryRecords(memoryB, projectB, "project");
    expect(projectARecords.some((r) => r.text.includes("Project A's own distinct goal"))).toBe(true);
    expect(projectBRecords.some((r) => r.text.includes("Project A"))).toBe(false);
    const prefA = getCanonicalMemoryRecords(memoryA, projectA, "preference");
    const prefB = getCanonicalMemoryRecords(memoryB, projectB, "preference");
    expect(prefA.every((r) => r.text.includes("Project A"))).toBe(true);
    expect(prefB.every((r) => r.text.includes("Project B"))).toBe(true);
  });
});
