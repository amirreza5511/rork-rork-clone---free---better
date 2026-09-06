/**
 * Contract tests for memoryCanonical.ts — the ONE dispatcher every real
 * memory consumer should call. Covers: plain pass-through categories, the
 * Goal Memory structured-adapter path, Research Memory's documented
 * keyed+TTL exception (still reachable, still list-shaped), parity of shape
 * across categories, failure fallback (no goal set, empty memory), and
 * cross-project isolation.
 */
import { describe, expect, test, mock } from "bun:test";

// Real AsyncStorage fails outside a React Native runtime ("window is not
// defined"), which would silently swallow every write/read in this suite and
// produce false failures unrelated to memoryCanonical.ts's own logic. Mocked
// with a real in-memory backing map, same pattern as this project's other
// AsyncStorage-backed contract tests (clarificationStore.contract.test.ts).
const backing = new Map<string, string>();
mock.module("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => (backing.has(k) ? backing.get(k)! : null),
    setItem: async (k: string, v: string) => {
      backing.set(k, v);
    },
    removeItem: async (k: string) => {
      backing.delete(k);
    },
  },
}));

import { recordUnifiedMemory } from "@/lib/memoryUnification";
import { loadMemory } from "@/lib/buildMemory";
import { applyGoalOwnership } from "@/lib/goalMemoryStore";
import { getCanonicalMemoryRecords } from "@/lib/memoryCanonical";

describe("memoryCanonical.getCanonicalMemoryRecords — plain pass-through categories", () => {
  test("returns the same records getCategoryRecords would, newest first", async () => {
    const projectId = `test_${Date.now()}_plain`;
    await recordUnifiedMemory(projectId, "preference", "I prefer dark mode", "test", 0.7);
    await new Promise((r) => setTimeout(r, 5));
    await recordUnifiedMemory(projectId, "preference", "always use rounded corners", "test", 0.7);
    const memory = await loadMemory(projectId);
    const records = await getCanonicalMemoryRecords(memory, projectId, "preference");
    expect(records.length).toBe(2);
    expect(records[0].text).toContain("rounded corners");
  });

  test("returns an empty array for a category with no records on a fresh project", async () => {
    const projectId = `test_${Date.now()}_empty`;
    const memory = await loadMemory(projectId);
    const records = await getCanonicalMemoryRecords(memory, projectId, "procedural");
    expect(records).toEqual([]);
  });
});

describe("memoryCanonical.getCanonicalMemoryRecords — Goal Memory structured adapter (\"project\" category)", () => {
  test("merges the structured goal into the SAME UnifiedMemoryRecord shape as plain project notes", async () => {
    const projectId = `test_${Date.now()}_goal`;
    await applyGoalOwnership(projectId, "Build a recipe-sharing app for home cooks");
    await recordUnifiedMemory(projectId, "project", "a plain project note", "test", 0.6);
    const memory = await loadMemory(projectId);
    const records = await getCanonicalMemoryRecords(memory, projectId, "project");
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

  test("failure fallback: a project with no goal set yet returns only plain project notes, never throws", async () => {
    const projectId = `test_${Date.now()}_nogoal`;
    await recordUnifiedMemory(projectId, "project", "note without any goal set", "test", 0.6);
    const memory = await loadMemory(projectId);
    const records = await getCanonicalMemoryRecords(memory, projectId, "project");
    expect(records.length).toBe(1);
    expect(records.every((r) => !r.id.startsWith("goal:"))).toBe(true);
  });

  test("failure fallback: a completely empty project's \"project\" category resolves to an empty array, not a throw", async () => {
    const projectId = `test_${Date.now()}_empty_goal`;
    const memory = await loadMemory(projectId);
    const records = await getCanonicalMemoryRecords(memory, projectId, "project");
    expect(records).toEqual([]);
  });
});

describe("memoryCanonical.getCanonicalMemoryRecords — Research Memory documented exception", () => {
  test("\"research\" category still resolves through the ONE dispatcher, list-shaped, not thrown as unsupported", async () => {
    const projectId = `test_${Date.now()}_research`;
    await recordUnifiedMemory(projectId, "research", "found docs on the payments API", "test", 0.7);
    const memory = await loadMemory(projectId);
    const records = await getCanonicalMemoryRecords(memory, projectId, "research");
    expect(records.length).toBe(1);
    expect(records[0].category).toBe("research");
    // Documented exception: this dispatcher intentionally does NOT replicate
    // findPriorResearch's real keyed+TTL lookup — it answers the "list my
    // records" question, not "is this exact query still fresh". Both are
    // real, valid, coexisting entry points, not a broken/missing capability.
  });
});

describe("memoryCanonical.getCanonicalMemoryRecords — shape parity across categories", () => {
  test("every category's records share the identical UnifiedMemoryRecord field set", async () => {
    const projectId = `test_${Date.now()}_parity`;
    await recordUnifiedMemory(projectId, "team", "a team finding", "test", 0.7);
    await applyGoalOwnership(projectId, "Ship a working checkout flow");
    const memory = await loadMemory(projectId);
    const teamRecords = await getCanonicalMemoryRecords(memory, projectId, "team");
    const projectRecords = await getCanonicalMemoryRecords(memory, projectId, "project");
    const allRecords = [...teamRecords, ...projectRecords];
    for (const r of allRecords) {
      expect(Object.keys(r).sort()).toEqual(["category", "confidence", "id", "source", "text", "timestamp"].sort());
    }
  });
});

describe("memoryCanonical.getCanonicalMemoryRecords — cross-project isolation", () => {
  test("a goal/records set on one project never leaks into another project's read", async () => {
    const projectA = `test_${Date.now()}_isoA`;
    const projectB = `test_${Date.now()}_isoB`;
    await applyGoalOwnership(projectA, "Project A's own distinct goal");
    await recordUnifiedMemory(projectA, "preference", "Project A preference", "test", 0.7);
    await recordUnifiedMemory(projectB, "preference", "Project B preference", "test", 0.7);
    const memoryA = await loadMemory(projectA);
    const memoryB = await loadMemory(projectB);
    const projectARecords = await getCanonicalMemoryRecords(memoryA, projectA, "project");
    const projectBRecords = await getCanonicalMemoryRecords(memoryB, projectB, "project");
    expect(projectARecords.some((r) => r.text.includes("Project A's own distinct goal"))).toBe(true);
    expect(projectBRecords.some((r) => r.text.includes("Project A"))).toBe(false);
    const prefA = await getCanonicalMemoryRecords(memoryA, projectA, "preference");
    const prefB = await getCanonicalMemoryRecords(memoryB, projectB, "preference");
    expect(prefA.every((r) => r.text.includes("Project A"))).toBe(true);
    expect(prefB.every((r) => r.text.includes("Project B"))).toBe(true);
  });
});
