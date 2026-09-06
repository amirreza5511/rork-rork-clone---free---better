/**
 * Phase 5 Section 30 — Agent Metrics. Reuses the exact pattern already
 * proven by Phase 3's toolMetrics.ts (per-label count/successRate/avgLatency
 * from real recorded outcomes) but keyed by agent ROLE instead of tool label,
 * so each specialist's real performance can be seen over a session.
 */
export interface AgentMetricEntry {
  role: string;
  latencyMs: number;
  success: boolean;
  filesGenerated: number;
}

const entries: AgentMetricEntry[] = [];
const MAX_ENTRIES = 500;

export function recordAgentMetric(role: string, latencyMs: number, success: boolean, filesGenerated = 0): void {
  entries.push({ role, latencyMs, success, filesGenerated });
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
}

export function summarizeAgentMetrics(): Record<string, { count: number; successRate: number; avgLatencyMs: number; avgFilesGenerated: number }> {
  const byRole = new Map<string, AgentMetricEntry[]>();
  for (const e of entries) {
    const list = byRole.get(e.role) ?? [];
    list.push(e);
    byRole.set(e.role, list);
  }
  const out: Record<string, { count: number; successRate: number; avgLatencyMs: number; avgFilesGenerated: number }> = {};
  for (const [role, list] of byRole) {
    const successCount = list.filter((e) => e.success).length;
    out[role] = {
      count: list.length,
      successRate: list.length > 0 ? successCount / list.length : 0,
      avgLatencyMs: list.length > 0 ? list.reduce((s, e) => s + e.latencyMs, 0) / list.length : 0,
      avgFilesGenerated: list.length > 0 ? list.reduce((s, e) => s + e.filesGenerated, 0) / list.length : 0,
    };
  }
  return out;
}

export function clearAgentMetrics(): void {
  entries.length = 0;
}
