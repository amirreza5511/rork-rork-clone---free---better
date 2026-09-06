/**
 * AUN2 Phase 8, Sections 33/34 — contract tests for intelligentNotifications.ts,
 * dashboardEngine.ts.
 */
import { describe, expect, test } from "bun:test";
import { selectNotifications, formatNotifications } from "./intelligentNotifications";
import { buildWorkspaceDashboard, formatWorkspaceDashboard } from "./dashboardEngine";
import type { WorkspaceRecommendation } from "./workspaceRecommendations";
import type { WorkspaceHealthReport } from "./workspaceIntelligenceRuntime";

function rec(priority: number, text: string): WorkspaceRecommendation {
  return { priority, text };
}

describe("intelligentNotifications (Section 33)", () => {
  test("surfaces only urgent (priority <= 3) recommendations when present", () => {
    const recs = [rec(1, "Security risk: x"), rec(4, "Outstanding TODO"), rec(5, "No test for y")];
    const notifications = selectNotifications(recs);
    expect(notifications.length).toBe(1);
    expect(notifications[0].text).toContain("Security risk");
  });

  test("falls back to all recommendations when nothing urgent exists", () => {
    const recs = [rec(4, "Outstanding TODO"), rec(5, "No test for y")];
    const notifications = selectNotifications(recs);
    expect(notifications.length).toBe(2);
  });

  test("format returns empty for no notifications", () => {
    expect(formatNotifications([])).toBe("");
  });

  test("caps at maxCount", () => {
    const recs = [rec(1, "a"), rec(1, "b"), rec(1, "c")];
    expect(selectNotifications(recs, 2).length).toBe(2);
  });
});

describe("dashboardEngine (Section 34)", () => {
  test("aggregates health report + recommendations into a dashboard model, never recomputing", () => {
    const report: WorkspaceHealthReport = {
      health: { projectId: "p", fileCount: 12, duplicates: [], deadCode: [], architectureGaps: [], score: 82, updatedAt: 0 },
      todos: [{ path: "a.ts", line: 1, kind: "TODO", text: "fix" }],
      envUsage: [],
      secretFindings: [{ path: "b.ts", detail: "hardcoded key" }],
    };
    const recs = [rec(1, "Security risk: hardcoded key (b.ts)")];
    const dashboard = buildWorkspaceDashboard(report, recs);
    expect(dashboard.healthScore).toBe(82);
    expect(dashboard.fileCount).toBe(12);
    expect(dashboard.todoCount).toBe(1);
    expect(dashboard.secretFindingCount).toBe(1);
    expect(dashboard.notifications.length).toBe(1);
    expect(formatWorkspaceDashboard(dashboard)).toContain("health score 82/100");
  });
});
