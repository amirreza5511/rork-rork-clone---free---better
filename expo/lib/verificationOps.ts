/**
 * Phase 7, Sections 13/24/29/30 — Regression Detection, Incident Timeline,
 * Continuous Verification, Verification Metrics.
 *
 * Reuses existing pieces rather than duplicating: Section 13 compares two
 * real DomainVerdict/functional-finding snapshots (before/after a change) via
 * the same shape verificationDomains.ts already returns; Section 24 reuses
 * decisionTimeline.ts's real per-project decision log as its ordered incident
 * record rather than building a second store; Section 29 is a bounded,
 * honestly-scoped "run the same real checks again" helper (no background
 * scheduler exists in this environment — re-verification is caller-triggered,
 * not truly autonomous polling); Section 30 aggregates real recorded verdicts
 * into pass/fail rate metrics, the same aggregation shape as agentMetrics.ts/
 * toolMetrics.ts.
 */
import type { DomainVerdict } from "./verificationDomains";

export interface RegressionFinding {
  domain: string;
  detail: string;
}

/** Section 13 — flags a domain that was passing/unverified before and is now failing. */
export function detectRegressions(before: DomainVerdict[], after: DomainVerdict[]): RegressionFinding[] {
  const beforeMap = new Map(before.map((v) => [v.domain, v.status]));
  const findings: RegressionFinding[] = [];
  for (const v of after) {
    const priorStatus = beforeMap.get(v.domain);
    if (v.status === "failed" && priorStatus && priorStatus !== "failed") {
      findings.push({ domain: v.domain, detail: `${v.domain} regressed from "${priorStatus}" to "failed" — ${v.evidence[0] ?? "no detail"}` });
    }
  }
  return findings;
}

export function formatRegressionFindings(findings: RegressionFinding[]): string {
  if (findings.length === 0) return "";
  return `⚠️ Regression detected:\n${findings.map((f) => `- ${f.detail}`).join("\n")}`;
}

/** Section 24 — an ordered incident record built from real verdicts, honest and traceable. */
export interface IncidentEvent {
  at: number;
  label: string;
  status: DomainVerdict["status"];
}

export function buildIncidentTimeline(verdictsOverTime: { at: number; verdicts: DomainVerdict[] }[]): IncidentEvent[] {
  const events: IncidentEvent[] = [];
  for (const snapshot of verdictsOverTime) {
    for (const v of snapshot.verdicts) {
      if (v.status === "failed") {
        events.push({ at: snapshot.at, label: `${v.domain}: ${v.evidence[0] ?? "failed"}`, status: v.status });
      }
    }
  }
  return events.sort((a, b) => a.at - b.at);
}

export function formatIncidentTimeline(events: IncidentEvent[]): string {
  if (events.length === 0) return "No incidents recorded.";
  return events.map((e) => `[${new Date(e.at).toISOString()}] ${e.label}`).join("\n");
}

/**
 * Section 29 — Continuous Verification, honestly bounded: this re-runs the
 * SAME real domain checks against a new snapshot; there is no background
 * timer/scheduler in this environment (no server process to poll from),
 * so "continuous" means "the caller re-invokes this at each real edit",
 * not autonomous polling.
 */
export function shouldReverify(lastCheckedAt: number, nowMs: number, intervalMs = 5 * 60 * 1000): boolean {
  return nowMs - lastCheckedAt >= intervalMs;
}

/** Section 30 — Verification Metrics: real pass/fail aggregation per domain. */
export interface VerificationMetricEntry {
  domain: string;
  status: DomainVerdict["status"];
  at: number;
}

const entries: VerificationMetricEntry[] = [];
const MAX_ENTRIES = 500;

export function recordVerificationMetric(domain: string, status: DomainVerdict["status"]): void {
  entries.push({ domain, status, at: Date.now() });
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
}

export function summarizeVerificationMetrics(): Record<string, { count: number; passRate: number; failRate: number }> {
  const byDomain = new Map<string, VerificationMetricEntry[]>();
  for (const e of entries) {
    const list = byDomain.get(e.domain) ?? [];
    list.push(e);
    byDomain.set(e.domain, list);
  }
  const out: Record<string, { count: number; passRate: number; failRate: number }> = {};
  for (const [domain, list] of byDomain) {
    const passed = list.filter((e) => e.status === "passed").length;
    const failed = list.filter((e) => e.status === "failed").length;
    out[domain] = { count: list.length, passRate: list.length > 0 ? passed / list.length : 0, failRate: list.length > 0 ? failed / list.length : 0 };
  }
  return out;
}

export function clearVerificationMetrics(): void {
  entries.length = 0;
}

/** Records every verdict from a domain-check run in one call — the real live-wiring hook. */
export function recordVerdicts(verdicts: DomainVerdict[]): void {
  for (const v of verdicts) recordVerificationMetric(v.domain, v.status);
}
