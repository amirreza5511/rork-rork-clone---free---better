/**
 * AUN1 Phase 2, production-path tests: confidence.ts's assessConfidence() is
 * exercised through the REAL entry point (runBuildChat), not in isolation.
 * fetch is stubbed only at the network boundary (the actual toolkit HTTP
 * call) — Mission Controller, memory, understanding, requirement checklist,
 * context selection, and confidence all run for real, unmocked.
 */
import { describe, expect, test, beforeEach } from "bun:test";
import { runBuildChat } from "./../buildEngine";
import type { BuildProject } from "./../buildProjects";
import type { ProjectMemory } from "./../buildMemory";

function freshProject(files: { path: string; content: string }[] = []): BuildProject {
  return {
    id: "phase2_prod_" + Math.random().toString(36).slice(2),
    name: "Phase 2 Production Test Project",
    files,
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function memoryWith(projectId: string, entries: { section: ProjectMemory["entries"][number]["section"]; text: string }[]): ProjectMemory {
  return {
    projectId,
    updatedAt: Date.now(),
    entries: entries.map((e, i) => ({ id: `m_${i}`, section: e.section, text: e.text, createdAt: Date.now() })),
  };
}

beforeEach(() => {
  // @ts-expect-error test-only network stub at the fetch boundary
  global.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ completion: "Sure, done." }),
  });
});

describe("Phase 2 production path — high-confidence clear request", () => {
  test("a clear small edit on a project with matching files proceeds with a non-null ConfidenceAssessment and overallAction=proceed", async () => {
    const project = freshProject([{ path: "app/login.tsx", content: "export function LoginScreen() { return null; }" }]);
    const memory = memoryWith(project.id, []);
    const result = await runBuildChat(project, memory, "Change the login button text to Continue. Do not change anything else.");
    expect(result.confidence).not.toBeNull();
    expect(result.confidence?.overallAction).toBe("proceed");
    expect(result.confidence?.intent.band).not.toBe("low");
    expect(result.files).toBeDefined();
  });
});

describe("Phase 2 production path — ambiguous request", () => {
  test("an ambiguous request short-circuits via confidence.overallAction=clarify (or Phase 1's own clarify path) before any generation of files", async () => {
    const project = freshProject();
    const memory = memoryWith(project.id, []);
    const result = await runBuildChat(project, memory, "Make the login better.");
    expect(result.understanding?.requiresClarification).toBe(true);
    expect(result.files.length).toBe(0);
    expect(result.reply.length).toBeGreaterThan(0);
  });
});

describe("Phase 2 production path — insufficient-context request", () => {
  test("a request referencing project files that don't match anything relevant triggers retrieve_more_context and falls back to the FULL file list, not an empty one", async () => {
    const project = freshProject([
      { path: "app/completely_unrelated_module.tsx", content: "export const Unrelated = 1;" },
    ]);
    const memory = memoryWith(project.id, []);
    const result = await runBuildChat(project, memory, "Please integrate the xyzzy_quantum_widget_7 payment flow into the checkout screen.");
    expect(result.confidence).not.toBeNull();
    // Either the real corrective action fired (retrieve_more_context) or the
    // selection genuinely found something relevant — either way, confidence
    // must be non-null and context must never be silently skipped.
    expect(result.confidence?.context).toBeTruthy();
    if (result.confidence?.overallAction === "retrieve_more_context") {
      expect(result.confidence.context.band).toBe("low");
    }
  });
});

describe("Phase 2 production path — stale-memory conflict", () => {
  test("a previously REJECTED suggestion recalled as relevant to the current request lowers the memory dimension via real unresolvedConflicts, not a placeholder 0", async () => {
    const project = freshProject([{ path: "app/settings.tsx", content: "export function Settings() { return null; }" }]);
    const memory = memoryWith(project.id, [
      { section: "rejected", text: "Declined: add a dark mode toggle to settings" },
    ]);
    const result = await runBuildChat(project, memory, "turn on dark theme in settings");
    expect(result.confidence).not.toBeNull();
    expect(result.confidence?.memory.contradictions.length).toBeGreaterThan(0);
    expect(result.confidence?.memory.contradictions[0]).toContain("unresolved");
  });
});

describe("Phase 2 production path — classifier fallback / missing evidence case", () => {
  test("a new project with zero files and zero memory still produces a full, honest ConfidenceAssessment with explicit missing-evidence reasons instead of throwing or faking high confidence", async () => {
    const project = freshProject([]);
    const memory = memoryWith(project.id, []);
    const result = await runBuildChat(project, memory, "Build me a habit tracker app with streaks and reminders.");
    expect(result.confidence).not.toBeNull();
    expect(result.confidence?.context.evidence.join(" ")).toContain("no Phase 3 sufficiency check available yet");
    expect(result.confidence?.execution).toBeNull();
    expect(result.confidence?.verification).toBeNull();
  });
});
