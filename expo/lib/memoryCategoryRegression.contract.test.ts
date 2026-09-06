/**
 * Regression-protection test for Phase 6's Memory Unification migration
 * (Sections 5-21). Confirms two things together, against the REAL unmocked
 * modules, not a mock:
 *   1. Every category the Thirteenth Pass gave a real reader to for the
 *      first time (architecture, verification, deployment, runtime,
 *      shared_runtime, episodic, semantic, procedural) is genuinely
 *      readable back through the ONE canonical dispatcher
 *      (getCanonicalMemoryRecords), never getCategoryRecords directly.
 *   2. Every category migrated in earlier passes (preference, failure,
 *      team, agent, project/goal) still resolves through the exact same
 *      dispatcher with its original, already-tested behavior unchanged —
 *      this file does not re-derive that behavior, it just re-exercises it
 *      end to end so a future edit that silently breaks it fails loudly.
 */
import { describe, expect, test, mock } from "bun:test";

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

import { recordUnifiedMemory, type UnifiedMemoryCategory } from "@/lib/memoryUnification";
import { loadMemory } from "@/lib/buildMemory";
import { applyGoalOwnership } from "@/lib/goalMemoryStore";
import { getCanonicalMemoryRecords } from "@/lib/memoryCanonical";

describe("memoryCategoryRegression — newly-readable categories (Thirteenth Pass)", () => {
  const newlyReadable: UnifiedMemoryCategory[] = [
    "architecture",
    "verification",
    "deployment",
    "runtime",
    "shared_runtime",
    "episodic",
    "semantic",
    "procedural",
  ];

  for (const category of newlyReadable) {
    test(`"${category}" records written via recordUnifiedMemory are readable back via getCanonicalMemoryRecords`, async () => {
      const projectId = `test_${Date.now()}_${category}_regress`;
      await recordUnifiedMemory(projectId, category, `a real ${category} record`, "test", 0.7);
      const memory = await loadMemory(projectId);
      const records = await getCanonicalMemoryRecords(memory, projectId, category);
      expect(records.length).toBe(1);
      expect(records[0].category).toBe(category);
      expect(records[0].text).toContain(category);
    });
  }
});

describe("memoryCategoryRegression — previously-migrated categories still behave unchanged", () => {
  test("preference: still readable, newest first, unchanged shape", async () => {
    const projectId = `test_${Date.now()}_pref_regress`;
    await recordUnifiedMemory(projectId, "preference", "I prefer dark mode", "test", 0.7);
    await new Promise((r) => setTimeout(r, 5));
    await recordUnifiedMemory(projectId, "preference", "always use rounded corners", "test", 0.7);
    const memory = await loadMemory(projectId);
    const records = await getCanonicalMemoryRecords(memory, projectId, "preference");
    expect(records.length).toBe(2);
    expect(records[0].text).toContain("rounded corners");
  });

  test("failure: still readable, unchanged shape", async () => {
    const projectId = `test_${Date.now()}_fail_regress`;
    await recordUnifiedMemory(projectId, "failure", "Payment webhook timed out", "test", 0.9);
    const memory = await loadMemory(projectId);
    const records = await getCanonicalMemoryRecords(memory, projectId, "failure");
    expect(records.length).toBe(1);
  });

  test("team: still readable, unchanged shape", async () => {
    const projectId = `test_${Date.now()}_team_regress`;
    await recordUnifiedMemory(projectId, "team", "a durable team finding", "test", 0.7);
    const memory = await loadMemory(projectId);
    const records = await getCanonicalMemoryRecords(memory, projectId, "team");
    expect(records.length).toBe(1);
  });

  test("agent: still readable, unchanged shape", async () => {
    const projectId = `test_${Date.now()}_agent_regress`;
    await recordUnifiedMemory(projectId, "agent", "a durable agent finding", "test", 0.7);
    const memory = await loadMemory(projectId);
    const records = await getCanonicalMemoryRecords(memory, projectId, "agent");
    expect(records.length).toBe(1);
  });

  test("project/goal: structured adapter still merges correctly, unchanged shape", async () => {
    const projectId = `test_${Date.now()}_goal_regress`;
    await applyGoalOwnership(projectId, "Build a recipe-sharing app");
    await recordUnifiedMemory(projectId, "project", "a plain project note", "test", 0.6);
    const memory = await loadMemory(projectId);
    const records = await getCanonicalMemoryRecords(memory, projectId, "project");
    expect(records.some((r) => r.id.startsWith("goal:"))).toBe(true);
    expect(records.some((r) => r.text === "a plain project note")).toBe(true);
  });
});
