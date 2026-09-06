/**
 * Phase 8, Section 34 — Dashboard Engine.
 *
 * Thin, real presentation-layer aggregation ONLY — never recomputes any
 * finding. Pulls together the already-real workspace health report,
 * recommendations, and notifications into one structured dashboard model
 * a real screen/component can render directly.
 */
import type { WorkspaceHealthReport } from "./workspaceIntelligenceRuntime";
import type { WorkspaceRecommendation } from "./workspaceRecommendations";
import { selectNotifications, type WorkspaceNotification } from "./intelligentNotifications";

export interface WorkspaceDashboard {
  healthScore: number;
  fileCount: number;
  todoCount: number;
  secretFindingCount: number;
  recommendations: WorkspaceRecommendation[];
  notifications: WorkspaceNotification[];
}

export function buildWorkspaceDashboard(
  report: WorkspaceHealthReport,
  recommendations: WorkspaceRecommendation[],
): WorkspaceDashboard {
  return {
    healthScore: report.health.score,
    fileCount: report.health.fileCount,
    todoCount: report.todos.length,
    secretFindingCount: report.secretFindings.length,
    recommendations,
    notifications: selectNotifications(recommendations),
  };
}

export function formatWorkspaceDashboard(dashboard: WorkspaceDashboard): string {
  const lines = [
    `Workspace dashboard — health score ${dashboard.healthScore}/100, ${dashboard.fileCount} files, ${dashboard.todoCount} TODOs, ${dashboard.secretFindingCount} secret finding(s).`,
  ];
  if (dashboard.notifications.length > 0) {
    lines.push(...dashboard.notifications.map((n) => `- ${n.text}`));
  }
  return lines.join("\n");
}
