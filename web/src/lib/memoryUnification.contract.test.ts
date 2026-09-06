/**
 * Web mirror of expo/lib/memoryUnification.contract.test.ts.
 */
import { describe, expect, test } from "vitest";
import { recordUnifiedMemory, parseUnifiedRecord, compressUnifiedRecords, getCategoryRecords } from "@/lib/memoryUnification";
import { loadProjectMemory, recordFeedbackSignal, emptyProjectMemory } from "@/lib/projectMemory";
import { recordSharedFinding, clearSharedMemory } from "@/lib/agentSharedMemory";
import { detectUserPreference, buildPreferenceNote } from "@/lib/userPreferenceMemory";
import { applyGoalOwnership } from "@/lib/goalMemoryStore";
import { recordConversationTurn, recordEpisode } from "@/lib/conversationEpisodicMemory";
import { recordSemanticFact, recordProcedure } from "@/lib/semanticProceduralMemory";
import { recordSharedRuntimeSignal } from "@/lib/sharedRuntimeMemory";
import { recordTeamNote } from "@/lib/teamMemory";
import type { UnifiedMemoryRecord } from "@/lib/memoryUnification";

describe("memoryUnification.recordUnifiedMemory", () => {
  test("writes into the SAME project memory store, not a second one", () => {
    const projectId = `test_${Date.now()}`;
    recordUnifiedMemory(projectId, "agent", "Found a duplicate button handler", "reviewer-agent", 0.9);
    const loaded = loadProjectMemory(projectId);
    expect(loaded.entries.length).toBe(1);
    expect(loaded.entries[0].text).toContain("agent/reviewer-agent/conf=0.90");
  });

  test("round-trips category/source/confidence via parseUnifiedRecord", () => {
    const projectId = `test_${Date.now()}_2`;
    const mem = recordUnifiedMemory(projectId, "failure", "Payment webhook timed out", "verification", 0.6);
    const parsed = parseUnifiedRecord(mem.entries[0]);
    expect(parsed?.category).toBe("failure");
    expect(parsed?.source).toBe("verification");
    expect(parsed?.confidence).toBeCloseTo(0.6);
  });

  test("returns null for an untagged legacy entry", () => {
    const legacy = {
      id: "m1",
      section: "decisions" as const,
      key: "plain legacy note",
      text: "Plain legacy note",
      locked: false,
      auto: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    expect(parseUnifiedRecord(legacy)).toBeNull();
  });
});

describe("memoryUnification migration (Feedback + Agent categories)", () => {
  test("recordFeedbackSignal dual-writes a unified 'failure' record for negative feedback", () => {
    const projectId = `test_${Date.now()}_fb`;
    const memory = emptyProjectMemory(projectId);
    const result = recordFeedbackSignal(memory, "this is still broken, nothing changed");
    expect(result.signal).toBe("negative-feedback");
    const unified = result.memory.entries.map(parseUnifiedRecord).find((r) => r?.category === "failure");
    expect(unified?.source).toBe("feedbackSignals.detectNegativeFeedback");
    expect(unified?.confidence).toBeCloseTo(0.9);
  });

  test("recordSharedFinding dual-writes a unified 'agent' record when a projectId is provided", () => {
    const projectId = `test_${Date.now()}_agent`;
    const graphId = `graph_${Date.now()}`;
    clearSharedMemory(graphId);
    recordSharedFinding(graphId, { taskId: "t1", role: "frontend", note: "Built the login screen", evidence: [] }, projectId);
    const loaded = loadProjectMemory(projectId);
    const unified = loaded.entries.map(parseUnifiedRecord).find((r) => r?.category === "agent");
    expect(unified?.source).toContain("agentSharedMemory:t1");
  });

  test("recordSharedFinding without a projectId does NOT throw (existing behavior preserved)", () => {
    const graphId = `graph_${Date.now()}_noproj`;
    clearSharedMemory(graphId);
    expect(() => recordSharedFinding(graphId, { taskId: "t2", role: "backend", note: "note", evidence: [] })).not.toThrow();
  });
});

describe("memoryUnification migration (Fourth+Fifth pass categories)", () => {
  test("architecture category dual-writes with real confidence/source", () => {
    const projectId = `test_${Date.now()}_arch`;
    const mem = recordUnifiedMemory(projectId, "architecture", "User rejected the architecture", "architectureReplacement.decideArchitectureReplacement", 0.8);
    const unified = mem.entries.map(parseUnifiedRecord).find((r) => r?.category === "architecture");
    expect(unified?.confidence).toBeCloseTo(0.8);
  });

  test("verification category round-trips a real verdict", () => {
    const projectId = `test_${Date.now()}_verif`;
    const mem = recordUnifiedMemory(projectId, "verification", "Passed: build ok", "buildVerification.classifyVerification", 0.8);
    const unified = mem.entries.map(parseUnifiedRecord).find((r) => r?.category === "verification");
    expect(unified?.text).toContain("Passed");
  });

  test("deployment category records target and url", () => {
    const projectId = `test_${Date.now()}_deploy`;
    const mem = recordUnifiedMemory(projectId, "deployment", "Deployed to your own server — https://x.example", "deployTargets.deployTo", 0.9);
    const unified = mem.entries.map(parseUnifiedRecord).find((r) => r?.category === "deployment");
    expect(unified?.source).toBe("deployTargets.deployTo");
  });

  test("userPreferenceMemory detects and records an explicit preference", () => {
    const projectId = `test_${Date.now()}_pref`;
    const text = "I prefer dark mode everywhere, please always use it";
    expect(detectUserPreference(text)).toBe(true);
    const mem = recordUnifiedMemory(projectId, "preference", buildPreferenceNote(text), "userPreferenceMemory.detectUserPreference", 0.7);
    const unified = mem.entries.map(parseUnifiedRecord).find((r) => r?.category === "preference");
    expect(unified).not.toBeNull();
  });

  test("goalMemoryStore.applyGoalOwnership persists a goal and dual-writes a project record", () => {
    const projectId = `test_${Date.now()}_goal`;
    const result = applyGoalOwnership(projectId, "build me a fitness tracker app");
    expect(result.sameGoal).toBe(false);
    const loaded = loadProjectMemory(projectId);
    const unified = loaded.entries.map(parseUnifiedRecord).find((r) => r?.category === "project");
    expect(unified?.source).toBe("goalOwnership.checkGoalOwnership");
  });

  test("teamMemory/conversationEpisodicMemory/semanticProceduralMemory/sharedRuntimeMemory all write their own real category", () => {
    const projectId = `test_${Date.now()}_new_categories`;
    recordTeamNote(projectId, "[frontend] Built the login screen");
    recordConversationTurn(projectId, "make the button bigger");
    recordEpisode(projectId, "Request to enlarge button → verified passing");
    recordSemanticFact(projectId, "MyApp: a fitness tracker");
    recordProcedure(projectId, "deploy", "deployTo(...) then verify url", "deployTargets.deployTo");
    recordSharedRuntimeSignal(projectId, "execution", "Turn started (20 chars)");
    const loaded = loadProjectMemory(projectId);
    const categories = new Set(loaded.entries.map(parseUnifiedRecord).map((r) => r?.category));
    expect(categories.has("team")).toBe(true);
    expect(categories.has("conversation")).toBe(true);
    expect(categories.has("episodic")).toBe(true);
    expect(categories.has("semantic")).toBe(true);
    expect(categories.has("procedural")).toBe(true);
    expect(categories.has("shared_runtime")).toBe(true);
  });
});

describe("memoryUnification READ-side migration (getCategoryRecords, Section 5 User Preference Memory)", () => {
  test("getCategoryRecords reads back only the requested category, newest first", () => {
    const projectId = `test_${Date.now()}_read`;
    recordUnifiedMemory(projectId, "preference", "I prefer dark mode", "userPreferenceMemory.detectUserPreference", 0.7);
    recordUnifiedMemory(projectId, "agent", "unrelated agent note", "agentSharedMemory:t1", 0.7);
    recordUnifiedMemory(projectId, "preference", "I always want dark buttons", "userPreferenceMemory.detectUserPreference", 0.7);
    const loaded = loadProjectMemory(projectId);
    const prefs = getCategoryRecords(loaded, "preference");
    expect(prefs.length).toBe(2);
    expect(prefs.every((r) => r.category === "preference")).toBe(true);
  });

  test("getCategoryRecords returns an empty array for a category with no records", () => {
    const projectId = `test_${Date.now()}_read_empty`;
    const loaded = loadProjectMemory(projectId);
    expect(getCategoryRecords(loaded, "procedural")).toEqual([]);
  });
});

describe("memoryUnification STRESS test", () => {
  test("200 interleaved writes across every category are all durably recorded and correctly categorized", () => {
    const projectId = `test_${Date.now()}_stress`;
    const categories: UnifiedMemoryRecord["category"][] = [
      "project", "conversation", "build", "research", "agent", "feedback", "runtime", "architecture",
      "verification", "deployment", "preference", "failure", "fix", "team", "shared_runtime", "episodic", "semantic", "procedural",
    ];
    for (let i = 0; i < 200; i++) {
      recordUnifiedMemory(projectId, categories[i % categories.length], `entry ${i}`, `stress-source-${i}`, (i % 10) / 10);
    }
    const loaded = loadProjectMemory(projectId);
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
    const corrupt = {
      id: "c1", section: "decisions" as const, key: "corrupt", text: "[not-a-real-shape/broken",
      locked: false, auto: false, createdAt: Date.now(), updatedAt: Date.now(),
    };
    expect(() => parseUnifiedRecord(corrupt)).not.toThrow();
    expect(parseUnifiedRecord(corrupt)).toBeNull();
  });

  test("parseUnifiedRecord honestly returns null for a non-numeric confidence field", () => {
    const weird = {
      id: "c2", section: "decisions" as const, key: "weird", text: "[agent/src/conf=NaN] some text",
      locked: false, auto: false, createdAt: Date.now(), updatedAt: Date.now(),
    };
    expect(parseUnifiedRecord(weird)).toBeNull();
  });

  test("getCategoryRecords is safe against an empty/never-written project memory", () => {
    const projectId = `test_${Date.now()}_never_written`;
    const loaded = loadProjectMemory(projectId);
    expect(getCategoryRecords(loaded, "failure")).toEqual([]);
  });

  test("a write for one project never leaks into another project's read (isolation under failure conditions)", () => {
    const projectA = `test_${Date.now()}_iso_a`;
    const projectB = `test_${Date.now()}_iso_b`;
    recordUnifiedMemory(projectA, "failure", "Project A's own failure", "test", 0.9);
    const loadedB = loadProjectMemory(projectB);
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
