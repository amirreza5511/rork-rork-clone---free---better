import { describe, expect, test } from "bun:test";
import { runParallelResearch } from "@/lib/researchOrchestration";
import {
  startResearchSession, checkpointResearchRound, needsResearchApproval,
  resolveResearchSessionStatus, getResearchSession,
} from "@/lib/researchSession";

describe("Phase 4 — Parallel Research (Section 27)", () => {
  test("merges evidence from multiple sources processed concurrently", async () => {
    const result = await runParallelResearch([
      { label: "docs", rawOutput: "See https://docs.expo.dev/router for details." },
      { label: "github", rawOutput: "See https://github.com/expo/expo/issues/1 for the discussion." },
    ]);
    expect(result.sourceCount).toBe(2);
    expect(result.evidence.length).toBe(2);
  });
  test("flags a real contradiction across sources", async () => {
    const result = await runParallelResearch([
      { label: "a", rawOutput: "this API is deprecated" },
      { label: "b", rawOutput: "this API is current and recommended" },
    ]);
    expect(result.contradiction.found).toBe(true);
  });
});

describe("Phase 4 — Long Running Research / Checkpoints (Sections 28-29)", () => {
  test("starts a durable session and records real checkpoint rounds", async () => {
    const projectId = `test-project-${Date.now()}`;
    const session = await startResearchSession(projectId, "how does expo-router deep linking work");
    expect(session.status).toBe("in-progress");
    await checkpointResearchRound(projectId, session.id, "docs", "found official docs");
    const loaded = await getResearchSession(projectId, session.id);
    expect(loaded?.rounds.length).toBe(1);
    expect(loaded?.rounds[0].label).toBe("docs");
  });
});

describe("Phase 4 — Human Approval (Section 30)", () => {
  test("requires approval when a real contradiction is found", () => {
    expect(needsResearchApproval(true, 3)).toBe(true);
  });
  test("requires approval when no evidence was found at all", () => {
    expect(needsResearchApproval(false, 0)).toBe(true);
  });
  test("does not require approval for a clean, evidenced conclusion", () => {
    expect(needsResearchApproval(false, 2)).toBe(false);
  });
  test("resolves a session to held-for-approval on a real contradiction", async () => {
    const projectId = `test-project-${Date.now()}`;
    const session = await startResearchSession(projectId, "is package X deprecated");
    const status = await resolveResearchSessionStatus(projectId, session.id, true, 1);
    expect(status).toBe("held-for-approval");
  });
});
