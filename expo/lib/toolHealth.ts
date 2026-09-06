/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 18 — Tool Health Monitoring.
 *
 * Cross-phase audit note: an earlier pass's plan bookkeeping claimed this
 * module already existed and was wired in — it did not. Grepping the whole
 * codebase found no `toolHealth.ts` file and no `classifyServerHealth`
 * anywhere. This file closes that real gap for real, reusing Section 19's
 * actual recorded call data rather than inventing a second, separate
 * health-tracking store.
 */
import { summarizeToolMetrics } from "@/lib/toolMetrics";

export type ServerHealth = "healthy" | "degraded" | "unhealthy" | "unknown";

/**
 * Classifies a tool label's health from REAL recorded outcomes in
 * `toolMetrics.ts` — never guessed, never a separately invented signal.
 * `unknown` when there is no call history yet for this label.
 */
export function classifyServerHealth(label: string): ServerHealth {
  const summary = summarizeToolMetrics();
  const entry = summary[label];
  if (!entry || entry.count === 0) return "unknown";
  if (entry.successRate === 1) return "healthy";
  if (entry.successRate === 0) return "unhealthy";
  return "degraded";
}

export function formatServerHealth(label: string): string {
  const health = classifyServerHealth(label);
  switch (health) {
    case "unknown":
      return `[health] ${label}: no call history yet`;
    case "healthy":
      return `[health] ${label}: healthy`;
    case "degraded":
      return `[health] ${label}: degraded — some recent calls have failed`;
    case "unhealthy":
      return `[health] ${label}: unhealthy — recent calls have failed`;
  }
}
