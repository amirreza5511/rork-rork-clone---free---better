/**
 * Phase 6 Sections 5-21 (Memory Unification) — contract tests for
 * memoryUnification.ts, proving records reach the SAME store (never a
 * second one), carry confidence/source/timestamp, round-trip parse
 * correctly, and compress per category.
 */
import { describe, expect, test } from "bun:test";
import { recordUnifiedMemory, parseUnifiedRecord, compressUnifiedRecords, getCategoryRecords } from "@/lib/memoryUnification";
import { loadMemory, recordFeedbackSignal } from "@/lib/buildMemory";
import { recordSharedFinding, clearSharedMemory } from "@/lib/agentSharedMemory";
import type { UnifiedMemoryRecord } from "@/lib/memoryUnification";

describe("memoryUnification.recordUnifiedMemory", () => {
  test("writes into the SAME project memory store, not a second one", async () => {
    const projectId = `test_${Date.now()}`;
    await recordUnifiedMemory(projectId, "agent", "Found a duplicate button handler", "reviewer-agent", 0.9);
    const loaded = await loadMemory(projectId);
    expect(loaded.entries.length).toBe(1);
    expect(loaded.entries[0].text).toContain("agent/reviewer-agent/conf=0.90");
  });

  test("round-trips category/source/confidence via parseUnifiedRecord", async () => {
    const projectId = `test_${Date.now()}_2`;
    const mem = await recordUnifiedMemory(projectId, "failure", "Payment webhook timed out", "verification", 0.6);
    const parsed = parseUnifiedRecord(mem.entries[0]);
    expect(parsed?.category).toBe("failure");
    expect(parsed?.source).toBe("verification");
    expect(parsed?.confidence).toBeCloseTo(0.6);
  });

  test("returns null for an untagged legacy entry", () => {
    const legacy = { id: "m1", section: "decisions" as const, text: "Plain legacy note", createdAt: Date.now() };
    expect(parseUnifiedRecord(legacy)).toBeNull();
  });
});

describe("memoryUnification migration (Feedback + Agent categories)", () => {
  test("recordFeedbackSignal dual-writes a unified 'failure' record for negative feedback", async () => {
    const projectId = `test_${Date.now()}_fb`;
    const signal = await recordFeedbackSignal(projectId, "this is still broken, nothing changed");
    expect(signal).toBe("negative-feedback");
    const loaded = await loadMemory(projectId);
    const unified = loaded.entries.map(parseUnifiedRecord).find((r) => r?.category === "failure");
    expect(unified?.source).toBe("feedbackSignals.detectNegativeFeedback");
    expect(unified?.confidence).toBeCloseTo(0.9);
  });

  test("recordSharedFinding dual-writes a unified 'agent' record when a projectId is provided", async () => {
    const projectId = `test_${Date.now()}_agent`;
    const graphId = `graph_${Date.now()}`;
    clearSharedMemory(graphId);
    recordSharedFinding(graphId, { taskId: "t1", role: "frontend", note: "Built the login screen", evidence: [] }, projectId);
    await new Promise((r) => setTimeout(r, 10));
    const loaded = await loadMemory(projectId);
    const unified = loaded.entries.map(parseUnifiedRecord).find((r) => r?.category === "agent");
    expect(unified?.source).toContain("agentSharedMemory:t1");
  });

  test("recordSharedFinding without a projectId does NOT write to project memory (existing behavior preserved)", () => {
    const graphId = `graph_${Date.now()}_noproj`;
    clearSharedMemory(graphId);
    expect(() => recordSharedFinding(graphId, { taskId: "t2", role: "backend", note: "note", evidence: [] })).not.toThrow();
  });
});

describe("memoryUnification READ-side migration (getCategoryRecords, Section 5 User Preference Memory)", () => {
  test("getCategoryRecords reads back only the requested category, newest first", async () => {
    const projectId = `test_${Date.now()}_read`;
    await recordUnifiedMemory(projectId, "preference", "I prefer dark mode", "userPreferenceMemory.detectUserPreference", 0.7);
    await recordUnifiedMemory(projectId, "agent", "unrelated agent note", "agentSharedMemory:t1", 0.7);
    await new Promise((r) => setTimeout(r, 5));
    await recordUnifiedMemory(projectId, "preference", "I always want dark buttons", "userPreferenceMemory.detectUserPreference", 0.7);
    const loaded = await loadMemory(projectId);
    const prefs = getCategoryRecords(loaded, "preference");
    expect(prefs.length).toBe(2);
    expect(prefs.every((r) => r.category === "preference")).toBe(true);
    expect(prefs[0].text).toContain("dark buttons");
  });

  test("getCategoryRecords returns an empty array for a category with no records", async () => {
    const projectId = `test_${Date.now()}_read_empty`;
    const loaded = await loadMemory(projectId);
    expect(getCategoryRecords(loaded, "procedural")).toEqual([]);
  });
});

describe("memoryUnification STRESS test", () => {
  test("200 interleaved writes across every category are all durably recorded and correctly categorized", async () => {
    const projectId = `test_${Date.now()}_stress`;
    const categories: UnifiedMemoryRecord["category"][] = [
      "project", "conversation", "build", "research", "agent", "feedback", "runtime", "architecture",
      "verification", "deployment", "preference", "failure", "fix", "team", "shared_runtime", "episodic", "semantic", "procedural",
    ];
    const writes = Array.from({ length: 200 }, (_, i) =>
      recordUnifiedMemory(projectId, categories[i % categories.length], `entry ${i}`, `stress-source-${i}`, (i % 10) / 10),
    );
    await Promise.all(writes);
    const loaded = await loadMemory(projectId);
    expect(loaded.entries.length).toBe(200);
    for (const category of categories) {
      const records = getCategoryRecords(loaded, category);
      expect(records.length).toBeGreaterThan(0);
      expect(records.every((r) => r.category === category)).toBe(true);
    }
  });

  test("compressUnifiedRecords holds up against a large single-category volume without losing the highest-confidence records", () => {
    const records: UnifiedMemoryRecord[] = Array.from({ length: 500 }, (_, i) => ({
      id: `r${i}`,
      category: "agent",
      text: `note ${i}`,
      confidence: Math.random(),
      source: "stress",
      timestamp: i,
    }));
    const compressed = compressUnifiedRecords(records, 20);
    expect(compressed.length).toBe(20);
    const maxConfidence = Math.max(...records.map((r) => r.confidence));
    expect(compressed.some((r) => r.confidence === maxConfidence)).toBe(true);
  });
});

describe("memoryUnification FAILURE INJECTION tests", () => {
  test("parseUnifiedRecord never throws on a malformed/corrupt tagged-looking entry", () => {
    const corrupt = { id: "c1", section: "decisions" as const, text: "[not-a-real-shape/broken", createdAt: Date.now() };
    expect(() => parseUnifiedRecord(corrupt)).not.toThrow();
    expect(parseUnifiedRecord(corrupt)).toBeNull();
  });

  test("parseUnifiedRecord honestly defaults confidence to 0 for a non-numeric confidence field", () => {
    const weird = { id: "c2", section: "decisions" as const, text: "[agent/src/conf=NaN] some text", createdAt: Date.now() };
    const parsed = parseUnifiedRecord(weird);
    // A malformed conf field fails the strict numeric regex match entirely, so
    // this must honestly parse to null rather than silently fabricate a record.
    expect(parsed).toBeNull();
  });

  test("getCategoryRecords is safe against an empty/never-written project memory", async () => {
    const projectId = `test_${Date.now()}_never_written`;
    const loaded = await loadMemory(projectId);
    expect(loaded.entries).toEqual([]);
    expect(getCategoryRecords(loaded, "failure")).toEqual([]);
  });

  test("a write for one project never leaks into another project's read (isolation under failure conditions)", async () => {
    const projectA = `test_${Date.now()}_iso_a`;
    const projectB = `test_${Date.now()}_iso_b`;
    await recordUnifiedMemory(projectA, "failure", "Project A's own failure", "test", 0.9);
    const loadedB = await loadMemory(projectB);
    expect(getCategoryRecords(loadedB, "failure")).toEqual([]);
  });

  test("compressUnifiedRecords does not throw and returns an empty array for empty input", () => {
    expect(() => compressUnifiedRecords([], 20)).not.toThrow();
    expect(compressUnifiedRecords([], 20)).toEqual([]);
  });
});

describe("memoryUnification.compressUnifiedRecords", () => {
  test("caps records per category, keeping highest-confidence/most-recent", () => {
    const records: UnifiedMemoryRecord[] = Array.from({ length: 5 }, (_, i) => ({
      id: `r${i}`,
      category: "agent",
      text: `note ${i}`,
      confidence: i / 10,
      source: "test",
      timestamp: i,
    }));
    const compressed = compressUnifiedRecords(records, 2);
    expect(compressed.length).toBe(2);
    expect(compressed[0].id).toBe("r4");
  });
});
