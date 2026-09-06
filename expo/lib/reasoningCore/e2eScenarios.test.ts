/**
 * AUN1 Phase 1, Gate C: a subset of the plan's Section 9 behavioral test
 * matrix (items 1-3, the ones Phase 1 alone is responsible for), run
 * through the REAL production entry point (runBuildChat), not just
 * runUnderstanding() in isolation. This is what makes P1-R5 in the phase
 * manifest verified-by-evidence rather than verified-by-inspection.
 *
 * fetch is stubbed at the network boundary only (the actual toolkit HTTP
 * call) — every other function in the real pipeline (Mission Controller,
 * memory, understanding, requirement checklist, decision timeline) runs
 * for real, unmocked.
 */
import { describe, expect, test, beforeEach } from "bun:test";
import { runBuildChat } from "./../buildEngine";
import type { BuildProject } from "./../buildProjects";
import type { ProjectMemory } from "./../buildMemory";

function freshProject(): BuildProject {
  return {
    id: "e2e_test_project_" + Math.random().toString(36).slice(2),
    name: "E2E Test Project",
    files: [],
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function freshMemory(projectId: string): ProjectMemory {
  return { projectId, entries: [], updatedAt: 0 };
}

let modelCallCount = 0;

beforeEach(() => {
  modelCallCount = 0;
  // @ts-expect-error test-only network stub at the fetch boundary
  global.fetch = async (_url: string, _opts: unknown) => {
    modelCallCount += 1;
    return {
      ok: true,
      status: 200,
      json: async () => ({ completion: "Sure, done." }),
    };
  };
});

describe("Phase 1 Gate C — behavioral scenario 1: greeting fast-path (real pipeline)", () => {
  test("a plain greeting through runBuildChat: Phase 1's own understanding step adds 0 model calls (fast-path), and the ONLY model call made is the pre-existing chat-reply generation the pipeline already made before Phase 1 existed", async () => {
    const project = freshProject();
    const memory = freshMemory(project.id);
    const result = await runBuildChat(project, memory, "hi");
    // Exactly 1 call (the existing generate-a-reply call) — proves Phase 1's
    // fast-path classifier itself contributed 0 EXTRA calls, without
    // asserting the false claim that the whole pipeline never calls a model.
    expect(modelCallCount).toBe(1);
    expect(result.files.length).toBe(0);
    expect(result.understanding).not.toBeNull();
    expect(result.understanding?.source).toBe("fast_path");
  });
});

describe("Phase 1 Gate C — behavioral scenario 3: ambiguous request through runBuildChat asks exactly one question", () => {
  test("an ambiguous request short-circuits with a single clarification question, no file generation", async () => {
    const project = freshProject();
    const memory = freshMemory(project.id);
    const result = await runBuildChat(project, memory, "Make the login better.");
    expect(result.understanding?.requiresClarification).toBe(true);
    expect(result.reply.length).toBeGreaterThan(0);
    expect(result.files.length).toBe(0);
    expect(result.requirementChecklist).not.toBeNull();
  });
});

describe("Phase 1 Gate C — behavioral scenario 2: clear small edit through runBuildChat proceeds without clarification", () => {
  test("a clear, unambiguous small edit does not require clarification", async () => {
    const project = freshProject();
    const memory = freshMemory(project.id);
    const result = await runBuildChat(project, memory, "Change the login button text to Continue. Do not change anything else.");
    expect(result.understanding?.requiresClarification).toBe(false);
    // Real model call happens for non-trivial input (stubbed fetch above),
    // proving the pipeline actually reached generation, not just Phase 1.
    expect(modelCallCount).toBeGreaterThan(0);
  });
});

describe("Phase 2 Gate C — confidence assessment runs inside the REAL runBuildChat pipeline, not just in isolation", () => {
  test("a clear proceed-path request gets a non-null ConfidenceAssessment with all four plan-time dimensions populated", async () => {
    const project = freshProject();
    const memory = freshMemory(project.id);
    const result = await runBuildChat(project, memory, "Change the login button text to Continue. Do not change anything else.");
    expect(result.confidence).not.toBeNull();
    expect(result.confidence?.intent).toBeTruthy();
    expect(result.confidence?.context).toBeTruthy();
    expect(result.confidence?.memory).toBeTruthy();
    expect(result.confidence?.plan).toBeTruthy();
    expect(result.confidence?.execution).toBeNull();
    expect(result.confidence?.verification).toBeNull();
    expect(["proceed", "retrieve_more_context", "clarify", "reduce_scope", "stop"]).toContain(result.confidence?.overallAction);
  });

  test("a clarification short-circuit never reaches Phase 2 — confidence stays null (short-circuits before it runs)", async () => {
    const project = freshProject();
    const memory = freshMemory(project.id);
    const result = await runBuildChat(project, memory, "Make the login better.");
    expect(result.understanding?.requiresClarification).toBe(true);
    expect(result.confidence).toBeNull();
  });
});
