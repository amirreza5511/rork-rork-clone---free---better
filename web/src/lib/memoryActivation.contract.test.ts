/**
 * Phase 6 (Persistent Project Memory 2.0) — web mirror of
 * expo/lib/memoryActivation.contract.test.ts.
 */
import { describe, expect, test } from "vitest";
import { revalidateRecalledMemory, buildActiveMemoryDirective } from "@/lib/memoryActivation";
import type { MemoryEntry } from "@/lib/projectMemory";

function entry(id: string, section: MemoryEntry["section"], text: string, createdAt: number): MemoryEntry {
  return { id, section, key: text.toLowerCase(), text, locked: false, auto: true, createdAt, updatedAt: createdAt };
}

describe("memoryActivation.revalidateRecalledMemory", () => {
  test("keeps an entry active when nothing supersedes it", () => {
    const e1 = entry("m1", "decisions", "Using a tab-based navigation layout", 100);
    const result = revalidateRecalledMemory([e1], [e1], "add a settings screen");
    expect(result.active.map((e) => e.id)).toEqual(["m1"]);
    expect(result.retired.length).toBe(0);
  });

  test("retires an entry a later entry explicitly overrides", () => {
    const e1 = entry("m1", "decisions", "Using a tab-based navigation layout", 100);
    const e2 = entry("m2", "decisions", "Actually, scratch that tab-based navigation layout, use a drawer instead", 200);
    const result = revalidateRecalledMemory([e1], [e1, e2], "add a settings screen");
    expect(result.active.map((e) => e.id)).toEqual([]);
    expect(result.retired.length).toBe(1);
    expect(result.retired[0].reason).toContain("superseded");
  });

  test("retires an entry the current live message directly retracts", () => {
    const e1 = entry("m1", "features", "The checkout flow uses a single-page form", 100);
    const result = revalidateRecalledMemory([e1], [e1], "actually, scratch that single-page checkout form, split it into steps");
    expect(result.retired.length).toBe(1);
    expect(result.retired[0].reason).toContain("retracts");
  });

  test("never retires a rejected entry via this mechanism", () => {
    const e1 = entry("m1", "rejected", "Declined: adding a dark mode toggle", 100);
    const e2 = entry("m2", "decisions", "Actually, scratch that dark mode toggle idea, add it after all", 200);
    const result = revalidateRecalledMemory([e1], [e1, e2], "");
    expect(result.active.map((e) => e.id)).toEqual(["m1"]);
    expect(result.retired.length).toBe(0);
  });
});

describe("memoryActivation.buildActiveMemoryDirective", () => {
  test("returns null when there is nothing active or retired", () => {
    expect(buildActiveMemoryDirective({ active: [], retired: [] })).toBeNull();
  });

  test("mentions planning/research/architecture/verification/UX when active entries exist", () => {
    const e1 = entry("m1", "decisions", "Using a tab-based navigation layout", 100);
    const directive = buildActiveMemoryDirective({ active: [e1], retired: [] });
    expect(directive).toContain("planning");
    expect(directive).toContain("research");
    expect(directive).toContain("architecture");
    expect(directive).toContain("verification");
    expect(directive).toContain("UX");
  });

  test("surfaces retired entries as obsolete, not silently dropped", () => {
    const e1 = entry("m1", "decisions", "Using a tab-based navigation layout", 100);
    const directive = buildActiveMemoryDirective({ active: [], retired: [{ entry: e1, reason: "superseded" }] });
    expect(directive).toContain("OBSOLETE MEMORY DETECTED THIS TURN");
    expect(directive).toContain("RETIRED");
  });
});
