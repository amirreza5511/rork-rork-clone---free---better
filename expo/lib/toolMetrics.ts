/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 19 — Tool Metrics.
 *
 * Before this file, `executionBudget.ts`'s `CallLogEntry` tracked call COUNT
 * per label only — real, existing, reusable groundwork, but no latency or
 * success/failure outcome per call. This module adds a real, minimal
 * in-memory per-tool metrics tracker (latency + outcome), wired into both
 * platforms' real MCP dispatch path.
 *
 * Honest scope note: this is in-memory, per-session only (no persistence
 * layer) — a real, working metrics surface for the current run, not a
 * durable historical analytics store (that would duplicate Section 36's
 * Tool Audit Log concern, which is a separate, not-yet-built section).
 */

export interface ToolMetricEntry {
  label: string;
  latencyMs: number;
  success: boolean;
  at: number;
}

const metrics: ToolMetricEntry[] = [];
const MAX_ENTRIES = 200;

/** Records one real tool call's outcome and latency. */
export function recordToolMetric(label: string, latencyMs: number, success: boolean): void {
  metrics.push({ label, latencyMs, success, at: Date.now() });
  if (metrics.length > MAX_ENTRIES) metrics.shift();
}

/** Returns a real summary (count, success rate, avg latency) per tool label, computed from actual recorded calls. */
export function summarizeToolMetrics(): Record<string, { count: number; successRate: number; avgLatencyMs: number }> {
  const byLabel: Record<string, ToolMetricEntry[]> = {};
  for (const m of metrics) {
    (byLabel[m.label] ??= []).push(m);
  }
  const summary: Record<string, { count: number; successRate: number; avgLatencyMs: number }> = {};
  for (const [label, entries] of Object.entries(byLabel)) {
    const successes = entries.filter((e) => e.success).length;
    summary[label] = {
      count: entries.length,
      successRate: successes / entries.length,
      avgLatencyMs: Math.round(entries.reduce((s, e) => s + e.latencyMs, 0) / entries.length),
    };
  }
  return summary;
}

/** Times a real async tool call and records its outcome, returning the call's own result unchanged. */
export async function withToolMetrics<T>(label: string, run: () => Promise<T>): Promise<T> {
  const start = Date.now();
  try {
    const result = await run();
    recordToolMetric(label, Date.now() - start, true);
    return result;
  } catch (err) {
    recordToolMetric(label, Date.now() - start, false);
    throw err;
  }
}
