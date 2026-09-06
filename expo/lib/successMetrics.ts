/**
 * Success Metrics (blueprint layer — Success Metrics dashboard, phone mirror
 * of web/src/lib/successMetrics.ts).
 *
 * Computes a real scoreboard from data AUN already records on the phone — no
 * new tracking system, no separate telemetry pipeline. The phone has no
 * checkpoint store (unlike web), so this is computed purely from the
 * Decision Timeline (decisionTimeline.ts), which already logs every build,
 * reuse, rejection, and rollback with a real timestamp.
 */
import type { DecisionTimeline } from "./decisionTimeline";

export interface SuccessMetrics {
  /** Total builds observed (logged "build" decisions). */
  totalBuilds: number;
  /** % of builds that had no rollback logged before the next build. */
  firstTrySuccessRate: number;
  /** Count of "reuse" decisions (Mission Controller skipped redoing work). */
  reuseCount: number;
  /** Count of rollback decisions (self-healing had to kick in). */
  rollbackCount: number;
  /** Average ms between consecutive build decisions (a rough build cadence). */
  avgBuildMs: number | null;
  /** Total decisions logged in the timeline. */
  decisionCount: number;
}

export function computeSuccessMetrics(timeline: DecisionTimeline): SuccessMetrics {
  const sorted = [...timeline.entries].sort((a, b) => a.createdAt - b.createdAt);
  const builds = sorted.filter((e) => e.kind === "build");
  const rollbacks = sorted.filter((e) => e.kind === "rollback");
  const totalBuilds = builds.length;

  // A build counts as "first try" success when no rollback is logged between
  // it and the NEXT build (i.e. nothing had to be reverted before the next
  // real build happened).
  let firstTry = 0;
  for (let i = 0; i < builds.length; i++) {
    const start = builds[i].createdAt;
    const end = builds[i + 1]?.createdAt ?? Infinity;
    const hadRollback = rollbacks.some((r) => r.createdAt > start && r.createdAt < end);
    if (!hadRollback) firstTry += 1;
  }
  const firstTrySuccessRate = totalBuilds > 0 ? firstTry / totalBuilds : 0;

  const gaps: number[] = [];
  for (let i = 1; i < builds.length; i++) {
    gaps.push(builds[i].createdAt - builds[i - 1].createdAt);
  }
  const avgBuildMs = gaps.length > 0 ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;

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
  if (ms < 3_600_000) return `${(ms / 60_000).toFixed(1)}m`;
  return `${(ms / 3_600_000).toFixed(1)}h`;
}
