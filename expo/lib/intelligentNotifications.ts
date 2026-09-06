/**
 * Phase 8, Section 33 — Intelligent Notifications.
 *
 * Thin, deterministic filter over already-real workspace recommendations
 * (workspaceRecommendations.ts) — never invents a finding, only decides
 * which of the already-computed recommendations are worth surfacing to the
 * user right now, and caps volume so a healthy project doesn't get noise.
 */
import type { WorkspaceRecommendation } from "./workspaceRecommendations";

export interface WorkspaceNotification {
  priority: number;
  text: string;
}

const NOTIFY_THRESHOLD = 3; // only priority <= this is surfaced (security/dead-code/duplicates/refactor)

/**
 * Selects which recommendations are worth a real notification right now.
 * Low-priority noise (TODOs, missing tests) is suppressed unless nothing
 * more urgent exists, so the user isn't pinged for routine housekeeping.
 */
export function selectNotifications(recs: WorkspaceRecommendation[], maxCount = 5): WorkspaceNotification[] {
  const urgent = recs.filter((r) => r.priority <= NOTIFY_THRESHOLD);
  const pool = urgent.length > 0 ? urgent : recs;
  return pool.slice(0, maxCount).map((r) => ({ priority: r.priority, text: r.text }));
}

export function formatNotifications(notifications: WorkspaceNotification[]): string {
  if (notifications.length === 0) return "";
  const lines = ["Workspace notifications:"];
  for (const n of notifications) lines.push(`- ${n.text}`);
  return lines.join("\n");
}
