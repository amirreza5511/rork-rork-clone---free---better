/**
 * Success Metrics (blueprint layer — Success Metrics dashboard).
 *
 * Computes a real scoreboard from data AUN already records — no new
 * tracking system, no separate telemetry pipeline. Pure functions over the
 * existing checkpoint store, decision timeline, and self-debug sessions
 * already persisted per project.
 */

import type { CheckpointStore } from "@/lib/checkpoints";
import type { DecisionTimeline } from "@/lib/decisionTimeline";

export interface SuccessMetrics {
  /** Total builds observed (post-build checkpoints). */
  totalBuilds: number;
  /** % of builds that never needed a debug/rollback afterward. */
  firstTrySuccessRate: number;
  /** Count of "reuse" decisions (Mission Controller skipped redoing work). */
  reuseCount: number;
  /** Count of rollback checkpoints (self-healing had to kick in). */
  rollbackCount: number;
  /** Average ms between a pre-build and its matching post-build checkpoint. */
  avgBuildMs: number | null;
  /** Total decisions logged in the timeline. */
  decisionCount: number;
}

export function computeSuccessMetrics(store: CheckpointStore, timeline: DecisionTimeline): SuccessMetrics {
  const postBuilds = store.checkpoints.filter((c) => c.kind === "post-build");
  const rollbacks = store.checkpoints.filter((c) => c.kind === "rollback");
  const totalBuilds = postBuilds.length;

  // A build counts as "first try" success when no rollback checkpoint exists
  // with a createdAt between this post-build and the NEXT post-build (i.e.
  // nothing had to be reverted before the next real build happened).
  let firstTry = 0;
  for (let i = 0; i < postBuilds.length; i++) {
    const start = postBuilds[i].createdAt;
    const end = postBuilds[i + 1]?.createdAt ?? Infinity;
    const hadRollback = rollbacks.some((r) => r.createdAt > start && r.createdAt < end);
    if (!hadRollback) firstTry += 1;
  }
  const firstTrySuccessRate = totalBuilds > 0 ? firstTry / totalBuilds : 0;

  const buildDurations: number[] = [];
  const byBuildId = new Map<string, { pre?: number; post?: number }>();
  for (const c of store.checkpoints) {
    if (!c.buildId) continue;
    const entry = byBuildId.get(c.buildId) ?? {};
    if (c.kind === "pre-build") entry.pre = c.createdAt;
    if (c.kind === "post-build") entry.post = c.createdAt;
    byBuildId.set(c.buildId, entry);
  }
  for (const { pre, post } of byBuildId.values()) {
    if (pre !== undefined && post !== undefined && post >= pre) buildDurations.push(post - pre);
  }
  const avgBuildMs = buildDurations.length > 0 ? buildDurations.reduce((a, b) => a + b, 0) / buildDurations.length : null;

  const reuseCount = timeline.entries.filter((e) => e.kind === "reuse").length;

  return {
    totalBuilds,
    firstTrySuccessRate,
    reuseCount,
    rollbackCount: rollbacks.length,
    avgBuildMs,
    decisionCount: timeline.entries.length,
  };
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60_000).toFixed(1)}m`;
}
